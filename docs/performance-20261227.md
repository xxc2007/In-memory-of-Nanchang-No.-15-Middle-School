# NC15 第三轮加载优化证据（2026-12-27）

基线：origin/main `5513610`。只改站点源码、派生媒体与一份 nginx MIME 配置说明；未删除宣传片或照片，未改写历史。

## 问题

- 中文首页线上传输 2,057 KB，其中 23 个 Noto Serif SC 字体切片合计 1,651.9 KB（占 80%），`wght.css` 101 条 @font-face、99.6 KB raw / 30.6 KB gzip 且渲染阻塞。
- 手机 Slow 4G 的 LCP 元素是 78 px 的校徽 `images/emblem-320.png`（169.2 KB），LCP 10.56 s。
- `.woff2` 在线上以 `application/octet-stream` 下发；服务器 `/etc/nginx/conf.d/20-site-security.conf` 的 `types` 行只有 `application/javascript mjs;` 与 `image/avif avif;`。

## 校徽：AVIF / WebP + `<picture>` 回退

`scripts/prepare-emblem.py` 由原始透明 PNG 生成（Pillow 12.3，保留 RGBA；PNG 原图保留为回退）：

| 文件 | 用途 | 字节 |
| --- | --- | ---: |
| `emblem-320.avif` / `.webp` | hero 78px（DPR≥3 取 320w） | 9,136 / 22,108 |
| `emblem-160.avif` / `.webp` | hero 78px（DPR 1–2 取 160w） | 6,537 / 10,112 |
| `emblem-180.avif` / `.webp` | 页脚 44px（保留 180 PNG 回退） | 5,327 / 9,500 |
| `emblem-64.avif` / `.webp` | 顶栏 28px（保留 64 PNG 回退） | 2,453 / 2,760 |

十语言页的四处校徽（顶栏 28、hero 78、页脚 44、404 页顶栏 28）改为 `<picture>`：AVIF → WebP → 原 PNG，保留原 `width`/`height`/`alt`；hero 的 `<img class="hero-emblem">` 加 `fetchpriority="high" decoding="async"`，页脚加 `loading="lazy" decoding="async"`；CSS 用 `picture{display:contents}` 保持原有 flex/行内布局。原 PNG 文件未改动。

## 中文字体：3 个可变字重子集

`scripts/subset-fonts.py` 从完整 Noto Serif SC VF（wght 200–900，`NOTO_SERIF_SC_VF` 或系统字体路径）按十语言页面实际用字（可见文本 + alt/title/aria-label/placeholder 属性 + CSS `content:` 文案）用 pyftsubset 生成 3 个互不重叠 `unicode-range` 的 woff2，保留 `wght 200–900` 与 `font-display: swap`：

| 子集 | 内容 | 码点数 | 字节 |
| --- | --- | ---: | ---: |
| `core` | 公共拉丁、数字、标点、语言切换名 | 131 | 24,716 |
| `zh` | 简体 + 繁体中文页面用字（含中文标点） | 768 | 287,616 |
| `extended` | 日文假名、其他语言与符号 | 325 | 110,836 |

- `wght.css` 由 101 条 `@font-face`（102,001 B）重建为 3 条（7,843 B），并改为带 `?v=` 指纹引用，避免旧 CSS 缓存指向已删除的切片。
- 旧的 101 个 Google Fonts 切片（6,027,992 B）从仓库/部署包移除；git 历史仍可回滚。
- 源字体没有的字形（阿拉伯文、韩文谚文、部分符号，共 452 个码点）不进入子集，记录在 `subset-manifest.json` 的 `fallback`，由 `--serif` 字体栈中的系统字体回退（韩文、阿语页面本身也不使用该字体族）。静态页面文本覆盖率 100%：每个页面字符都在某个子集或 fallback 清单中。
- `python scripts/subset-fonts.py --check` 校验 woff2 cmap、可变轴、unicode-range、manifest 与页面字符覆盖；`tests/font-coverage.test.mjs` 在 `npm test` / CI 中做同一覆盖校验（纯 Node，不需要 Python）。

## nginx MIME

服务器 `/etc/nginx/conf.d/20-site-security.conf` 的 `types` 行改为 `types { text/javascript mjs; font/woff2 woff2; image/avif avif; }`（修改前备份为 `20-site-security.conf.bak-20261227`，`nginx -t` 通过后 reload）。仓库样例见 `docs/nginx-mime-types.conf`。

## 本地实测（Chrome，390×844 DPR3，Slow 4G 1.6 Mbps / 150 ms + 4× CPU，禁用缓存）

| 页面 | 指标 | 基线 | 本轮 |
| --- | --- | ---: | ---: |
| 中文首页 | woff2 请求数 / 传输 | 23 个 / 1,651.9 KB | 2 个（core+zh）/ 305.6 KB |
| 中文首页 | 校徽 hero 传输 | 173,514 B | 9,436 B（320 AVIF） |
| 中文首页 | 顶栏校徽传输 | 共用 320 PNG | 2,753 B（64 AVIF） |
| 中文首页 | 总传输（本地无压缩） | 2,102.1 KB | 507.6 KB |
| 英文页 | woff2 请求数 / 传输 | 1 个 / 32.5 KB | 1 个（core）/ 24.4 KB |
| 英文页 | 总传输（本地无压缩） | — | 229.2 KB |

本地静态服务器不做 Brotli/gzip，CSS 原始字节高于线上；总传输的线上值以部署后实测为准。浏览器 DOM 核对：十个页面中所有用 `Noto Serif SC Variable` 渲染的字符均被新子集或 fallback 覆盖；zh / en / zh-Hant / ja / ru / es / fr / pt 均加载到 `Noto Serif SC Variable`，ko / ar 页面不使用该字体族（与改动前一致）。

## 验证

- `node scripts/prepare-release.mjs --check`：资源指纹 current。
- `node --test "tests/*.test.mjs"`：39 通过、1 跳过（浏览器测试默认 opt-in）；设置 `PLAYWRIGHT_MODULE` 后 `tests/lazy-sections.browser.test.mjs` 另行通过。
- `node scripts/check-static.mjs`：十语言 770 个本地引用可解析。`node scripts/check-vendor.mjs`：3 个校验和 OK。
- `python scripts/subset-fonts.py --check`：十语言字符全部覆盖。
- `npm test` 与 `deploy.sh` 中的检查保持一致。

## 未做 / 边界

- 未运行 Lighthouse CLI，未测国内真实线路；线上部署后的实测（LCP、字体字节、Content-Type）在交付记录中单独给出。
- 用户留言、动态 JS 文案不在字体子集内（任意用户输入无法穷举），它们用系统无衬线字体渲染或回退系统衬线，不会出现豆腐块。
- 未删除 `docs/promo/` 宣传片，未清理旧 PNG（保留为回退），未处理 Dependabot PR。
