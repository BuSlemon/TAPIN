# -*- coding: utf-8 -*-
import json, glob, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
target = "辞めさせて"
for p in glob.glob(r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\parsed\*.json"):
    d = json.load(open(p, encoding="utf-8"))
    for q in (d.get("questions") or []):
        blob = json.dumps(q, ensure_ascii=False)
        if target in blob:
            print("==", d["material_id"], q["id"], q["type"], "ans", q.get("answer"))
            print("STEM:", (q.get("stem") or "")[:300])
            for i, o in enumerate(q.get("options") or [], 1):
                print(" ", i, "*" if i == q.get("answer") else " ", (o or "")[:150])
            print("FLAGS", q.get("flags"))
