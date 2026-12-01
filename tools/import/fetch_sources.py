#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TAPIN 真实词库数据源下载器（仅标准库 + curl）

用法：
    python tools/import/fetch_sources.py

行为：
- 通过 api.github.com 获取 Release 资产或仓库文件（github.com 直连在部分网络不可用）。
- 下载结果写入 tools/import/.cache/，已存在且非空则跳过。
- 生成 tools/import/source_registry.json，记录仓库、版本、授权、SHA256、下载时间。
- 不做任何数据清洗；清洗与入库在 build_corpus.py 中完成。
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(ROOT, '.cache')
REGISTRY = os.path.join(ROOT, 'source_registry.json')
API = 'https://api.github.com'
UA = 'TAPIN-Importer/1.0'

# name: (repo, kind, selector, license, attribution)
SOURCES = [
    ('jmdict_common', 'scriptin/jmdict-simplified', 'release_asset',
     r'jmdict-eng-common-.*\.json\.zip$', 'CC BY-SA 4.0',
     'JMdict, Electronic Dictionary Research and Development Group'),
    ('jmdict_full', 'scriptin/jmdict-simplified', 'release_asset',
     r'^jmdict-eng-\d.*\.json\.tgz$', 'CC BY-SA 4.0',
     'JMdict (full), Electronic Dictionary Research and Development Group'),
    ('jmdict_examples', 'scriptin/jmdict-simplified', 'release_asset',
     r'jmdict-examples-eng-.*\.json\.zip$', 'CC BY-SA 4.0',
     'JMdict example sentences (Tatoeba-derived), EDRDG'),
    ('kanjidic2', 'scriptin/jmdict-simplified', 'release_asset',
     r'kanjidic2-en-.*\.json\.zip$', 'CC BY-SA 4.0',
     'KANJIDIC2, Electronic Dictionary Research and Development Group'),
    ('jlpt_n5', 'stephenmk/yomitan-jlpt-vocab', 'repo_file',
     'original_data/n5.csv', 'CC BY-SA 4.0',
     'Yomitan JLPT Vocabulary, Stephen Kraus'),
    ('jlpt_n4', 'stephenmk/yomitan-jlpt-vocab', 'repo_file',
     'original_data/n4.csv', 'CC BY-SA 4.0',
     'Yomitan JLPT Vocabulary, Stephen Kraus'),
    ('jlpt_n3', 'stephenmk/yomitan-jlpt-vocab', 'repo_file',
     'original_data/n3.csv', 'CC BY-SA 4.0',
     'Yomitan JLPT Vocabulary, Stephen Kraus'),
    ('jlpt_n2', 'stephenmk/yomitan-jlpt-vocab', 'repo_file',
     'original_data/n2.csv', 'CC BY-SA 4.0',
     'Yomitan JLPT Vocabulary, Stephen Kraus'),
    ('jlpt_n1', 'stephenmk/yomitan-jlpt-vocab', 'repo_file',
     'original_data/n1.csv', 'CC BY-SA 4.0',
     'Yomitan JLPT Vocabulary, Stephen Kraus'),
    ('cefr_wordlist', 'bonkey/words-cefr-dataset', 'repo_file',
     'datasets/word_list_cefr.csv', 'MIT (code) / 数据来源见 README',
     'Words CEFR Dataset (CEFR-J / 公开词表整理)'),
    ('c1c2', 'michigan-musicer/cefr-text-vocab-scanner', 'repo_file',
     'octanove-vocabulary-profile-c1c2-1.0.csv', '仓库未声明 SPDX；数据来自 openlanguageprofiles/olp-en-cefrj',
     'Octanove Vocabulary Profile C1/C2 (OLP / CEFR-J)'),
    ('ecdict', 'skywind3000/ECDICT', 'release_asset',
     r'ecdict-sqlite-28\.zip$', 'MIT',
     'ECDICT, skywind3000'),
    ('ewn_json', 'globalwordnet/english-wordnet', 'release_asset',
     r'english-wordnet-2025-json\.zip$', 'Princeton WordNet License',
     'Open English WordNet 2025'),
]

CURL = ['curl.exe'] if os.name == 'nt' else ['curl']


def curl_json(path):
    out = subprocess.check_output(CURL + ['-s', '--max-time', '40',
                                          '-H', 'User-Agent: ' + UA,
                                          '-H', 'Accept: application/vnd.github+json',
                                          API + path], stderr=subprocess.STDOUT)
    return json.loads(out.decode('utf-8'))


def curl_download(url, dest, headers=None):
    tmp = dest + '.part'
    args = CURL + ['-L', '-s', '--fail', '--max-time', '900',
                   '-H', 'User-Agent: ' + UA] + (headers or []) + ['-o', tmp, url]
    subprocess.check_call(args)
    if not os.path.exists(tmp) or os.path.getsize(tmp) == 0:
        raise RuntimeError('下载为空: ' + url)
    os.replace(tmp, dest)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def ensure_cache():
    os.makedirs(CACHE, exist_ok=True)


def fetch(name, repo, kind, selector, license_text, attribution):
    target = os.path.join(CACHE, name)
    if kind == 'release_asset':
        target += '.bin'
    meta = {'repo': repo, 'license': license_text, 'attribution': attribution,
            'downloaded_at': datetime.now(timezone.utc).isoformat()}

    if os.path.exists(target) and os.path.getsize(target) > 0:
        return {'path': target, 'size': os.path.getsize(target), 'cached': True, 'meta': meta}

    if kind == 'release_asset':
        rel = curl_json('/repos/%s/releases/latest' % repo)
        meta['release'] = rel.get('tag_name')
        asset = next((a for a in rel.get('assets', []) if re.search(selector, a['name'])), None)
        if not asset:
            raise RuntimeError('%s 未找到资产 %s' % (repo, selector))
        meta['asset'] = asset['name']
        url = '%s/repos/%s/releases/assets/%s' % (API, repo, asset['id'])
        curl_download(url, target, ['-H', 'Accept: application/octet-stream'])
    elif kind == 'repo_file':
        meta['path_in_repo'] = selector
        meta['branch'] = 'main'
        info = curl_json('/repos/%s/contents/%s?ref=main' % (repo, selector))
        meta['commit_sha'] = info.get('sha')
        size = info.get('size', 0)
        headers = ['-H', 'Accept: application/vnd.github+json']
        if size and size < 900000 and info.get('content'):
            raw = base64.b64decode(info['content'])
            with open(target, 'wb') as f:
                f.write(raw)
        else:
            blob = curl_json('/repos/%s/git/blobs/%s' % (repo, info['sha']))
            with open(target, 'wb') as f:
                f.write(base64.b64decode(blob['content']))
    else:
        raise RuntimeError('未知类型 ' + kind)

    meta['size'] = os.path.getsize(target)
    meta['sha256'] = sha256(target)
    return {'path': target, 'size': meta['size'], 'meta': meta, 'cached': False}


def main():
    ensure_cache()
    registry = {}
    if os.path.exists(REGISTRY):
        try:
            registry = json.load(open(REGISTRY, encoding='utf-8'))
        except Exception:
            registry = {}
    failures = []
    for spec in SOURCES:
        name, repo, kind, selector, lic, attr = spec
        try:
            t0 = time.time()
            r = fetch(name, repo, kind, selector, lic, attr)
            meta = dict(registry.get(name, {}))
            meta.update(r.get('meta') or {})
            meta.update({'path': os.path.relpath(r['path'], ROOT), 'size': r['size']})
            if not meta.get('sha256'):
                meta['sha256'] = sha256(r['path'])
            registry[name] = meta
            print('[ok] %-16s %8.1f KB %5.1fs%s' % (
                name, r['size'] / 1024, time.time() - t0, ' (cached)' if r.get('cached') else ''))
        except Exception as e:
            failures.append((name, str(e)))
            print('[fail] %-16s %s' % (name, e))
    with open(REGISTRY, 'w', encoding='utf-8') as f:
        json.dump(registry, f, ensure_ascii=False, indent=2)
    print('\nregistry ->', REGISTRY)
    if failures:
        print('失败项:', failures)
        sys.exit(1)


if __name__ == '__main__':
    main()
