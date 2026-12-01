# -*- coding: utf-8 -*-
import sqlite3, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
from janome.tokenizer import Tokenizer
t = Tokenizer()
for s in ["あしたは雨ですか。", "彼は会議に取り組んだ。", "この問題では、次の文の（　）に入れるのに最もよいものを選びなさい。"]:
    print("==", s)
    for tok in t.tokenize(s):
        print(tok.surface, tok.part_of_speech, tok.infl_type, tok.infl_form, tok.base_form, getattr(tok, "reading", None), getattr(tok, "phonetic", None))
conn = sqlite3.connect(r"F:\Documents\Trae-CN\temp_20261119_02\tools\import\tapin.db")
cur = conn.cursor()
print(cur.execute("select count(*) from words").fetchone())
print(cur.execute("select count(*) from words where lang='ja'").fetchone())
print(cur.execute("select sql from sqlite_master where name='words'").fetchone()[0])
print(cur.execute("select sql from sqlite_master where name='word_senses'").fetchone()[0])
print(cur.execute("select id,spelling,kana,pos,level,zh_source from words where lang='ja' and spelling='雨'").fetchall())
