# -*- coding: utf-8 -*-
import sqlite3, sys, io, os
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
p = r"F:\Documents\Trae-CN\temp_20261119_02\tools\import\ecdict.db"
print("exists", os.path.exists(p), os.path.getsize(p) if os.path.exists(p) else 0)
conn = sqlite3.connect(p)
print(conn.execute("select name, type from sqlite_master limit 20").fetchall())
