# -*- coding: utf-8 -*-
import json, io, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
s = io.open(os.path.join(ROOT, 'data', 'corpus-index.js'), encoding='utf-8').read()
i = s.index('jaTopicCorpus')
j = s.index(']]', i)
chunk = s[i:j + 2]
ids = ['ja-jmdict-1702340', 'ja-jmdict-1202440', 'ja-jmdict-1921990', 'ja-jmdict-1567920',
       'ja-jmdict-1581630', 'ja-jmdict-1478620', 'ja-jmdict-1206100', 'ja-jmdict-1328810',
       'ja-jmdict-2847901', 'ja-jmdict-1387990', 'ja-jmdict-1578850', 'ja-jmdict-1000580',
       'ja-jmdict-1242600']
spells = []
for wid in ids:
    m = re.search(r'\["%s","([^"]+)"' % wid, chunk)
    spells.append((wid, m.group(1) if m else None))
print(spells)
# 检查是否落在既有语料里（同形合并）
for fn in ('words-ja.js', 'corpus-ja.js'):
    t = io.open(os.path.join(ROOT, 'data', fn), encoding='utf-8').read()
    hits = [sp for _, sp in spells if sp and ('"%s"' % sp) in t]
    print(fn, 'contains spellings:', hits)
