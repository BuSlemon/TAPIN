#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""临时探针：验证 tesseract 日语 OCR 可用性。"""
import os
import subprocess
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
PDF = os.path.join(CACHE, 'files', 'jlpt-official-2012-n5-v.pdf')
TESS = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
TESSDATA = os.path.join(CACHE, 'tessdata')
OUTBASE = os.path.join(CACHE, 'ocr-probe')

os.makedirs(os.path.dirname(OUTBASE), exist_ok=True)
doc = pymupdf.open(PDF)
page = doc[0]
pix = page.get_pixmap(dpi=300)
png = OUTBASE + '-p1.png'
pix.save(png)
print('rendered', png, pix.width, 'x', pix.height)

cmd = [TESS, png, OUTBASE, '-l', 'jpn', '--tessdata-dir', TESSDATA, '--psm', '6']
print(' '.join(cmd))
r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
print('exit', r.returncode)
print('stderr', (r.stderr or '')[:1500])
txt = OUTBASE + '.txt'
if os.path.exists(txt):
    with open(txt, encoding='utf-8') as f:
        content = f.read()
    print('chars', len(content))
    print(content[:2500])
