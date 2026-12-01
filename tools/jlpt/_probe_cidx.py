# -*- coding: utf-8 -*-
import re, json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
src = open(r"F:\Documents\Trae-CN\temp_20261119_02\data\corpus-index.js", encoding="utf-8").read()
for m in re.finditer(r"W\.(\w+)\s*=\s*(\[|\{)", src):
    print("var", m.group(1), "at", m.start())
i = src.find("W.")
print(repr(src[i:i+200]))
# 尝试解析结构
for name in ["EXAM_TOPICS", "TOPIC_INDEX", "CORPUS_INDEX"]:
    m = re.search(r"W\.%s\s*=\s*(\{.*?\});" % name, src, re.S)
    print(name, bool(m))
