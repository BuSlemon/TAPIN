# -*- coding: utf-8 -*-
import json
from playwright.sync_api import sync_playwright

URL = 'file:///F:/Documents/Trae-CN/temp_20261119_02/index.html'
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 430, 'height': 932})
    ctx.route('**/sw.js', lambda r: r.abort())
    page = ctx.new_page()
    page.on('console', lambda m: logs.append(m.type + ': ' + m.text))
    page.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    page.goto(URL, wait_until='load', timeout=120000)
    page.wait_for_timeout(8000)
    state = page.evaluate("""() => ({
      wf: !!window.WF,
      corpora: { ja: (WF.JA_CORPUS||[]).length, en: (WF.EN_CORPUS||[]).length,
                 extras: WF.CORPUS_EXTRAS ? Object.keys(WF.CORPUS_EXTRAS) : null,
                 jaT: WF.CORPUS_EXTRAS ? WF.CORPUS_EXTRAS.jaTopicCorpus.length : -1,
                 enE: WF.CORPUS_EXTRAS ? WF.CORPUS_EXTRAS.enExamCorpus.length : -1 },
      store: !!WF.Store,
      all: WF.Store ? WF.Store.allWords().length : -1,
      dicts: (WF.DICTS||[]).length
    })""")
    print(json.dumps(state, ensure_ascii=False, indent=1))
    print('\n'.join(logs[:40]))
    b.close()
