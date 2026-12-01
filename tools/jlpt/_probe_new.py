# -*- coding: utf-8 -*-
import json, sys, io, os, sqlite3, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
sys.path.insert(0, r"F:\Documents\Trae-CN\temp_20261119_02\tools\import")
import build_corpus as bc
e = bc.Ecdict(r"F:\Documents\Trae-CN\temp_20261119_02\tools\import\ecdict.db")
for g in ["study", "stingy", "rain", "to study", "house", "run"]:
    print(g, "->", repr(e.zh_of_gloss(g)), "row:", (e.row(g) or [None]*4)[3][:80] if e.row(g) else None)
d = json.load(open(r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\extracted\new-words.json", encoding="utf-8"))
ws = d["words"]
print("new", len(ws))
for w in ws[:20]:
    print(w["id"], w["spelling"], w["kana"], w["pos"], w["level"], w["senses"][:1])
print("no-dict", sum(1 for w in ws if w["id"].startswith("ja-exam-")))
print("jmdict", sum(1 for w in ws if w["id"].startswith("ja-jmdict-")))
