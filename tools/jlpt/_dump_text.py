#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""调试辅助：打印官方样题 PDF 的 PyMuPDF 文本（按页），用于设计解析规则。"""
import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')


def dump(name, pages=None):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        path = os.path.join(CACHE, 'files', name)
    doc = pymupdf.open(path)
    print('### %s  pages=%d' % (name, doc.page_count))
    for i, page in enumerate(doc):
        if pages and (i + 1) not in pages:
            continue
        print('--- page %d ---' % (i + 1))
        print(page.get_text('text'))


if __name__ == '__main__':
    name = sys.argv[1] if len(sys.argv) > 1 else 'N5V.pdf'
    pages = [int(x) for x in sys.argv[2:]] or None
    dump(name, pages)
