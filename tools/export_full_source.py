#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TAPIN 项目完整 JavaScript 源码导出器（只读）

扫描项目根目录下全部 .js/.mjs/.cjs（含隐藏目录，排除导出产物本身），
按 index.html 的 <script> 加载顺序排列，逐字节拼接为 FULL_SOURCE.js，
并生成 SOURCE_MANIFEST.txt。导出后回读校验每个文件字节完全一致。

用法：
    python tools/export_full_source.py
"""
import hashlib
import os
import re
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_JS = os.path.join(ROOT, 'FULL_SOURCE.js')
OUT_MANIFEST = os.path.join(ROOT, 'SOURCE_MANIFEST.txt')
INDEX = os.path.join(ROOT, 'index.html')
EXTS = ('.js', '.mjs', '.cjs')
EXCLUDE = {os.path.abspath(OUT_JS), os.path.abspath(OUT_MANIFEST)}


def scan_files():
    found = []
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules')]
        for name in names:
            if not name.lower().endswith(EXTS):
                continue
            path = os.path.abspath(os.path.join(base, name))
            if path in EXCLUDE:
                continue
            found.append(path)
    return found


def html_script_order():
    order = []
    if not os.path.exists(INDEX):
        return order
    src = open(INDEX, encoding='utf-8-sig', errors='replace').read()
    for m in re.finditer(r'<script[^>]+src=["\']([^"\']+)["\']', src):
        rel = m.group(1).lstrip('./').replace('/', os.sep)
        order.append(os.path.abspath(os.path.join(ROOT, rel)))
    return order


def referrers():
    """扫描动态加载/Worker/模块引用，生成依赖说明。"""
    notes = []
    for path in scan_files():
        if os.path.getsize(path) > 512 * 1024:
            continue  # 词库数据文件不参与动态引用扫描（文本中的 require 等为数据内容）
        try:
            text = open(path, encoding='utf-8-sig', errors='replace').read()
        except OSError:
            continue
        rel = os.path.relpath(path, ROOT)
        if 'serviceWorker.register' in text:
            m = re.search(r"serviceWorker\.register\(['\"]([^'\"]+)['\"]", text)
            notes.append((rel, 'registry', m.group(1) if m else 'sw.js'))
        if re.search(r'\bimport\s*\(', text):
            notes.append((rel, 'dynamic-import', '存在动态 import'))
        if re.search(r'\bnew\s+Worker\s*\(', text):
            notes.append((rel, 'worker', '存在 Worker 构造'))
        if re.search(r'\brequire\s*\(', text):
            notes.append((rel, 'require', '存在 require'))
        if re.search(r"createElement\(\s*['\"]script", text):
            notes.append((rel, 'script-inject', '存在动态 script 注入'))
    return notes


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def main():
    all_paths = scan_files()
    order = html_script_order()
    rank = {p: i for i, p in enumerate(order)}
    all_paths.sort(key=lambda p: (rank.get(p, 10 ** 6), p))
    total = len(all_paths)

    records = []
    not_utf8 = []

    header = []
    header.append('/*!')
    header.append(' * TAPIN 项目完整 JavaScript 源码导出（只读审查包）')
    header.append(' * 生成时间：%s' % datetime.now().strftime('%Y-%m-%d %H:%M:%S'))
    header.append(' * 扫描根目录：%s' % ROOT)
    header.append(' * 扫描类型：.js / .mjs / .cjs（递归，含隐藏目录）')
    header.append(' * 文件总数：%d' % total)
    header.append(' *')
    header.append(' * 说明：')
    header.append(' * 1. 本文件用于源码审查，不是可直接运行的打包产物。')
    header.append(' * 2. 各模块保持原始代码与作用域（IIFE / 全局命名空间 W.*），未做拼接改造。')
    header.append(' * 3. 每个文件以 FILE 分隔注释开始，原始字节原样保留（含 BOM）。')
    header.append(' * 4. 项目未使用 ESM import/export，脚本由 index.html 按顺序加载；')
    header.append(' *    sw.js 由 js/app.js 通过 navigator.serviceWorker.register 注册。')
    header.append(' *')
    header.append(' * index.html 加载顺序（共 %d 个 <script src>）：' % len(order))
    for i, p in enumerate(order, 1):
        if os.path.exists(p):
            header.append(' *   %02d. %s' % (i, os.path.relpath(p, ROOT).replace(os.sep, '/')))
        else:
            header.append(' *   %02d. [缺失] %s' % (i, p))
    extra = [p for p in all_paths if p not in rank]
    if extra:
        header.append(' * 其他未在 index.html 中直接引用的文件：')
        for p in extra:
            header.append(' *   - %s' % os.path.relpath(p, ROOT).replace(os.sep, '/'))
    header.append(' */')
    header_bytes = ('\n'.join(header) + '\n\n').encode('utf-8')

    refs = referrers()

    with open(OUT_JS, 'wb') as out:
        out.write(header_bytes)
        for i, path in enumerate(all_paths, 1):
            rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
            try:
                data = open(path, 'rb').read()
            except OSError as e:
                records.append({'path': rel, 'bytes': 0, 'exported': 0, 'status': 'READ_FAILED: %s' % e,
                                'sha256': '', 'bom': False})
                continue
            try:
                data.decode('utf-8')
                encoding = 'UTF-8'
            except UnicodeDecodeError:
                encoding = '非 UTF-8'
                not_utf8.append(rel)
            bom = data.startswith(b'\xef\xbb\xbf')
            digest = sha256(data)
            ref = ('index.html <script> #%d' % (rank[path] + 1)) if path in rank else '动态/其他引用'
            if path == os.path.abspath(os.path.join(ROOT, 'sw.js')):
                ref = 'js/app.js 中 navigator.serviceWorker.register'
            block = (
                '/* ==================== FILE %02d/%02d ====================\n'
                ' * path: %s\n'
                ' * bytes: %d\n'
                ' * sha256: %s\n'
                ' * encoding: %s%s\n'
                ' * referenced-by: %s\n'
                ' * ======================================================== */\n'
                % (i, total, rel, len(data), digest, encoding, ' (BOM)' if bom else '', ref)
            ).encode('utf-8')
            start = out.tell() + len(block)
            out.write(block)
            out.write(data)
            out.write(b'\n')
            exported = out.tell() - start
            records.append({'path': rel, 'bytes': len(data), 'exported': exported, 'status': 'OK',
                            'sha256': digest, 'bom': bom, 'encoding': encoding,
                            'offset': start, 'ref': ref})

    # 回读校验
    blob = open(OUT_JS, 'rb').read()
    for rec in records:
        if rec['status'] != 'OK':
            continue
        segment = blob[rec['offset']:rec['offset'] + rec['bytes']]
        if len(segment) != rec['bytes'] or sha256(segment) != rec['sha256']:
            rec['status'] = 'VERIFY_FAILED'

    ok = [r for r in records if r['status'] == 'OK']
    failed = [r for r in records if r['status'] != 'OK']
    total_bytes = sum(r['bytes'] for r in records)

    lines = []
    lines.append('TAPIN 源码导出清单（SOURCE_MANIFEST）')
    lines.append('=' * 78)
    lines.append('生成时间      : %s' % datetime.now().strftime('%Y-%m-%d %H:%M:%S'))
    lines.append('扫描根目录    : %s' % ROOT)
    lines.append('扫描类型      : .js / .mjs / .cjs（递归，含隐藏目录，排除导出产物自身）')
    lines.append('扫描文件数    : %d' % total)
    lines.append('成功导出      : %d' % len(ok))
    lines.append('失败/遗漏     : %d' % len(failed))
    lines.append('源码总字节    : %d' % total_bytes)
    lines.append('FULL_SOURCE.js: %d 字节 (%.2f MB)' % (os.path.getsize(OUT_JS), os.path.getsize(OUT_JS) / 1048576))
    lines.append('')
    lines.append('%-4s %-34s %10s %10s %-6s %-6s %-8s %s' % ('#', '文件路径', '字节', '导出字节', 'BOM', '编码', '状态', '引用方式'))
    lines.append('注：导出字节 = 原始字节 + 1（文件间分隔换行）；完整性校验按原始字节切片精确比对。')
    lines.append('-' * 120)
    for i, r in enumerate(records, 1):
        lines.append('%-4d %-34s %10d %10d %-6s %-6s %-8s %s' % (
            i, r['path'], r['bytes'], r['exported'], '是' if r['bom'] else '否',
            r.get('encoding', '-'), r['status'], r.get('ref', '-')))
    lines.append('')
    lines.append('SHA256 校验值（逐文件）')
    lines.append('-' * 78)
    for r in records:
        lines.append('%s  %s' % (r['sha256'] or '-', r['path']))
    lines.append('')
    lines.append('依赖与加载关系')
    lines.append('-' * 78)
    lines.append('- 全部脚本为经典 <script>（非 ES Module），共享全局命名空间 window.WF。')
    lines.append('- index.html 按以下顺序加载：')
    for i, p in enumerate(order, 1):
        lines.append('  %02d. %s' % (i, os.path.relpath(p, ROOT).replace(os.sep, '/')))
    lines.append('- Service Worker：js/app.js 调用 navigator.serviceWorker.register(\'./sw.js\')。')
    lines.append('- sw.js 预缓存清单包含 index.html、css、data 与全部 js 模块。')
    lines.append('- 数据文件先于业务模块加载：dictionaries/words-*/corpus-*/grammar-ja → js/*。')
    dynamic = [n for n in refs if n[1] != 'registry']
    if dynamic:
        for rel, kind, desc in dynamic:
            lines.append('- 动态引用：%s [%s] %s' % (rel, kind, desc))
    else:
        lines.append('- 未发现动态 import、Worker、require 或动态 script 注入。')
    lines.append('')
    lines.append('完整性验证')
    lines.append('-' * 78)
    lines.append('[%s] 扫描文件数 = 导出文件数（%d = %d）' % ('通过' if total == len(ok) else '失败', total, len(ok)))
    lines.append('[%s] 逐文件字节与 SHA256 回读校验（%d/%d 一致）' % ('通过' if not failed else '失败', len(ok), total))
    lines.append('[%s] 无截断、无省略、无读取失败' % ('通过' if not failed else '失败'))
    if not_utf8:
        lines.append('[注意] 以下文件不是 UTF-8：%s' % ', '.join(not_utf8))
    else:
        lines.append('[通过] 全部文件可按 UTF-8 解码，原文完整保留')
    if failed:
        lines.append('[失败明细]')
        for r in failed:
            lines.append('  - %s : %s' % (r['path'], r['status']))
    else:
        lines.append('[通过] 无法读取或无法纳入的文件：无')
    lines.append('')
    lines.append('说明：本清单与 FULL_SOURCE.js 均为只读审查产物，不修改任何生产代码。')

    with open(OUT_MANIFEST, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines) + '\n')

    print('FULL_SOURCE.js  ->', OUT_JS, os.path.getsize(OUT_JS), 'bytes')
    print('SOURCE_MANIFEST ->', OUT_MANIFEST, os.path.getsize(OUT_MANIFEST), 'bytes')
    print('files: %d, ok: %d, failed: %d' % (total, len(ok), len(failed)))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
