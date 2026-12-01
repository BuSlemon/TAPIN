# -*- coding: utf-8 -*-
"""数据源结构检查（只读）"""
import csv
import json
import os
import sqlite3
import zipfile

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')


def main():
    # ECDICT
    z = zipfile.ZipFile(os.path.join(CACHE, 'ecdict.bin'))
    print('ECDICT files:', [(n, z.getinfo(n).file_size) for n in z.namelist()])
    dbp = os.path.join(CACHE, 'ecdict.db')
    if not os.path.exists(dbp):
        name = [n for n in z.namelist() if n.endswith('.db')][0]
        with z.open(name) as f, open(dbp, 'wb') as o:
            o.write(f.read())
    print('db size:', os.path.getsize(dbp))
    con = sqlite3.connect(dbp)
    cur = con.cursor()
    tables = cur.execute("select name, sql from sqlite_master where type='table'").fetchall()
    for t in tables:
        print('TABLE', t[0], (t[1] or '')[:300])
    print('rows:', cur.execute('select count(*) from stardict').fetchone())
    row = cur.execute(
        'select word,phonetic,definition,translation,pos,collins,oxford,tag,bnc,frq,exchange '
        'from stardict where word=?', ('bank',)).fetchone()
    print('bank:', row)

    # JLPT
    total = 0
    for lv in ['n5', 'n4', 'n3', 'n2', 'n1']:
        rows = list(csv.DictReader(open(os.path.join(CACHE, 'jlpt_' + lv), encoding='utf-8')))
        print(lv, len(rows))
        total += len(rows)
    print('jlpt total', total)

    # CEFR
    rows = list(csv.DictReader(open(os.path.join(CACHE, 'cefr_wordlist'), encoding='utf-8'), delimiter=';'))
    from collections import Counter
    print('cefr total', len(rows), Counter(r['CEFR'] for r in rows).most_common())

    # Examples
    zz = zipfile.ZipFile(os.path.join(CACHE, 'jmdict_examples.bin'))
    print('examples files:', zz.namelist())
    ex = json.loads(zz.read(zz.namelist()[0]).decode('utf-8'))
    print('examples keys:', list(ex.keys()))
    print(json.dumps(ex.get('words', [])[:1], ensure_ascii=False)[:900])


if __name__ == '__main__':
    main()
