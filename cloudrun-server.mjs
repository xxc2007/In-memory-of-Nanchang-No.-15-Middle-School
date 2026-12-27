import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MOUNT = '/nc15';
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const GUESTBOOK_BUNDLE = path.join(ROOT, 'cloudrun', 'dist', 'guestbook.js');

const ALLOWED_TOP = new Set([
  'index.html',
  '404.html',
  'robots.txt',
  'sitemap.xml',
  'assets',
  'images',
  'maplibre',
  'en',
  'zh-Hant',
  'ja',
  'ko',
  'ru',
  'es',
  'fr',
  'pt',
  'ar',
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function isNoIndex(req) {
  if (process.env.K_SERVICE || process.env.NOINDEX === '1') return true;
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  return host.endsWith('.run.app') || host.endsWith('.cloud.run');
}

function baseHeaders(req) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (isNoIndex(req)) {
    h['X-Robots-Tag'] = 'noindex, nofollow';
  }
  return h;
}

function sendText(req, res, status, text, contentType = 'text/plain; charset=utf-8') {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    ...baseHeaders(req),
    'Content-Type': contentType,
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

function sendFile(req, res, absPath, status = 200, cacheControl = 'public, max-age=300') {
  let lst;
  try {
    lst = fs.lstatSync(absPath);
  } catch {
    return false;
  }
  if (!lst.isFile() || lst.isSymbolicLink()) return false;

  let real;
  try {
    real = fs.realpathSync(absPath);
  } catch {
    return false;
  }
  if (!real.startsWith(ROOT + path.sep)) return false;

  const ext = path.extname(real).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const size = lst.size;
  const headers = {
    ...baseHeaders(req),
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
  };

  const range = req.headers.range;
  if (status === 200 && typeof range === 'string' && range.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
      res.end();
      return true;
    }
    let start = match[1] === '' ? null : Number(match[1]);
    let end = match[2] === '' ? null : Number(match[2]);
    if (start === null && end !== null) {
      const suffix = end;
      if (suffix <= 0) {
        res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
        res.end();
        return true;
      }
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = start ?? 0;
      end = end === null ? size - 1 : Math.min(end, size - 1);
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(real, { start, end }).pipe(res);
    return true;
  }

  res.writeHead(status, {
    ...headers,
    'Content-Length': size,
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(real).pipe(res);
  return true;
}

function resolveSafePath(relUrlPath) {
  if (!relUrlPath || relUrlPath.includes('\0') || relUrlPath.includes('\\')) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(relUrlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/').filter((s) => s.length > 0);
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.startsWith('.')) return null;
  }
  if (segments.length === 0) return { abs: path.join(ROOT, 'index.html'), isDirRoot: true, segments };

  // Match production release layout: docs/promo is mounted at /nc15/promo
  if (segments[0] === 'promo') {
    const abs = path.join(ROOT, 'docs', 'promo', ...segments.slice(1));
    return { abs, isDirRoot: false, segments };
  }

  if (!ALLOWED_TOP.has(segments[0])) return null;
  const abs = path.join(ROOT, ...segments);
  return { abs, isDirRoot: false, segments };
}

function send404(req, res) {
  const errPage = path.join(ROOT, '404.html');
  if (sendFile(req, res, errPage, 404, 'no-store')) return;
  sendText(req, res, 404, 'Not Found\n');
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(req, res, 405, 'Method Not Allowed\n');
    return;
  }

  let parsed;
  try {
    parsed = new URL(req.url || '/', 'http://localhost');
  } catch {
    sendText(req, res, 400, 'Bad Request\n');
    return;
  }
  const pathname = parsed.pathname;

  if (pathname === '/healthz' || pathname === `${MOUNT}/healthz`) {
    sendText(req, res, 200, 'ok\n');
    return;
  }

  if (pathname === '/robots.txt' || pathname === `${MOUNT}/robots.txt`) {
    if (isNoIndex(req)) {
      sendText(req, res, 200, 'User-agent: *\nDisallow: /\n');
      return;
    }
    if (sendFile(req, res, path.join(ROOT, 'robots.txt'), 200, 'public, max-age=300')) return;
    send404(req, res);
    return;
  }

  if (pathname === '/' || pathname === MOUNT) {
    res.writeHead(302, {
      ...baseHeaders(req),
      Location: `${MOUNT}/`,
      'Content-Length': 0,
    });
    res.end();
    return;
  }

  if (!pathname.startsWith(`${MOUNT}/`)) {
    send404(req, res);
    return;
  }

  const subPath = pathname.slice(MOUNT.length);

  // Swap only the guestbook script on Cloud Run responses; production HTML and wall.js stay untouched.
  if (subPath === '/assets/wall.js' && fs.existsSync(GUESTBOOK_BUNDLE)) {
    if (sendFile(req, res, GUESTBOOK_BUNDLE, 200, 'no-store')) return;
  }

  const target = resolveSafePath(subPath);
  if (!target) {
    send404(req, res);
    return;
  }

  let st;
  try {
    st = fs.lstatSync(target.abs);
  } catch {
    send404(req, res);
    return;
  }
  if (st.isSymbolicLink()) {
    send404(req, res);
    return;
  }
  if (st.isDirectory()) {
    if (!pathname.endsWith('/')) {
      res.writeHead(301, {
        ...baseHeaders(req),
        Location: `${pathname}/`,
        'Content-Length': 0,
      });
      res.end();
      return;
    }
    const indexPath = path.join(target.abs, 'index.html');
    if (sendFile(req, res, indexPath, 200, 'no-cache')) return;
    send404(req, res);
    return;
  }

  const ext = path.extname(target.abs).toLowerCase();
  const cacheControl =
    ext === '.html' ? 'no-cache' : ext === '.mp4' ? 'public, max-age=86400' : 'public, max-age=3600';
  if (sendFile(req, res, target.abs, 200, cacheControl)) return;
  send404(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`NC15 Memorial server listening at http://localhost:${PORT}`);
});
