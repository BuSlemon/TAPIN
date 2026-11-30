# -*- coding: utf-8 -*-
import json, io, os, re
p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'verify_dicts.log')
s = io.open(p, encoding='utf-8', errors='replace').read()
s = re.sub(r'\x1b\[[0-9;]*m', '', s)
m = re.search(r'COUNTS\s+(\{.*?\})\s*\n', s)
d = json.loads(m.group(1))
print('all=%d ja=%d en=%d extras=%s' % (d['all'], d['ja'], d['en'], d['extras']))
for k, v in d['dicts'].items():
    print('%-10s %-6s %-4s %5d' % (k, v['lang'], v['kind'], v['total']))
m = re.search(r'PROBES\s+(\{.*?\})\s*\n', s)
if m:
    pr = json.loads(m.group(1))
    for k, v in pr.items():
        print(k, '->', [x['spelling'] for x in v['items']], 'allInDict=', v['allInDict'])
