# -*- coding: utf-8 -*-
import json, tarfile, os
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')
t = tarfile.open(os.path.join(CACHE, 'jmdict_full.bin'))
data = json.loads(t.extractfile(t.getnames()[0]).read())
want = ['ラウンド', '稼業', 'ネーミング', 'プロデュース', 'レジスタンス']
for w in data['words']:
    texts = [k.get('text') for k in (w.get('kanji') or []) + (w.get('kana') or [])]
    if not any(x in want for x in texts):
        continue
    gl = []
    for s in w.get('sense') or []:
        gl += [g.get('text') for g in s.get('gloss') or [] if g.get('lang') == 'eng']
    print(w['id'], texts, '|', '; '.join(gl)[:160])
