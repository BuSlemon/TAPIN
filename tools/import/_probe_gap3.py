# -*- coding: utf-8 -*-
import io, os, re, json
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ids = ['1702340', '1202440', '1921990', '1567920', '1581630', '1478620',
       '1206100', '1328810', '2847901', '1387990', '1578850', '1000580', '1242600']
base = io.open(os.path.join(ROOT, 'data', 'corpus-ja.js'), encoding='utf-8').read()
idx = io.open(os.path.join(ROOT, 'data', 'corpus-index.js'), encoding='utf-8').read()
for n in ids:
    wid = 'ja-jmdict-' + n
    print(wid, 'inBase=', wid in base, 'inIndexTuple=', wid in idx.split('jaTopicIndex')[0])
