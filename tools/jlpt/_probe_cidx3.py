# -*- coding: utf-8 -*-
import re, json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
src = open(r"F:\Documents\Trae-CN\temp_20261119_02\data\corpus-index.js", encoding="utf-8").read()
m = re.search(r"W\.CORPUS_EXTRAS\s*=\s*(\{.*\});", src, re.S)
d = json.loads(m.group(1))
print(list(d.keys()))
for k, v in d.items():
    if isinstance(v, dict):
        print(k, len(v))
    elif isinstance(v, list):
        print(k, len(v), type(v[0]).__name__ if v else None)
        if v and isinstance(v[0], list): print("  sample", json.dumps(v[0], ensure_ascii=False)[:400])
    else:
        print(k, v)
