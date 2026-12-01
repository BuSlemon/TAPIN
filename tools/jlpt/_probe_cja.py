# -*- coding: utf-8 -*-
import re, json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
src = open(r"F:\Documents\Trae-CN\temp_20261119_02\data\corpus-ja.js", encoding="utf-8").read()
i = src.find("W.JA_CORPUS")
print(repr(src[i:i+60]))
print(repr(src[-200:]))
m = re.search(r"W\.JA_CORPUS\s*=\s*(\[.*\]);", src, re.S)
print("match", bool(m), len(m.group(1)) if m else 0)
rows = json.loads(m.group(1))
print("rows", len(rows), "sample", rows[0][:8])
ks = set()
for r in rows[:2000]:
    ks.add(r[4])
print(sorted(k for k in ks if k))
