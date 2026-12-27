#!/usr/bin/env python3
"""按 10 个语言页面的实际用字重建 Noto Serif SC Variable 的 3 个 woff2 子集。

背景：旧 wght.css 引用 Google Fonts 按 unicode-range 切成的 101 个切片（5.99 MB），
中文首页会命中 23 个切片共 1.65 MB，占页面传输量 80%。这里从完整可变字体
（wght 200–900）按页面实际用字重新切出 3 个互不重叠 unicode-range 的子集：
  core      公共拉丁字母、数字、标点与语言切换用字（各语言页共用）
  zh        简体 + 繁体中文页面用字
  extended  日文假名、其他语言及符号（仅相应页面按需命中）
每个页面文本字符都必须被某个子集覆盖，否则构建/校验失败；源字体本身没有的字形
（阿拉伯文、韩文谚文等）记录在 subset-manifest.json 的 fallback 字段，
由 --serif 字体栈中的系统字体回退，不会出现豆腐块。

用法（在仓库根目录）：
  python scripts/subset-fonts.py            # 重新生成子集、wght.css、subset-manifest.json
  python scripts/subset-fonts.py --check    # 校验已提交产物与页面字符覆盖（CI / 本地）

完整源字体查找顺序：环境变量 NOTO_SERIF_SC_VF，其次常见系统字体路径。
"""
import html
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / 'assets' / 'fonts' / 'noto-serif-sc'
FILES_DIR = FONT_DIR / 'files'
CSS_PATH = FONT_DIR / 'wght.css'
MANIFEST_PATH = FONT_DIR / 'subset-manifest.json'
STYLE_PATH = ROOT / 'assets' / 'style.css'
LANGS = ['', 'en', 'zh-Hant', 'ja', 'ko', 'ru', 'es', 'fr', 'pt', 'ar']
ATTR = re.compile(r'(?:alt|title|aria-label|placeholder)="([^"]*)"')
FACE_IDS = ('core', 'zh', 'extended')
FACE_FILES = {
    'core': 'noto-serif-sc-core.woff2',
    'zh': 'noto-serif-sc-zh.woff2',
    'extended': 'noto-serif-sc-extended.woff2',
}
SUBSET_ARGS = [
    '--flavor=woff2',
    '--layout-features=kern,liga,clig,calt,locl',
    '--no-hinting',
    '--drop-tables+=BASE,vhea,vmtx',
    '--name-IDs=1,2,4,6',
]
FONT_CANDIDATES = [
    os.environ.get('NOTO_SERIF_SC_VF'),
    'C:/Windows/Fonts/NotoSerifSC-VF.ttf',
    str(Path.home() / 'AppData/Local/Microsoft/Windows/Fonts/NotoSerifSC-VF.ttf'),
    '/Library/Fonts/NotoSerifSC-VF.ttf',
    str(Path.home() / 'Library/Fonts/NotoSerifSC-VF.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSerifSC-VF.ttf',
    '/usr/share/fonts/opentype/noto/NotoSerifSC-VF.ttf',
    '/usr/local/share/fonts/NotoSerifSC-VF.ttf',
]


def read_text(path):
    return path.read_text(encoding='utf-8').replace('\r\n', '\n')


def page_key(lang):
    return lang or 'zh'


def page_chars(path):
    """页面可见文本 + 含文本的属性字符（忽略空白）。"""
    s = read_text(path)
    body = re.sub(r'<script.*?</script>|<style.*?</style>|<!--.*?-->', '', s, flags=re.S)
    text = html.unescape(re.sub(r'<[^>]+>', ' ', body))
    attrs = ''.join(html.unescape(m.group(1)) for m in ATTR.finditer(s))
    return {c for c in text + attrs if not c.isspace()}


def css_content_chars():
    """style.css 中 content:"…" 的字面文案（加载失败提示、语言名等）。"""
    css = read_text(STYLE_PATH)
    chars = set()
    for m in re.finditer(r'content:([^;]+);', css):
        for value in re.findall(r'"([^"]*)"|\'([^\']*)\'', m.group(1)):
            for part in value:
                chars |= {c for c in part if not c.isspace()}
    return chars


def find_source():
    for candidate in FONT_CANDIDATES:
        if candidate and Path(candidate).is_file():
            return Path(candidate)
    raise SystemExit('找不到 Noto Serif SC 完整可变字体；请设置 NOTO_SERIF_SC_VF 指向 NotoSerifSC-VF.ttf')


def load_source(path):
    font = TTFont(str(path))
    axes = {a.axisTag: (a.minValue, a.maxValue) for a in font['fvar'].axes} if 'fvar' in font else {}
    if axes.get('wght') != (200.0, 900.0):
        raise SystemExit(f'源字体 wght 轴应为 200–900，实际为 {axes.get("wght")}')
    cmap = font.getBestCmap()
    family = font['name'].getDebugName(1) or ''
    if 'Noto Serif SC' not in family:
        raise SystemExit(f'源字体族名不是 Noto Serif SC：{family}')
    font.close()
    return family, axes, cmap


def compute():
    pages = {page_key(lang): page_chars(ROOT / lang / 'index.html') for lang in LANGS}
    css_chars = css_content_chars()
    all_chars = set().union(*pages.values()) | css_chars
    source_path = find_source()
    family, axes, cmap = load_source(source_path)
    in_font = lambda c: ord(c) in cmap
    freq = Counter()
    for chars in pages.values():
        for c in chars:
            freq[c] += 1
    # 所有拉丁页面都需要的字符 + 至少 5 个页面共用的字符（标点、数字、语言切换名）进 core；
    # 简/繁中文页面剩余用字进 zh；其余（日文假名、韩文、西里尔等）进 extended。
    latin_pages = pages['en'] | pages['es'] | pages['fr'] | pages['pt']
    core = {c for c in all_chars if in_font(c) and (freq[c] >= 5 or c in latin_pages)}
    zh = {c for c in all_chars - core if in_font(c) and c in (pages['zh'] | pages['zh-Hant'])}
    extended = {c for c in all_chars - core - zh if in_font(c)}
    return {
        'pages': pages,
        'css_chars': css_chars,
        'faces': {'core': core, 'zh': zh, 'extended': extended},
        'fallback': {c for c in all_chars if not in_font(c)},
        'family': family,
        'axes': axes,
        'source': source_path,
    }


def unicode_range(codepoints):
    ranges = []
    for cp in sorted(ord(c) for c in codepoints):
        if ranges and cp == ranges[-1][1] + 1:
            ranges[-1][1] = cp
        else:
            ranges.append([cp, cp])
    return ','.join(f'U+{a:x}-{b:x}' if a != b else f'U+{a:x}' for a, b in ranges)


def build_css(faces):
    lines = ['/* 由 scripts/subset-fonts.py 生成，请勿手改：Noto Serif SC Variable（wght 200–900）按 10 个语言页实际用字切分的 3 个 woff2 子集；源字体 Noto Serif SC VF（SIL OFL 1.1）。 */']
    for face_id in FACE_IDS:
        lines += [
            '@font-face {',
            "  font-family: 'Noto Serif SC Variable';",
            '  font-style: normal;',
            '  font-display: swap;',
            '  font-weight: 200 900;',
            "  src: url(./files/" + FACE_FILES[face_id] + ") format('woff2-variations');",
            '  unicode-range: ' + unicode_range(faces[face_id]) + ';',
            '}',
            '',
        ]
    return '\n'.join(lines)


def run_subset(source, chars, out_path):
    with tempfile.TemporaryDirectory() as tmp:
        text_file = Path(tmp) / 'chars.txt'
        text_file.write_text(''.join(sorted(chars)), encoding='utf-8')
        cmd = [sys.executable, '-m', 'fontTools.subset', str(source), '--text-file=' + str(text_file),
               '--output-file=' + str(out_path), *SUBSET_ARGS]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode:
            raise SystemExit('pyftsubset 失败：' + result.stderr.strip())


def inspect_face(path):
    font = TTFont(str(path))
    axes = {a.axisTag: (a.minValue, a.maxValue) for a in font['fvar'].axes} if 'fvar' in font else {}
    cmap = {chr(cp) for cp in font.getBestCmap()}
    glyphs = len(font.getGlyphOrder())
    font.close()
    return axes, cmap, glyphs


def face_manifest_entries(data, metrics):
    entries = []
    for face_id in FACE_IDS:
        entries.append({
            'id': face_id,
            'file': 'files/' + FACE_FILES[face_id],
            'bytes': metrics[face_id]['bytes'],
            'codepoints': len(data['faces'][face_id]),
            'glyphs': metrics[face_id]['glyphs'],
            'unicode_range': unicode_range(data['faces'][face_id]),
        })
    return entries


def page_manifest_entries(data):
    entries = {}
    for key, chars in data['pages'].items():
        used = [fid for fid in FACE_IDS if chars & data['faces'][fid]]
        entries[key] = {
            'chars': len(chars),
            'faces': used,
            'fallback': ''.join(sorted(chars & data['fallback'])),
        }
    return entries


def rebuild():
    data = compute()
    FILES_DIR.mkdir(parents=True, exist_ok=True)
    for stale in sorted(FILES_DIR.glob('*.woff2')):
        if stale.name not in FACE_FILES.values():
            stale.unlink()
    metrics = {}
    for face_id in FACE_IDS:
        out_path = FILES_DIR / FACE_FILES[face_id]
        run_subset(data['source'], data['faces'][face_id], out_path)
        axes, cmap, glyphs = inspect_face(out_path)
        missing = data['faces'][face_id] - cmap
        if missing:
            raise SystemExit(f'{FACE_FILES[face_id]} 缺少应覆盖字符：{"".join(sorted(missing))}')
        if axes.get('wght') != (200.0, 900.0):
            raise SystemExit(f'{FACE_FILES[face_id]} 未保留 wght 200–900 可变轴：{axes}')
        metrics[face_id] = {'bytes': out_path.stat().st_size, 'glyphs': glyphs}
    CSS_PATH.write_text(build_css(data['faces']), encoding='utf-8', newline='\n')
    manifest = {
        'source': {'family': data['family'], 'axes': {'wght': [200, 900]}},
        'faces': face_manifest_entries(data, metrics),
        'fallback': ''.join(sorted(data['fallback'])),
        'pages': page_manifest_entries(data),
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print('source:', data['source'], '|', data['family'])
    for entry in manifest['faces']:
        print(f"face {entry['id']:8s} {entry['bytes']:7d} B  glyphs {entry['glyphs']:4d}  {entry['file']}")
    for key, entry in manifest['pages'].items():
        total = sum(metrics[f]['bytes'] for f in entry['faces'])
        print(f"page {key:8s} chars {entry['chars']:4d} faces {','.join(entry['faces']):20s} font bytes {total}")
    print('fallback (source font lacks):', len(manifest['fallback']), ''.join(sorted(manifest['fallback']))[:60])


def check():
    data = compute()
    errors = []
    expected_css = build_css(data['faces'])
    if not CSS_PATH.is_file() or read_text(CSS_PATH) != expected_css:
        errors.append('wght.css 与当前页面用字不一致，请重新运行 python scripts/subset-fonts.py')
    covered = set()
    metrics = {}
    for face_id in FACE_IDS:
        path = FILES_DIR / FACE_FILES[face_id]
        if not path.is_file():
            errors.append(f'缺少子集文件 {path.relative_to(ROOT)}')
            continue
        axes, cmap, glyphs = inspect_face(path)
        metrics[face_id] = {'bytes': path.stat().st_size, 'glyphs': glyphs}
        covered |= cmap
        missing = data['faces'][face_id] - cmap
        extra = cmap - data['faces'][face_id]
        if axes.get('wght') != (200.0, 900.0):
            errors.append(f'{FACE_FILES[face_id]} 未保留 wght 200–900 可变轴：{axes}')
        if missing:
            errors.append(f'{FACE_FILES[face_id]} 缺少 {len(missing)} 个应覆盖字符：{"".join(sorted(missing))[:30]}')
        if extra:
            errors.append(f'{FACE_FILES[face_id]} 多出 {len(extra)} 个字符：{"".join(sorted(extra))[:30]}')
    for key, chars in data['pages'].items():
        uncovered = chars - covered - data['fallback']
        if uncovered:
            errors.append(f'页面 {key} 有 {len(uncovered)} 个字符未被任何子集覆盖：{"".join(sorted(uncovered))[:30]}')
    if CSS_PATH.is_file():
        css = read_text(CSS_PATH)
        if css.count('@font-face') != len(FACE_IDS):
            errors.append(f'wght.css 应有 {len(FACE_IDS)} 条 @font-face，实际 {css.count("@font-face")}')
        if "font-display: swap" not in css:
            errors.append('wght.css 缺少 font-display: swap')
    stale = sorted(p.name for p in FILES_DIR.glob('*.woff2') if p.name not in FACE_FILES.values())
    if stale:
        errors.append(f'files/ 下仍有 {len(stale)} 个旧切片/多余文件')
    if not MANIFEST_PATH.is_file():
        errors.append('缺少 subset-manifest.json')
    else:
        manifest = json.loads(read_text(MANIFEST_PATH))
        if manifest.get('fallback') != ''.join(sorted(data['fallback'])):
            errors.append('subset-manifest.json 的 fallback 字段过期')
        if manifest.get('faces') != face_manifest_entries(data, metrics):
            errors.append('subset-manifest.json 的 faces 与当前产物不一致')
        if manifest.get('pages') != page_manifest_entries(data):
            errors.append('subset-manifest.json 的 pages 覆盖统计过期')
    if errors:
        print('FONT COVERAGE FAILED')
        for error in errors:
            print(' -', error)
        raise SystemExit(1)
    for key, chars in data['pages'].items():
        note = f" (+{len(chars & data['fallback'])} system fallback)" if chars & data['fallback'] else ''
        print(f"font coverage {key:8s} {len(chars):4d} chars covered{note}")
    print('font coverage ok:', len(covered), 'glyphs in 3 subsets;', sum(m['bytes'] for m in metrics.values()), 'bytes total')


if __name__ == '__main__':
    if '--check' in sys.argv[1:]:
        check()
    else:
        rebuild()
