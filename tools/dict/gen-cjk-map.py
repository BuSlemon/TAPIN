# -*- coding: utf-8 -*-
"""由 Unihan 权威数据生成中日汉字关联 / 简繁 / 音训读紧凑表。

数据源：https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip
使用字段：kTraditionalVariant / kSimplifiedVariant / kZVariant /
          kJapaneseOldVariant / kJapaneseNewVariant /
          kJapaneseOn / kJapaneseKun

用法：
  python tools/dict/gen-cjk-map.py <Unihan 解压目录> [输出文件]

生成 data/dict-cjk-map.js，运行时由 engine/dict-cjk.js 解析。
"""
import os
import sys
from collections import defaultdict

OUT_DEFAULT = os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'dict-cjk-map.js')

# 常用汉字优先：只保留组内字符均落在 CJK 统一表意区（含扩展 A）的组，
# 避免把生僻异构字整组载入前端。
def is_cjk(ch):
    cp = ord(ch)
    return (0x3400 <= cp <= 0x4DBF) or (0x4E00 <= cp <= 0x9FFF) or (0xF900 <= cp <= 0xFAFF)


def parse_variants(path):
    pairs = []          # (a, b) 等价对
    s2t = {}
    t2s = {}
    for line in open(path, 'r', encoding='utf-8'):
        if not line or line[0] != 'U':
            continue
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 3:
            continue
        key = chr(int(parts[0][2:], 16))
        field = parts[1]
        values = []
        for raw in parts[2].split():
            raw = raw.split('<')[0]
            if raw.startswith('U+'):
                try:
                    values.append(chr(int(raw[2:], 16)))
                except ValueError:
                    pass
        if not values:
            continue
        if field == 'kTraditionalVariant':
            for v in values:
                if v != key:
                    s2t.setdefault(key, v)
                    pairs.append((key, v))
        elif field == 'kSimplifiedVariant':
            for v in values:
                if v != key:
                    t2s.setdefault(key, v)
                    pairs.append((key, v))
        elif field in ('kZVariant', 'kJapaneseOldVariant', 'kJapaneseNewVariant'):
            for v in values:
                if v != key:
                    pairs.append((key, v))
    return pairs, s2t, t2s


def build_groups(pairs):
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for a, b in pairs:
        if is_cjk(a) and is_cjk(b):
            union(a, b)
    groups = defaultdict(list)
    for ch in list(parent):
        groups[find(ch)].append(ch)
    out = []
    for root, chars in groups.items():
        uniq = sorted(set(chars), key=lambda c: ord(c))
        if 2 <= len(uniq) <= 6:
            out.append(''.join(uniq))
    out.sort(key=lambda s: (-len(s), s))
    return out


def parse_readings(path, chars):
    on = {}
    kun = {}
    for line in open(path, 'r', encoding='utf-8'):
        if not line or line[0] != 'U':
            continue
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 3:
            continue
        ch = chr(int(parts[0][2:], 16))
        if ch not in chars:
            continue
        field, value = parts[1], parts[2]
        if field == 'kJapaneseOn':
            on[ch] = ','.join(v for v in value.split() if v)
        elif field == 'kJapaneseKun':
            kun[ch] = ','.join(v for v in value.split() if v)
    return on, kun


def pack_map(d):
    return ';'.join('%s:%s' % (k, v) for k, v in sorted(d.items(), key=lambda kv: ord(kv[0])))


def main():
    if len(sys.argv) < 2:
        print('usage: python tools/dict/gen-cjk-map.py <unihan_dir> [out]')
        return 2
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else OUT_DEFAULT
    pairs, s2t, t2s = parse_variants(os.path.join(src, 'Unihan_Variants.txt'))
    groups = build_groups(pairs)
    group_chars = set()
    for g in groups:
        group_chars.update(g)
    on, kun = parse_readings(os.path.join(src, 'Unihan_Readings.txt'), group_chars)
    # 音训读只保留有关联组的字，控制体积；常见单字读音覆盖已在组内的字。
    payload = (
        'window.WF = window.WF || {};\n'
        '/* 由 tools/dict/gen-cjk-map.py 生成，请勿手工编辑。\n'
        ' * 数据源：Unihan 18.0.0 (2026-07-31) kTraditionalVariant / kSimplifiedVariant /\n'
        ' * kZVariant / kJapaneseOldVariant / kJapaneseNewVariant / kJapaneseOn / kJapaneseKun。\n'
        ' * 许可：Unicode Terms of Use (https://www.unicode.org/terms_of_use.html) */\n'
        'WF.DICT_CJK = {\n'
        '  version: "18.0.0",\n'
        '  generatedAt: "2026-07-31",\n'
        '  groups: %s,\n'
        '  s2t: %s,\n'
        '  t2s: %s,\n'
        '  on: %s,\n'
        '  kun: %s\n'
        '};\n'
    ) % (
        js_array(groups),
        js_str(pack_map(s2t)),
        js_str(pack_map(t2s)),
        js_str(pack_map(on)),
        js_str(pack_map(kun)),
    )
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(payload)
    print('groups=%d s2t=%d t2s=%d on=%d kun=%d bytes=%d' % (
        len(groups), len(s2t), len(t2s), len(on), len(kun), len(payload.encode('utf-8'))))
    return 0


def js_str(s):
    # JSON 字符串即合法 JS 字符串；避免在文本中出现 </script>
    import json
    return json.dumps(s, ensure_ascii=False).replace('</', '<\\/')


def js_array(items):
    import json
    return '[\n    ' + ',\n    '.join(json.dumps(x, ensure_ascii=False) for x in items) + '\n  ]'


if __name__ == '__main__':
    sys.exit(main())
