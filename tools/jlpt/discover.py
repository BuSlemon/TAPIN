#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JLPT 官方样题来源发现与登记

从 JLPT 官方网站的样题索引页解析出真实 PDF 清单，写入 sources.json。
只登记官方公开样题；不抓取任何需要登录、付费或违反使用条款的内容。

用法：
  python tools/jlpt/discover.py            # 刷新 sources.json
  python tools/jlpt/discover.py --dry-run  # 只打印，不写文件
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from html import unescape
from urllib.parse import urljoin

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = os.path.join(HERE, 'sources.json')

INDEX_PAGES = [
    'https://www.jlpt.jp/e/samples/sampleindex.html',
    'https://www.jlpt.jp/samples/sampleindex.html',
]

SECTION_BY_CODE = {
    'V': ('文字・語彙', '文字词汇'),
    'G': ('文法', '语法'),
    'R': ('読解', '阅读'),
    'L': ('聴解', '听力'),
    'answer': ('正答表', '答案'),
    'script': ('聴解スクリプト', '听力原文'),
    'sheet': ('解答用紙', '答题卡'),
}

LICENSE = {
    'name': 'JLPT 官方公开样题（Japan Foundation / JEES 著作权）',
    'type': 'official-copyright',
    'usage': 'internal-analysis-only',
    'redistribute_text': False,
    'note': '仅用于本地学习分析与派生知识（词汇/语法事实、统计），不将题干、选项、阅读/听力原文写入公开词库。',
}

TITLE_RE = re.compile(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.*?)</a>', re.I | re.S)


def clean(text):
    text = re.sub(r'<[^>]+>', '', text or '')
    return re.sub(r'\s+', ' ', unescape(text)).strip()


def classify(url):
    name = url.rsplit('/', 1)[-1]
    m = re.match(r'(N[1-5])([A-Za-z]+)\.pdf$', name)
    if not m:
        return None
    level, code = m.group(1), m.group(2)
    if code not in SECTION_BY_CODE:
        return None
    section_ja, section_zh = SECTION_BY_CODE[code]
    ym = re.search(r'/samples/sample(\d{4})/', url)
    year = int(ym.group(1)) if ym else None
    src_id = 'jlpt-official-%s-%s-%s' % (year or 'unknown', level.lower(), code.lower())
    return {
        'id': src_id,
        'name': 'JLPT 官方样题 %s %s' % (year or '', level),
        'kind': 'official-sample',
        'official': True,
        'url': url,
        'file_name': name,
        'level': level,
        'year': year,
        'section_ja': section_ja,
        'section_zh': section_zh,
        'code': code,
        'license': dict(LICENSE),
        'status': 'collectable',       # collectable | needs-review | paused | stale | failed | done
        'material_count': 0,
        'last_checked_at': None,
        'last_success_at': None,
        'sha256': None,
        'bytes': None,
        'http_status': None,
        'content_version': None,
        'errors': [],
        'note': '',
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()

    found = {}
    errors = []
    for page in INDEX_PAGES:
        try:
            r = requests.get(page, timeout=30, headers={'User-Agent': 'TAPIN-JLPT-Collector/1.0 (educational analysis)'})
            r.raise_for_status()
        except Exception as exc:  # 网络失败不阻塞其他入口
            errors.append({'url': page, 'error': str(exc)})
            continue
        for href, text in TITLE_RE.findall(r.text):
            url = urljoin(page, href)
            item = classify(url)
            if not item:
                continue
            if item['id'] in found:
                found[item['id']]['title'] = found[item['id']].get('title') or clean(text)
                continue
            item['title'] = clean(text)
            item['index_page'] = page
            found[item['id']] = item

    items = sorted(found.values(), key=lambda x: (x['year'] or 0, x['level'], x['code']))
    doc = {
        'generated_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'discovered_from': INDEX_PAGES,
        'license_policy': LICENSE,
        'errors': errors,
        'sources': items,
    }
    print('发现 %d 个官方 PDF，入口错误 %d 个' % (len(items), len(errors)))
    for it in items[:6]:
        print('  ', it['id'], it['url'])
    if args.dry_run:
        return
    with open(SOURCES, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
    print('已写入', SOURCES)


if __name__ == '__main__':
    main()
