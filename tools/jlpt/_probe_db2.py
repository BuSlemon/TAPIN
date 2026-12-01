# -*- coding: utf-8 -*-
import sqlite3, sys, io, re, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
conn = sqlite3.connect(r"F:\Documents\Trae-CN\temp_20261119_02\tools\import\tapin.db")
cur = conn.cursor()
print("langs", cur.execute("select lang, count(*) from words group by lang").fetchall())
print("sources", cur.execute("select source_id, count(*) from words group by source_id").fetchall())
print("sample", cur.execute("select id,spelling,kana,pos,level from words where lang='ja' limit 5").fetchall())
src = open(r"F:\Documents\Trae-CN\temp_20261119_02\data\corpus-ja.js", encoding="utf-8").read()
print("corpus-ja bytes", len(src))
m = re.search(r"WF\.(\w+)\s*=", src)
print("var", m.group(1) if m else None)
import json
j = re.search(r"=\s*(\[\[.*\]\])\s*;?\s*$", src, re.S)
print("array found", bool(j))
