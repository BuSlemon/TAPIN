# -*- coding: utf-8 -*-
import os, pymupdf
CACHE = os.path.join(os.path.dirname(__file__), '.cache')
for name in ['N5V.pdf', 'N4G.pdf', 'N2V.pdf']:
    doc = pymupdf.open(os.path.join(CACHE, name))
    print('=====', name, doc.page_count)
    txt = '\n'.join(page.get_text('text') for page in doc)
    print(txt[:1200].replace('\n', ' | '))
