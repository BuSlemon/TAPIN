import sqlite3

for path in [r'F:\Documents\Trae-CN\temp_20261119_02\tools\import\tapin.db']:
    c = sqlite3.connect(path)
    tables = [r[0] for r in c.execute("select name from sqlite_master where type='table'")]
    print(path, tables)
    for t in tables:
        print(t, [d[1] for d in c.execute('pragma table_info(%s)' % t)])
        try:
            print('  rows', c.execute('select count(*) from %s' % t).fetchone()[0])
        except Exception as e:
            print('  err', e)
    for t in tables:
        if 'word' in t:
            row = c.execute('select * from %s limit 1' % t).fetchone()
            print('sample', t, row)
