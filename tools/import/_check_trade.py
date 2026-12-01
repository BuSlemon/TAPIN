# -*- coding: utf-8 -*-
import json, io, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
s = io.open(os.path.join(ROOT, 'data', 'corpus-index.js'), encoding='utf-8').read()
i = s.index('W.CORPUS_EXTRAS = ') + len('W.CORPUS_EXTRAS = ')
j = s.index('\n})(window.WF')
d = json.loads(s[i:j].rstrip().rstrip(';'))
idx = d['jaTopicIndex']
corpus = {t[0]: t for t in d['jaTopicCorpus']}
# 基础库补充
bs = io.open(os.path.join(ROOT, 'data', 'corpus-ja.js'), encoding='utf-8').read()
ai = bs.index('W.JA_CORPUS = ') + len('W.JA_CORPUS = ')
bj = bs.rindex(']') + 1
for t in json.loads(bs[ai:bj]):
    corpus.setdefault(t[0], t)
for topic in ('ja-trade', 'ja-travel', 'ja-food', 'ja-acad'):
    ids = [wid for wid, ds in idx.items() if topic in ds]
    spells = [corpus[w][1] for w in ids if w in corpus]
    print(topic, len(ids), '首 20:', '/'.join(spells[:20]))
    for bad in ('下', 'ビル', '袋', '店', '棚'):
        if bad in spells:
            print('   [WARN] 含', bad, [w for w in ids if corpus.get(w, [None, ''])[1] == bad])
