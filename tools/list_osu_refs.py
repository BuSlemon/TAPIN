#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 ppy/osu-wiki 仓库列出/下载真实游戏截图（GitHub contents API）。"""
import base64
import json
import os
import subprocess
import sys

API = 'https://api.github.com/repos/ppy/osu-wiki/contents/'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'artifacts', 'reference', 'osu')


def api(path):
    out = subprocess.check_output(['curl.exe', '-s', '--max-time', '45',
                                   '-H', 'User-Agent: TAPIN-Reference/1.0',
                                   '-H', 'Accept: application/vnd.github+json',
                                   API + path], stderr=subprocess.STDOUT)
    return json.loads(out.decode('utf-8'))


def walk(path, depth=0):
    items = api(path)
    if isinstance(items, dict):
        print('ERR', path, items.get('message'))
        return
    for it in items:
        if it['type'] == 'dir':
            if depth < 1:
                walk(it['path'], depth + 1)
        elif it['name'].lower().endswith(('.png', '.jpg', '.jpeg', '.gif')):
            print('%8d  %s' % (it['size'], it['path']))


if __name__ == '__main__':
    for p in sys.argv[1:] or ['wiki/Gameplay', 'wiki/Score', 'wiki/Client/Interface', 'wiki/Beatmap']:
        print('==', p)
        try:
            walk(p)
        except Exception as e:
            print('FAIL', p, e)
