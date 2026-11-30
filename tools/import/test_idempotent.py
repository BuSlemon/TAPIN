import hashlib
import os
import sqlite3
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
files = [os.path.join(ROOT, 'data', 'corpus-ja.js'), os.path.join(ROOT, 'data', 'corpus-en.js')]


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


before = {os.path.basename(f): sha(f) for f in files}
db = os.path.join(ROOT, 'tools', 'import', 'tapin.db')
conn = sqlite3.connect(db)
conn.execute("INSERT OR REPLACE INTO user_word_progress (word_id, state, mastery, attempts, correct, starred, hidden, last_studied_at) VALUES ('ja-jmdict-1000320','learning',42,3,2,1,0,1)")
conn.execute("INSERT INTO word_review_history (word_id, result, ms, at, source) VALUES ('ja-jmdict-1000320',1,1200,1,'test')")
conn.commit()
counts_before = dict(conn.execute('select lang, count(*) from words group by lang').fetchall())
conn.close()

rc = subprocess.call([sys.executable, os.path.join(ROOT, 'tools', 'import', 'build_corpus.py')])
print('build rc', rc)
after = {os.path.basename(f): sha(f) for f in files}
conn = sqlite3.connect(db)
counts_after = dict(conn.execute('select lang, count(*) from words group by lang').fetchall())
user_rows = conn.execute("select word_id, state, mastery, starred from user_word_progress where word_id='ja-jmdict-1000320'").fetchall()
hist = conn.execute("select count(*) from word_review_history where word_id='ja-jmdict-1000320'").fetchone()[0]
conn.close()
print('hash equal:', before == after, before, after)
print('counts before/after:', counts_before, counts_after)
print('user progress survived:', user_rows, 'review rows:', hist)
