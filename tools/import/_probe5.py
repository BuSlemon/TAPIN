# -*- coding: utf-8 -*-
"""定位指定 JMdict 条目为何被归入某专题（含 gloss 正则路径）"""
import json, os, re, sys, tarfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_exam_topics as b

target = sys.argv[1] if len(sys.argv) > 1 else '1184140'
want = 'ja-trade'
t = tarfile.open(os.path.join(b.CACHE, 'jmdict_full.bin'))
words = json.loads(t.extractfile(t.getnames()[0]).read())['words']
topic = [x for x in b.TOPICS if x['id'] == want][0]
subs = [k for k in topic['kws'] if not k.startswith('^')]
exact = set(k[1:] for k in topic['kws'] if k.startswith('^'))
gre = re.compile(r'\b(?:%s)\b' % '|'.join(topic['gloss']))
for e in words:
    if str(e['id']) != target:
        continue
    text = b.entry_text(e)
    gl = ' | '.join(b.entry_glosses(e)).lower()
    print('id', e['id'], 'spell', b.bc.entry_spelling(e), 'text', text)
    print('  all glosses:', b.entry_glosses(e))
    print('  fields', sorted(b.entry_fields(e)), 'misc', sorted(b.entry_misc(e)))
    print('  kw hit:', [k for k in subs if k in text], 'exact:', [x for x in b.entry_texts(e) if x in exact])
    m = gre.search(gl)
    print('  gloss regex hit:', m.group(0) if m else None)
    print('  jmdict_ok:', b.jmdict_ok(e), 'freq_rank:', b.freq_rank(e))
