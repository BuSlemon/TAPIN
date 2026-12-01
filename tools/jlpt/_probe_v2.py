# -*- coding: utf-8 -*-
import json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
base = r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\extracted"
nw = json.load(open(base + r"\new-words.json", encoding="utf-8"))["words"]
print("new", len(nw))
for w in nw[:30]:
    print(w["spelling"], w["kana"], w["pos"], w["level"], "|", w["zh"], "|", (w["senses"][0]["def_en"][:34] if w["senses"] else "NO-SENSE"))
g = json.load(open(base + r"\grammar.json", encoding="utf-8"))
print("--- occ")
for x in g["occurrences"]:
    print(x["count"], x["name"], x["types"][:2])
print("--- cand")
for x in g["candidates"]:
    print(x["count"], x["pattern"], x["types"], x["levels"])
print("--- colloc")
for x in g["collocations"][:8]:
    print(x["count"], x["noun"] + x["particle"] + x["verb"])
