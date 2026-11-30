# -*- coding: utf-8 -*-
import re, requests
for url in [
    'https://www.jlpt.jp/e/samples/sampleindex.html',
    'https://www.jlpt.jp/e/samples/forlearners.html',
    'https://www.jlpt.jp/samples/sampleindex.html',
]:
    try:
        r = requests.get(url, timeout=30)
        links = sorted(set(re.findall(r'href="([^"]+\.pdf)"', r.text)))
        print(url, r.status_code, len(r.text), len(links))
        for l in links:
            print('  ', l)
    except Exception as e:
        print(url, 'ERR', e)
