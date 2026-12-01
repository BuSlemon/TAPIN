# -*- coding: utf-8 -*-
"""调试：打印答案 PDF 的视觉行（y / x / 字号 / 文本）。"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse
import pymupdf

name = sys.argv[1] if len(sys.argv) > 1 else 'jlpt-official-2018-n1-answer.pdf'
pages = [int(x) for x in sys.argv[2:]] if len(sys.argv) > 2 else None
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache', 'files', name)
doc = pymupdf.open(path)
for i, page in enumerate(doc):
    if pages and (i + 1) not in pages:
        continue
    print('--- page %d ---' % (i + 1))
    for r in parse.page_rows(page):
        parts = ['%.1f:%.1f:%.1f:%s' % (s['x0'], s['x1'], s['size'], parse.clean_text(s['text'])) for s in r['segs']]
        print('y=%.1f | %s' % (r['cy'], ' | '.join(parts)))
