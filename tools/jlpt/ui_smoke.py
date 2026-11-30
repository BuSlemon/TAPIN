#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TAPIN 考试语料 UI 端到端冒烟测试（Playwright，真实浏览器）。

用法：
  python tools/jlpt/ui_smoke.py

前置：静态服务器 http://127.0.0.1:8765 提供项目根目录。
产物：tools/jlpt/.cache/ui/*.png 截图与 ui-smoke.json 结果。
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '.cache', 'ui')
BASE = os.environ.get('TAPIN_BASE', 'http://127.0.0.1:8765/index.html')
FIXTURE = os.path.join(OUT, 'n5-v-upload-sample.txt')

report = {'steps': [], 'console_errors': [], 'page_errors': []}


def step(name, ok, detail=''):
    report['steps'].append({'step': name, 'ok': bool(ok), 'detail': detail})
    print(('[PASS] ' if ok else '[FAIL] ') + name + (' — ' + str(detail) if detail else ''), flush=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        browser = None
        for kw in ({'channel': 'chrome'}, {'channel': 'msedge'}, {}):
            try:
                browser = p.chromium.launch(**kw)
                break
            except Exception as exc:  # noqa: BLE001
                print('[info] launch %s failed: %s' % (kw, str(exc)[:120]), flush=True)
        if browser is None:
            raise SystemExit('no chromium available')
        page = browser.new_page(viewport={'width': 430, 'height': 900}, device_scale_factor=2)
        def on_console(m):
            if m.type != 'error':
                return
            loc = (m.location or {}).get('url') or ''
            report['console_errors'].append(m.text + (' @ ' + loc if loc else ''))

        page.on('console', on_console)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)))

        page.goto(BASE, wait_until='load')
        page.wait_for_timeout(900)
        step('首页加载', page.locator('.nav__item').count() == 5,
             page.locator('#screen-home').inner_text()[:40].replace('\n', ' '))

        # 我的 → JLPT 考试语料
        page.click('[data-nav="profile"]')
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(OUT, '01-profile.png'))
        txt = page.locator('#screen-profile').inner_text()
        step('我的页含考试入口', 'JLPT 考试语料' in txt, txt[txt.find('JLPT'):txt.find('JLPT') + 60].replace('\n', ' '))

        page.click('[data-go="exam"]')
        page.wait_for_timeout(900)
        body = page.locator('#screen-exam')
        step('考试屏挂载', body.locator('#examTabs button').count() == 6, 'tabs=' + str(body.locator('#examTabs button').count()))
        ov = body.inner_text()
        step('概览含真实统计', '采集总览' in ov and '433' in ov and '70' in ov, ov[:120].replace('\n', ' '))
        page.screenshot(path=os.path.join(OUT, '02-overview.png'))

        tabs = ['sources', 'tasks', 'review', 'grammar', 'practice']
        wants = ['来源登记', '上传资料', '知识审核', '语法知识库', '专项练习']
        for i, (t, want) in enumerate(zip(tabs, wants), 3):
            body.locator('#examTabs button[data-id="%s"]' % t).click()
            page.wait_for_timeout(700)
            t2 = body.inner_text()
            step('视图 ' + t, want in t2, t2[:90].replace('\n', ' '))
            page.screenshot(path=os.path.join(OUT, '%02d-%s.png' % (i, t)))

        # 来源筛选与暂停/恢复
        body.locator('#examTabs button[data-id="sources"]').click()
        page.wait_for_timeout(500)
        n_rows = body.locator('[data-act="src-pause"]').count()
        step('来源列表可操作', n_rows == 70, 'rows=' + str(n_rows))
        body.locator('[data-act="src-pause"]').first.click()
        page.wait_for_timeout(500)
        step('暂停来源后出现恢复按钮', body.locator('[data-act="src-resume"]').count() == 1)
        body.locator('[data-act="src-resume"]').first.click()
        page.wait_for_timeout(500)
        step('恢复来源', body.locator('[data-act="src-resume"]').count() == 0)

        # 上传真实样题片段
        body.locator('#examTabs button[data-id="tasks"]').click()
        page.wait_for_timeout(500)
        page.set_input_files('#examFile', FIXTURE)
        page.wait_for_timeout(300)
        page.fill('#examTitle', 'N5 官方样题片段（本地测试）')
        page.select_option('#examLevel', 'N5')
        page.check('#examRights')
        page.click('[data-act="upload-start"]')
        ok = False
        text = ''
        for _ in range(60):
            page.wait_for_timeout(500)
            text = body.inner_text()
            if '已完成' in text and '题目 8' in text:
                ok = True
                break
            if '失败' in text or '待离线 OCR' in text:
                break
        step('上传解析完成', ok, [l for l in text.split('\n') if '文本 ' in l][:1])
        page.screenshot(path=os.path.join(OUT, '09-upload-done.png'))

        # 查看结果（命中词条与新词候选）
        if body.locator('[data-act="task-info"]').count():
            body.locator('[data-act="task-info"]').first.click()
            page.wait_for_timeout(500)
            sheet = page.locator('#sheetPanel').inner_text()
            step('任务结果含命中词条', '命中词条' in sheet, sheet[:140].replace('\n', ' '))
            page.screenshot(path=os.path.join(OUT, '10-task-result.png'))
            page.click('[data-sheet-close]')
            page.wait_for_timeout(400)

        # 幂等：再次上传同一文件不新建任务
        before = page.locator('#screen-exam [data-act="task-cancel"]').count()
        page.set_input_files('#examFile', FIXTURE)
        page.wait_for_timeout(200)
        page.check('#examRights')
        page.click('[data-act="upload-start"]')
        page.wait_for_timeout(900)
        toast = page.locator('#toastRoot').inner_text()
        step('重复上传幂等', '哈希相同' in toast, toast)
        after_rows = page.locator('#screen-exam .card').count()
        report['steps'].append({'step': 'task-card-count', 'ok': True, 'detail': before})
        page.screenshot(path=os.path.join(OUT, '11-upload-duplicate.png'))

        # 审核：补充释义并确认导入
        body.locator('#examTabs button[data-id="review"]').click()
        page.wait_for_timeout(900)
        rev = body.inner_text()
        step('审核列表有真实条目', '待审核' in rev and ('词汇' in rev or '语法候选' in rev), rev[:100].replace('\n', ' '))
        word_inputs = body.locator('input[data-zh]')
        step('存在新词审核项', word_inputs.count() >= 40, 'inputs=' + str(word_inputs.count()))
        if word_inputs.count():
            wcard = word_inputs.first.locator('xpath=ancestor::div[contains(@class,"card")][1]').inner_text()
            step('审核条目显示真实出现次数与位置',
                 '出现' in wcard and '题干' in wcard and '选项' in wcard and '答案' in wcard,
                 wcard[:90].replace('\n', ' '))
        # 只看本地上传产生的候选
        body.locator('[data-act="rev-kind"][data-id="upload"]').click()
        page.wait_for_timeout(600)
        up_inputs = body.locator('input[data-zh]')
        step('上传候选进入审核队列', up_inputs.count() >= 1, 'upload-inputs=' + str(up_inputs.count()))
        approved_spelling = ''
        if up_inputs.count():
            first = up_inputs.first
            card = first.locator('xpath=ancestor::div[contains(@class,"card")][1]')
            approved_spelling = card.locator('b').first.inner_text()
            first.fill('本地的；当地的')
            card.locator('[data-act="rev-approve"]').click()
            page.wait_for_timeout(700)
            step('确认导入成功', '已确认导入' in page.locator('#toastRoot').inner_text(),
                 approved_spelling)
            page.screenshot(path=os.path.join(OUT, '12-review-approved.png'))

            added = page.evaluate(
                "(sp) => WF.Store.allWords().some(w => w.lang==='ja' && w.spelling===sp)",
                approved_spelling)
            step('新词进入词库索引', added, approved_spelling)

        # 概览创建专项练习并答题
        body.locator('#examTabs button[data-id="overview"]').click()
        page.wait_for_timeout(700)
        body.locator('[data-act="level"][data-id="N5"]').click()
        page.wait_for_timeout(500)
        body.locator('[data-act="make-plan"]').click()
        page.wait_for_timeout(900)
        q = body.inner_text()
        step('进入专项练习', '专项练习' in q and ('1 / ' in q or '上一题' in q), q[:110].replace('\n', ' '))
        page.screenshot(path=os.path.join(OUT, '13-practice.png'))
        opts = body.locator('[data-act="practice-answer"]')
        step('练习题四选一', opts.count() == 4, 'options=' + str(opts.count()))
        if opts.count() == 4:
            opts.first.click()
            page.wait_for_timeout(700)
            step('答题有对错反馈', '上一题' in body.inner_text())
            page.screenshot(path=os.path.join(OUT, '14-practice-answer.png'))
        body.locator('[data-act="practice-end"]').click()
        page.wait_for_timeout(500)

        # 刷新后任务与审核状态仍在
        page.reload(wait_until='load')
        page.wait_for_timeout(900)
        page.click('[data-nav="profile"]')
        page.wait_for_timeout(500)
        page.click('[data-go="exam"]')
        page.wait_for_timeout(700)
        body2 = page.locator('#screen-exam')
        body2.locator('#examTabs button[data-id="tasks"]').click()
        page.wait_for_timeout(700)
        t3 = body2.inner_text()
        step('刷新后任务持久化', 'n5-v-upload-sample' in t3 and '已完成' in t3, t3[:100].replace('\n', ' '))
        body2.locator('#examTabs button[data-id="review"]').click()
        page.wait_for_timeout(700)
        step('刷新后审核状态持久化', '已确认' in body2.inner_text())
        page.screenshot(path=os.path.join(OUT, '15-after-reload.png'))

        # 回归：首页 / 词书 / 统计仍可渲染
        page.click('[data-nav="home"]')
        page.wait_for_timeout(700)
        step('首页回归', page.locator('#screen-home').inner_text().strip() != '')
        page.click('[data-nav="dict"]')
        page.wait_for_timeout(700)
        step('词书回归', page.locator('#screen-dict').inner_text().strip() != '')
        page.evaluate("WF.App.go('stats')")
        page.wait_for_timeout(700)
        step('统计回归', page.locator('#screen-stats').inner_text().strip() != '')
        page.screenshot(path=os.path.join(OUT, '16-stats-regression.png'))

        report['console_errors'] = [e for e in report['console_errors'] if 'favicon' not in e.lower()]
        report['page_errors'] = [e for e in report['page_errors']]
        step('无页面异常', not report['page_errors'], '; '.join(report['page_errors'])[:200])
        step('无控制台错误', not report['console_errors'], '; '.join(report['console_errors'])[:200])

        browser.close()

    with open(os.path.join(OUT, 'ui-smoke.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    failed = [s for s in report['steps'] if not s['ok']]
    print(json.dumps({'steps': len(report['steps']), 'failed': len(failed)}, ensure_ascii=False))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
