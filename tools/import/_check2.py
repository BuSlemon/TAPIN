# -*- coding: utf-8 -*-
import json, io, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
s = io.open(os.path.join(ROOT, 'data', 'corpus-index.js'), encoding='utf-8').read()
i = s.index('W.CORPUS_EXTRAS = ') + len('W.CORPUS_EXTRAS = ')
j = s.index('\n})(window.WF')
d = json.loads(s[i:j].rstrip().rstrip(';'))
idx = d['jaTopicIndex']
print('1184140 ->', idx.get('ja-jmdict-1184140'))
trade = [w for w, ds in idx.items() if 'ja-trade' in ds]
print('ja-trade', len(trade))
print('first 12 ids:', trade[:12])
newc = {t[0]: t for t in d['jaTopicCorpus']}
base_s = io.open(os.path.join(ROOT, 'data', 'corpus-ja.js'), encoding='utf-8').read()
ai = base_s.index('W.JA_CORPUS = ') + len('W.JA_CORPUS = ')
base = {t[0]: t for t in json.loads(base_s[ai:base_s.rindex(']') + 1])}
for w in trade[:12]:
    t = newc.get(w) or base.get(w)
    print(' ', w, t[1] if t else 'MISSING', 'base' if w in base else 'new')
