#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""调试辅助：按行打印 bbox / 字号 / 文本，识别振假名、题号与选项布局。"""
import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')


def main():
    name = sys.argv[1]
    page_no = int(sys.argv[2])
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        path = os.path.join(CACHE, 'files', name)
    doc = pymupdf.open(path)
    page = doc[page_no - 1]
    d = page.get_text('dict')
    for block in d['blocks']:
        if block.get('type') != 0:
            print('[image block]', block.get('bbox'))
            continue
        for line in block['lines']:
            spans = line['spans']
            text = ''.join(s['text'] for s in spans)
            sizes = sorted({round(s['size'], 1) for s in spans})
            print('y=%6.1f x=%6.1f h=%4.1f sizes=%s | %r' % (
                line['bbox'][1], line['bbox'][0], line['bbox'][3] - line['bbox'][1], sizes, text))
    print('--- images:', len(page.get_images(full=True)), 'drawings:', len(page.get_drawings()))


if __name__ == '__main__':
    main()
