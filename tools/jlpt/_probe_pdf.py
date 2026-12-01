# -*- coding: utf-8 -*-
import io, os, requests
from pypdf import PdfReader

CACHE = os.path.join(os.path.dirname(__file__), '.cache')
os.makedirs(CACHE, exist_ok=True)
BASE = 'https://www.jlpt.jp/samples/sample2018/pdf/'
for name in ['N5V.pdf', 'N5answer.pdf', 'N4G.pdf', 'N2V.pdf']:
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        r = requests.get(BASE + name, timeout=60)
        print(name, r.status_code, len(r.content))
        open(path, 'wb').write(r.content)
    rd = PdfReader(path)
    print('=====', name, 'pages', len(rd.pages))
    txt = '\n'.join((p.extract_text() or '') for p in rd.pages)
    print(txt[:1500].replace('\n', ' | '))
