# -*- coding: utf-8 -*-
import json, glob, os, collections, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
files = glob.glob(r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\parsed\*.json")
tot = 0
by = collections.Counter()
empty_stem = 0
empty_opt = 0
flags = collections.Counter()
for p in files:
    d = json.load(open(p, encoding="utf-8"))
    for q in d.get("questions") or []:
        tot += 1
        by[(d["level"], q["type"])] += 1
        if not (q.get("stem") or "").strip(): empty_stem += 1
        if len([o for o in q.get("options") or [] if o]) < 4: empty_opt += 1
        for f in q.get("flags") or []: flags[f] += 1
print("files", len(files), "questions", tot, "empty_stem", empty_stem, "opt<4", empty_opt)
for (lv, t), n in sorted(by.items()):
    print(lv, t, n)
print(flags)
