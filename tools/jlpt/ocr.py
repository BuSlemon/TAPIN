#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""扫描件 OCR（内部学习分析用，不公开原文）

用法：
  python tools/jlpt/ocr.py --all --max-pages 4
  python tools/jlpt/ocr.py --source jlpt-official-2012-n5-v --max-pages 3
  python tools/jlpt/ocr.py --year 2012 --max-pages 2

产物：
  tools/jlpt/ocr/<source_id>.json   每页文本、词级置信度、平均置信度
  tools/jlpt/ocr/summary.json       批次汇总（真实运行记录）

依赖：PyMuPDF、Tesseract 5（jpn.traineddata 位于 tools/jlpt/.cache/tessdata）。
原始 PDF 与 OCR 文本只保存在本地 .cache/ocr 目录，用于内部抽取，不进入公开词库。
"""
import argparse
import datetime
import json
import os
import subprocess
import sys
import tempfile

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')
FILES = os.path.join(CACHE, 'files')
OUT_DIR = os.path.join(HERE, 'ocr')
TESS = os.environ.get('TESSERACT', r'C:\Program Files\Tesseract-OCR\tesseract.exe')
TESSDATA = os.path.join(CACHE, 'tessdata')


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')


def list_pdfs(year=None):
    out = []
    if not os.path.isdir(FILES):
        return out
    for name in sorted(os.listdir(FILES)):
        if not name.endswith('.pdf'):
            continue
        sid = name[:-4]
        if not sid.startswith('jlpt-official-'):
            continue
        if year and f'-{year}-' not in sid:
            continue
        out.append(sid)
    return out


def run_tesseract(png, psm):
    base = png[:-4]
    # 该 Tesseract 安装缺少 configs/tsv，改用 -c 开关同时生成文本与词级 TSV
    cmd = [TESS, png, base, '-l', 'jpn', '--tessdata-dir', TESSDATA,
           '--psm', str(psm), '-c', 'tessedit_create_txt=1', '-c', 'tessedit_create_tsv=1']
    proc = subprocess.run(cmd, capture_output=True, text=True,
                          encoding='utf-8', errors='replace')
    if proc.returncode != 0:
        raise RuntimeError(f'tesseract exit {proc.returncode}: {(proc.stderr or "")[:400]}')
    tsv = base + '.tsv'
    words = []
    if os.path.exists(tsv):
        with open(tsv, encoding='utf-8') as f:
            rows = f.read().splitlines()
        for row in rows[1:]:
            cols = row.split('\t')
            if len(cols) < 12:
                continue
            text = cols[11].strip()
            if not text:
                continue
            try:
                conf = float(cols[10])
            except ValueError:
                continue
            words.append({'text': text, 'conf': round(conf, 1)})
    txt = base + '.txt'
    text = ''
    if os.path.exists(txt):
        with open(txt, encoding='utf-8') as f:
            text = f.read().strip()
    mean = round(sum(w['conf'] for w in words) / len(words), 1) if words else 0.0
    low = [w for w in words if w['conf'] < 60]
    return {
        'text': text,
        'chars': len(text),
        'words': len(words),
        'mean_confidence': mean,
        'low_confidence_words': len(low),
        'sample_low': [w['text'] for w in low[:8]],
    }


def ocr_pdf(source_id, max_pages=4, psm=6):
    pdf = os.path.join(FILES, source_id + '.pdf')
    if not os.path.exists(pdf):
        raise FileNotFoundError(pdf)
    doc = pymupdf.open(pdf)
    total = len(doc)
    n = min(total, max_pages) if max_pages else total
    pages = []
    with tempfile.TemporaryDirectory(prefix='tapin-ocr-') as tmp:
        for i in range(n):
            page = doc[i]
            pix = page.get_pixmap(dpi=300)
            png = os.path.join(tmp, f'p{i + 1}.png')
            pix.save(png)
            res = run_tesseract(png, psm)
            res['page'] = i + 1
            pages.append(res)
    doc.close()
    mean = round(sum(p['mean_confidence'] for p in pages) / len(pages), 1) if pages else 0.0
    return {
        'source_id': source_id,
        'pages_total': total,
        'pages_ocr': n,
        'mean_confidence': mean,
        'chars': sum(p['chars'] for p in pages),
        'low_confidence_pages': sum(1 for p in pages if p['mean_confidence'] < 60),
        'pages_detail': pages,
        'engine': 'tesseract 5 / jpn / psm ' + str(psm),
        'ocr_at': now(),
        'note': '扫描件 OCR 结果仅保存在本地，用于内部学习分析；置信度 < 60 的页面需人工复核。',
    }


def main():
    ap = argparse.ArgumentParser(description='JLPT 扫描件 OCR（内部）')
    ap.add_argument('--all', action='store_true', help='OCR 全部官方样题 PDF')
    ap.add_argument('--year', type=int, help='只处理指定年份')
    ap.add_argument('--source', help='只处理指定 source id')
    ap.add_argument('--max-pages', type=int, default=4, help='每份资料最多 OCR 页数（0=全部）')
    ap.add_argument('--psm', type=int, default=6, help='tesseract 页面分割模式')
    args = ap.parse_args()

    if not os.path.exists(TESS):
        print(json.dumps({'error': 'tesseract not found', 'path': TESS}, ensure_ascii=False))
        return 2
    if not os.path.exists(os.path.join(TESSDATA, 'jpn.traineddata')):
        print(json.dumps({'error': 'jpn.traineddata missing', 'path': TESSDATA}, ensure_ascii=False))
        return 2

    ids = [args.source] if args.source else list_pdfs(args.year)
    if not args.all and not args.source and not args.year:
        print(json.dumps({'error': 'use --all / --year / --source'}, ensure_ascii=False))
        return 2
    if not ids:
        print(json.dumps({'error': 'no pdf found'}, ensure_ascii=False))
        return 1

    os.makedirs(OUT_DIR, exist_ok=True)
    results = []
    failures = []
    for sid in ids:
        try:
            res = ocr_pdf(sid, max_pages=args.max_pages, psm=args.psm)
            with open(os.path.join(OUT_DIR, sid + '.json'), 'w', encoding='utf-8') as f:
                json.dump(res, f, ensure_ascii=False, indent=1)
            results.append({
                'source_id': sid,
                'pages_total': res['pages_total'],
                'pages_ocr': res['pages_ocr'],
                'chars': res['chars'],
                'mean_confidence': res['mean_confidence'],
            })
            print(f'[ocr] {sid} pages {res["pages_ocr"]}/{res["pages_total"]} '
                  f'chars {res["chars"]} conf {res["mean_confidence"]}', flush=True)
        except Exception as exc:  # 单份失败不阻塞其他资料
            failures.append({'source_id': sid, 'error': str(exc)})
            print(f'[ocr] FAILED {sid}: {exc}', flush=True)

    summary = {
        'run_at': now(),
        'materials': len(ids),
        'succeeded': len(results),
        'failed': len(failures),
        'mean_confidence': round(sum(r['mean_confidence'] for r in results) / len(results), 1) if results else 0,
        'results': results,
        'failures': failures,
        'command': 'python tools/jlpt/ocr.py ' + ' '.join(sys.argv[1:]),
    }
    with open(os.path.join(OUT_DIR, 'summary.json'), 'w', encoding='utf-8') as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: summary[k] for k in ('materials', 'succeeded', 'failed', 'mean_confidence')},
                     ensure_ascii=False))
    return 0 if not failures else 1


if __name__ == '__main__':
    sys.exit(main())
