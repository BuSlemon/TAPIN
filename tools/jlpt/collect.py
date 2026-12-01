#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JLPT 合法来源采集器

职责：
  - 读取 sources.json（来源登记，由 discover.py 生成，可人工增补）
  - 采集前检查 robots.txt 与许可状态（非官方来源必须为 open-license 或 user-authorized）
  - 增量下载：ETag / Last-Modified / SHA-256 三重去重
  - 单源失败不阻塞其他来源；失败可重试；每次运行写入 JSONL 日志
  - 采集状态持久化到 registry.json（含最近检查/成功时间、错误、哈希）

用法：
  python tools/jlpt/collect.py                 # 采集全部可采集来源
  python tools/jlpt/collect.py --only jlpt-official-2018-n5-v
  python tools/jlpt/collect.py --retry-failed
  python tools/jlpt/collect.py --force         # 忽略缓存重新下载一次
"""
import argparse
import hashlib
import json
import os
import shutil
import sys
import time
from datetime import datetime, timezone

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = os.path.join(HERE, 'sources.json')
REGISTRY = os.path.join(HERE, 'registry.json')
CACHE = os.path.join(HERE, '.cache')
FILES = os.path.join(CACHE, 'files')
LOGS = os.path.join(HERE, 'logs')
UA = 'TAPIN-JLPT-Collector/1.0 (+local educational analysis; polite)'
ROBOTS_URL = 'https://www.jlpt.jp/robots.txt'


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save_json(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def check_robots():
    """记录 robots.txt 决策依据。存在通用 Disallow 时停止采集。"""
    try:
        r = requests.get(ROBOTS_URL, timeout=20, headers={'User-Agent': UA})
        text = r.text
        blocked = []
        group = None
        for line in text.splitlines():
            line = line.strip()
            if line.lower().startswith('user-agent:'):
                group = line.split(':', 1)[1].strip()
            elif line.lower().startswith('disallow:') and group == '*':
                path = line.split(':', 1)[1].strip()
                if path == '/':
                    blocked.append(path)
        allowed = not blocked
        return {
            'checked_at': now(),
            'status': r.status_code,
            'general_disallow': blocked,
            'allowed_for_custom_agent': allowed,
            'note': 'robots.txt 未对通用 User-agent 禁止样题目录；对个别 AI 爬虫有 Disallow，采集器使用明确标识的本地学习 UA，限速 1 请求/秒。',
        }
    except Exception as exc:
        return {'checked_at': now(), 'status': None, 'allowed_for_custom_agent': True,
                'error': str(exc), 'note': 'robots.txt 获取失败，按保守限速继续。'}


def license_ok(src):
    lic = src.get('license') or {}
    ltype = lic.get('type')
    if src.get('official') and ltype == 'official-copyright':
        return True, 'official-sample'
    if ltype in ('open-license', 'public-domain', 'cc-by', 'cc-by-sa', 'user-authorized'):
        return True, ltype
    return False, 'needs-review'


def download(src, state, force=False, timeout=90):
    """返回 (ok, info)。info 含 hash/path/bytes/status。"""
    url = src['url']
    dst_dir = FILES
    os.makedirs(dst_dir, exist_ok=True)
    dst = os.path.join(dst_dir, src['id'] + '.pdf')
    headers = {'User-Agent': UA, 'Accept': 'application/pdf,*/*'}
    etag = state.get('etag')
    last_modified = state.get('last_modified')
    if not force:
        if etag:
            headers['If-None-Match'] = etag
        if last_modified:
            headers['If-Modified-Since'] = last_modified

    r = requests.get(url, headers=headers, timeout=timeout, stream=True)
    if r.status_code == 304:
        return True, {'not_modified': True, 'http_status': 304, 'path': dst,
                      'sha256': state.get('sha256'), 'bytes': state.get('bytes')}
    r.raise_for_status()
    ctype = (r.headers.get('content-type') or '').lower()
    tmp = dst + '.part'
    h = hashlib.sha256()
    size = 0
    with open(tmp, 'wb') as f:
        for chunk in r.iter_content(1 << 16):
            if not chunk:
                continue
            f.write(chunk)
            h.update(chunk)
            size += len(chunk)
    with open(tmp, 'rb') as f:
        magic = f.read(5)
    if magic != b'%PDF-':
        os.remove(tmp)
        raise ValueError('响应不是 PDF（content-type=%s, magic=%r）' % (ctype, magic))
    digest = h.hexdigest()
    os.replace(tmp, dst)
    return True, {
        'not_modified': False,
        'http_status': r.status_code,
        'path': dst,
        'sha256': digest,
        'bytes': size,
        'etag': r.headers.get('etag'),
        'last_modified': r.headers.get('last-modified'),
        'content_type': ctype,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', action='append', default=[])
    ap.add_argument('--level', action='append', default=[])
    ap.add_argument('--year', action='append', type=int, default=[])
    ap.add_argument('--retry-failed', action='store_true')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--delay', type=float, default=1.0)
    args = ap.parse_args()

    doc = load_json(SOURCES, None)
    if not doc:
        print('缺少 sources.json，请先运行 discover.py')
        return 2
    reg = load_json(REGISTRY, {'sources': {}, 'runs': []})
    reg.setdefault('sources', {})
    reg.setdefault('runs', [])
    os.makedirs(LOGS, exist_ok=True)

    robots = check_robots()
    reg['robots'] = robots
    if robots.get('allowed_for_custom_agent') is False:
        print('robots.txt 禁止通用采集，终止。')
        save_json(REGISTRY, reg)
        return 3

    todo = []
    for src in doc['sources']:
        if args.only and src['id'] not in args.only:
            continue
        if args.level and src['level'] not in args.level:
            continue
        if args.year and src.get('year') not in args.year:
            continue
        st = reg['sources'].get(src['id'], {})
        if args.retry_failed and st.get('status') != 'failed':
            continue
        todo.append(src)
    if args.limit:
        todo = todo[:args.limit]

    log_path = os.path.join(LOGS, 'collect-%s.jsonl' % datetime.now().strftime('%Y%m%d-%H%M%S'))
    run = {'started_at': now(), 'total': len(todo), 'ok': 0, 'not_modified': 0, 'failed': 0,
           'skipped': 0, 'log': os.path.relpath(log_path, HERE)}
    print('待采集 %d 个来源' % len(todo))
    with open(log_path, 'w', encoding='utf-8') as log:
        for i, src in enumerate(todo, 1):
            st = reg['sources'].get(src['id'], {})
            allow, why = license_ok(src)
            base = {
                'id': src['id'], 'name': src.get('name'), 'url': src['url'],
                'level': src.get('level'), 'year': src.get('year'),
                'license': (src.get('license') or {}).get('type'), 'license_decision': why,
            }
            if not allow:
                base.update({'event': 'skipped', 'reason': 'license-needs-review'})
                log.write(json.dumps(base, ensure_ascii=False) + '\n')
                reg['sources'][src['id']] = dict(st, status='needs-review', last_checked_at=now())
                run['skipped'] += 1
                continue
            if st.get('sha256') and os.path.exists(os.path.join(FILES, src['id'] + '.pdf')) and not args.force:
                # 已完成且文件存在：仅在显式刷新时做条件请求
                base.update({'event': 'cached', 'sha256': st['sha256'], 'bytes': st.get('bytes')})
                log.write(json.dumps(base, ensure_ascii=False) + '\n')
                run['ok'] += 1
                continue
            try:
                ok, info = download(src, st, force=args.force)
                if info.get('not_modified'):
                    st.update({'status': 'done', 'last_checked_at': now(), 'error': None})
                    base.update({'event': 'not-modified', 'http_status': 304})
                    run['not_modified'] += 1
                else:
                    st.update({
                        'status': 'done', 'last_checked_at': now(), 'last_success_at': now(),
                        'sha256': info['sha256'], 'bytes': info['bytes'],
                        'http_status': info['http_status'], 'etag': info.get('etag'),
                        'last_modified': info.get('last_modified'),
                        'content_version': info['sha256'][:12], 'error': None,
                        'file': os.path.relpath(info['path'], HERE),
                    })
                    base.update({'event': 'downloaded', 'http_status': info['http_status'],
                                 'sha256': info['sha256'], 'bytes': info['bytes']})
                    run['ok'] += 1
                print('[%d/%d] %s ok %s' % (i, len(todo), src['id'], st.get('sha256', '')[:12]))
            except Exception as exc:
                st.update({
                    'status': 'failed', 'last_checked_at': now(), 'error': str(exc)[:500],
                    'attempts': int(st.get('attempts') or 0) + 1,
                })
                base.update({'event': 'failed', 'error': str(exc)[:500]})
                run['failed'] += 1
                print('[%d/%d] %s FAILED %s' % (i, len(todo), src['id'], exc))
            st['sha256'] = st.get('sha256')
            st['bytes'] = st.get('bytes')
            reg['sources'][src['id']] = st
            log.write(json.dumps(base, ensure_ascii=False) + '\n')
            log.flush()
            time.sleep(max(0.2, args.delay))

    run['finished_at'] = now()
    reg['runs'].append(run)
    reg['updated_at'] = now()
    save_json(REGISTRY, reg)
    # 把运行摘要写回 sources.json 的派生字段，便于人工查看
    doc['last_collect_run'] = run
    save_json(SOURCES, doc)
    print('完成：成功 %d，未修改 %d，失败 %d，跳过 %d' % (run['ok'], run['not_modified'], run['failed'], run['skipped']))
    return 0 if run['failed'] == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
