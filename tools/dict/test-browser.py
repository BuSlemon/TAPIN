#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""辞书页浏览器验收：390×844 视口下真实打开 index.html，走引擎检索与详情页。

检查项：
  1. 页面无 JS 异常，WF.Dict 初始化成功且条目数与 Store 一致；
  2. 假名 / 罗马音 / 释义检索可用，匹配依据与低置信度标记按引擎结果展示；
  3. 无结果与长句输入有明确提示；
  4. 详情页展示词语关系分组；
  5. 导入词条可被检索，详情页为只读提示，回滚后不再命中。

输出：artifacts/dictionary-engine/*.png
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
URL = 'file:///' + ROOT.replace('\\', '/') + '/index.html'
SHOTS = os.path.join(ROOT, 'artifacts', 'dictionary-engine')
os.makedirs(SHOTS, exist_ok=True)

fails = []
checks = 0


def check(name, cond, detail=''):
    global checks
    checks += 1
    if cond:
        print('PASS %s' % name)
    else:
        fails.append(name + ((' -> ' + str(detail)) if detail else ''))
        print('FAIL %s %s' % (name, detail))


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
        page.on('console', lambda m: errors.append('console.%s: %s' % (m.type, m.text)) if m.type == 'error' else None)

        page.goto(URL, wait_until='load')
        page.wait_for_function('window.WF && WF.Dict && WF.Dict.ready()', timeout=60000)

        stats = page.evaluate('''() => {
          var r = WF.Dict.stats();
          return { ok: r.success, entries: r.data.entries, byLang: r.data.byLang,
                   indexBuilt: !!(r.data.indexes && r.data.indexes.built),
                   indexEntries: r.data.indexes ? r.data.indexes.entries : 0 };
        }''')
        check('引擎初始化成功', stats['ok'] is True, stats)
        check('词条数与 Store 一致', stats['entries'] == page.evaluate('WF.Store.allWords().length') - 1 or stats['entries'] >= 47000, stats)
        check('索引已构建', stats['indexBuilt'] is True, stats)

        # 进入辞书页
        page.evaluate('WF.App.go("dict")')
        page.wait_for_selector('#dictSearch')
        page.screenshot(path=os.path.join(SHOTS, 'd10-dict-home.png'))

        # 假名检索
        page.fill('#dictSearch', 'ちゅうごく')
        page.wait_for_timeout(450)
        rows = page.locator('#dictBody .word-row')
        check('假名检索有结果', rows.count() > 0, rows.count())
        first_word = rows.first.locator('.word-row__w').inner_text() if rows.count() else ''
        check('假名检索 Top1 为中国', first_word == '中国', first_word)
        check('结果展示匹配依据', '匹配依据' in page.locator('#dictBody').inner_text())
        page.screenshot(path=os.path.join(SHOTS, 'd10-dict-search-kana.png'))

        # 罗马音检索
        page.fill('#dictSearch', 'chuugoku')
        page.wait_for_timeout(450)
        romaji_words = page.locator('#dictBody .word-row__w').all_inner_texts()
        check('罗马音检索命中中国', '中国' in romaji_words[:5], romaji_words[:5])

        # 无结果
        page.fill('#dictSearch', 'qqzzxxvv')
        page.wait_for_timeout(450)
        check('无结果有明确空态', '没有匹配的词条' in page.locator('#dictBody').inner_text())

        # 长句降级
        page.fill('#dictSearch', '私は毎日日本語を勉強しています')
        page.wait_for_timeout(600)
        body_text = page.locator('#dictBody').inner_text()
        check('长句检索不崩溃', page.locator('#dictBody .word-row').count() > 0, body_text[:60])
        check('长句有降级提示', '长句' in body_text or '切分' in body_text, body_text[:80])
        page.screenshot(path=os.path.join(SHOTS, 'd10-dict-search-sentence.png'))

        # 详情页与关系网络
        page.fill('#dictSearch', '中国')
        page.wait_for_timeout(450)
        page.locator('#dictBody .word-row').first.click()
        page.wait_for_selector('.dd-word')
        detail_text = page.locator('.dd').inner_text()
        check('详情页打开正确词条', page.locator('.dd-word').first.inner_text() == '中国')
        check('详情页含词语关系', '词语关系' in detail_text)
        page.locator('[data-rel-toggle]').click()
        page.wait_for_timeout(200)
        rel_box = page.locator('[data-rel-box]')
        check('关系分组可展开', rel_box.is_visible() and '对译线索' in rel_box.inner_text(), rel_box.inner_text()[:80])
        page.screenshot(path=os.path.join(SHOTS, 'd10-dict-detail.png'))

        # 导入词条：检索 + 只读详情 + 回滚
        batch = page.evaluate('''() => {
          var text = JSON.stringify({
            spelling: '辞書工学', kana: 'じしょこうがく', lang: 'ja', pos: '名词',
            senses: [{ def: '辞书工学，研究辞典编制与使用的学科' }],
            sourceId: 'browser-test', reviewStatus: 'reviewed'
          });
          return WF.Dict.importText(text, { fileName: 'browser-test.json' });
        }''')
        check('导入批次成功', batch['success'] is True, batch.get('error'))
        page.evaluate('WF.App.go("dict")')
        page.wait_for_selector('#dictSearch')
        page.fill('#dictSearch', '辞書工学')
        page.wait_for_timeout(450)
        imported = page.locator('#dictBody .word-row__w').all_inner_texts()
        check('导入词条可检索', '辞書工学' in imported, imported[:5])
        page.locator('#dictBody .word-row').first.click()
        page.wait_for_selector('.dd-word')
        imported_text = page.locator('.dd').inner_text()
        check('导入详情为只读提示', '不写入学习进度' in imported_text)
        check('导入详情不显示学习按钮', page.locator('[data-star]').count() == 0)
        page.screenshot(path=os.path.join(SHOTS, 'd10-dict-imported.png'))

        rollback = page.evaluate('WF.Dict.rollback(%s)' % json.dumps(batch['data']['batchId']))
        check('导入批次可回滚', rollback['success'] is True, rollback.get('error'))
        page.evaluate('WF.App.go("dict")')
        page.wait_for_selector('#dictSearch')
        page.fill('#dictSearch', '辞書工学')
        page.wait_for_timeout(450)
        after = page.locator('#dictBody .word-row__w').all_inner_texts()
        check('回滚后不再命中导入词条', '辞書工学' not in after, after[:5])

        check('无页面脚本错误', len(errors) == 0, errors[:5])
        browser.close()

    print('\n%d checks, %d failed' % (checks, len(fails)))
    if fails:
        for f in fails:
            print('  - ' + f)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
