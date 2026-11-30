# -*- coding: utf-8 -*-
import json, sys, io, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
base = r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\extracted"
v = json.load(open(base + r"\vocabulary.json", encoding="utf-8"))["words"]
print("--- top 25 words")
for w in v[:25]:
    print(w["count"], w["questions"], w["spelling"], w["kana"], w["pos"], w["role"] if "role" in w else w["roles"], w["confidence"], w["flags"])
print("--- new words sample")
nw = json.load(open(base + r"\new-words.json", encoding="utf-8"))["words"]
for w in nw[:25]:
    print(w["id"], w["spelling"], w["kana"], w["pos"], w["zh"], (w["senses"][0]["def_en"][:40] if w["senses"] else ""))
print("--- C words")
c = [w for w in v if w["confidence"] == "C"]
for w in c[:25]:
    print(w["count"], w["spelling"], w["kana"], w["pos"], w["flags"])
g = json.load(open(base + r"\grammar.json", encoding="utf-8"))
print("--- grammar occurrences")
for x in g["occurrences"]:
    print(x["count"], x["name"], x["levels"], x["types"][:3])
print("--- grammar candidates")
for x in g["candidates"][:20]:
    print(x["count"], x["pattern"], x["types"], x["levels"])
print("--- collocations")
for x in g["collocations"][:10]:
    print(x["count"], x["noun"] + x["particle"] + x["verb"], x["surfaces"][:2])
