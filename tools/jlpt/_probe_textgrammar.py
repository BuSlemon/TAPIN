# -*- coding: utf-8 -*-
"""探查「文章の文法」版面：定位包含文章全体の趣旨的页，并打印其后页面行。"""
import os
import re
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from parse import page_rows  # noqa: E402

FILES = os.path.join(HERE, '.cache', 'files')


def main():
    for level in ['n2', 'n3', 'n4', 'n5']:
        path = os.path.join(FILES, 'jlpt-official-2018-%s-g.pdf' % level)
        doc = pymupdf.open(path)
        pages = []
        for i, page in enumerate(doc, 1):
            rows = page_rows(page)
            txt = ''.join(r['text'] for r in rows)
            if '文章全体' in txt or ('文章' in txt and '読んで' in txt):
                pages.append(i)
        print('==== %s pages=%d textgrammar_pages=%s' % (level, doc.page_count, pages))
        for p in pages:
            print('--- %s page %d ---' % (level, p))
            for r in page_rows(doc[p - 1]):
                segs = ' | '.join('%0.1f:%0.1f:%0.1f:%s' % (
                    s['x0'], s['x1'], s['size'], s['text'].replace('\n', ' ')) for s in r['segs'])
                print('y=%0.1f | %s' % (r['cy'], segs))


if __name__ == '__main__':
    main()
