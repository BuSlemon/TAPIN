# -*- coding: utf-8 -*-
"""定位构建报告与运行时索引在专题计数上的个位数差异来源"""
import json
from playwright.sync_api import sync_playwright

URL = 'file:///F:/Documents/Trae-CN/temp_20261119_02/index.html'

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    page = b.new_context(viewport={'width': 430, 'height': 932}).new_page()
    page.route('**/sw.js', lambda r: r.abort())
    page.goto(URL, wait_until='load', timeout=120000)
    page.wait_for_function("window.WF && WF.Store && WF.Store.allWords().length > 20000", timeout=120000)
    out = page.evaluate("""() => {
      const S = WF.Store, ex = WF.CORPUS_EXTRAS || {}, idx = ex.jaTopicIndex || {};
      const miss = {}, merged = {};
      Object.keys(idx).forEach(id => {
        const w = S.word(id);
        idx[id].forEach(d => {
          if (!w) { (miss[d] = miss[d] || []).push(id + ':no-word'); return; }
          if (w.dicts.indexOf(d) < 0) (miss[d] = miss[d] || []).push(id + ':' + w.spelling + '(' + w.id + ')');
        });
      });
      // 专题新词元组里存在、但没能按 id 找到的词
      const corpusIds = (ex.jaTopicCorpus || []).map(t => t[0]);
      const lost = corpusIds.filter(id => !S.word(id));
      return { miss: miss, lostCount: lost.length, lostSample: lost.slice(0, 10) };
    }""")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    b.close()
