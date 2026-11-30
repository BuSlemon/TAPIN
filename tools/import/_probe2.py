# -*- coding: utf-8 -*-
import json, os, sys, tarfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_exam_topics as b

CACHE = b.CACHE
t = tarfile.open(os.path.join(CACHE, 'jmdict_full.bin'))
words = json.loads(t.extractfile(t.getnames()[0]).read())['words']

wanted = set(sys.argv[1:]) or {'コロコロ', 'アンドロイド', 'サルバルサン', 'お袋'}
for w in words:
    sp = b.bc.entry_spelling(w)
    if sp not in wanted:
        continue
    text = b.entry_text(w)
    print('==', sp, '| id', w['id'], '| text:', text[:60])
    print('   fields:', sorted(b.entry_fields(w)), '| misc:', sorted(b.entry_misc(w)))
    for topic in b.TOPICS:
        why = []
        if topic['fields'] & b.entry_fields(w):
            why.append('field:' + ','.join(topic['fields'] & b.entry_fields(w)))
        if topic['misc'] & b.entry_misc(w):
            why.append('misc:' + ','.join(topic['misc'] & b.entry_misc(w)))
        kws = [k for k in topic['kws'] if k in text]
        if kws:
            why.append('kw:' + ','.join(kws))
        if why:
            print('   ->', topic['id'], ' '.join(why))
    print('   gloss:', ', '.join(b.entry_glosses(w)[:4]))
