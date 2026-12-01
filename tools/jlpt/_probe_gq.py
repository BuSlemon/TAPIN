# -*- coding: utf-8 -*-
import json, glob, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
n = 0
for p in glob.glob(r"F:\Documents\Trae-CN\temp_20261119_02\tools\jlpt\parsed\*.json"):
    d = json.load(open(p, encoding="utf-8"))
    for q in (d.get("questions") or []):
        if q["type"] in ("grammar_fill", "text_grammar"):
            opts = [o for o in q["options"] if o]
            if any(len(o) > 25 for o in opts):
                n += 1
                if n > 6: sys.exit()
                print("==", d["material_id"], q["id"], q["type"], "ans", q.get("answer"))
                print("STEM:", (q.get("stem") or "")[:200])
                for i, o in enumerate(opts, 1):
                    print(" ", i, "*" if i == q.get("answer") else " ", o[:120])
                print("FLAGS", q.get("flags"))
