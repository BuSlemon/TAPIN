# -*- coding: utf-8 -*-
"""大资料 / 多任务并发冒烟测试。

验证：
  1. 200KB+ 文本解析与抽取期间界面保持响应（50ms 计时器不出现 >1.2s 空档）
  2. 抽取进度是真实扫描比例，出现多个递增进度值
  3. 两个上传任务同时进入处理（并发上限 2），结果互不覆盖
  4. 处理中切换页面再回来，任务继续并完成
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8765/index.html'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache', 'ui')
os.makedirs(OUT, exist_ok=True)

report = {'steps': [], 'failed': 0, 'progress_samples': [], 'tick_gaps': []}


def step(name, ok, detail=''):
    report['steps'].append({'step': name, 'ok': bool(ok), 'detail': str(detail)[:220]})
    if not ok:
        report['failed'] += 1
    print(('[PASS] ' if ok else '[FAIL] ') + name + (' — ' + str(detail)[:220] if detail else ''))


def make_text(n, tag):
    lines = ['JLPT %s 大规模本地验证文本（非官方原文）' % tag]
    for i in range(n):
        lines.append('問題%d' % (i + 1))
        lines.append('1. きょうは %s の テスト を します。' % ('あめ' if i % 2 else 'はれ'))
        lines.append('1. あめ')
        lines.append('2. ゆき')
        lines.append('3. はれ')
        lines.append('4. くもり')
    lines.append('答え')
    lines.append(' '.join(str((i % 4) + 1) for i in range(n)))
    return '\n'.join(lines)


def main():
    text_a = make_text(3000, 'A')
    text_b = make_text(400, 'B')
    print('file A chars=%d, file B chars=%d' % (len(text_a), len(text_b)))

    page_errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = None
        for kwargs in ({'channel': 'chrome'}, {'channel': 'msedge'}, {}):
            try:
                browser = p.chromium.launch(**kwargs)
                break
            except Exception:
                continue
        page = browser.new_page(viewport={'width': 430, 'height': 900})
        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='load')
        page.wait_for_timeout(800)
        page.click('[data-nav="profile"]')
        page.wait_for_timeout(600)
        page.click('[data-go="exam"]')
        page.wait_for_timeout(700)
        body = page.locator('#screen-exam')
        body.locator('#examTabs button[data-id="tasks"]').click()
        page.wait_for_timeout(500)

        page.evaluate("window.__ticks = 0; window.__timer = setInterval(function(){ window.__ticks++; }, 50)")

        page.set_input_files('#examFile', {'name': 'stress-a.txt', 'mimeType': 'text/plain',
                                           'buffer': text_a.encode('utf-8')})
        page.wait_for_timeout(200)
        page.fill('#examTitle', '压力测试 A（3000 题）')
        page.check('#examRights')
        page.click('[data-act="upload-start"]')

        # 第二个任务从同一公开 API 入队（真实 File 对象），验证并发处理与状态隔离
        b_meta = page.evaluate("""(payload) => {
            var f = new File([payload.text], payload.name, {type:'text/plain'});
            return WF.ExamStore.enqueueFile(f, {title:'压力测试 B（400 题）', level:'N5',
                                                license:'user-provided'});
        }""", {'text': text_b, 'name': 'stress-b.txt'})
        step('第二个任务入队', bool(b_meta) and not b_meta.get('duplicate'), b_meta.get('task', {}).get('id'))
        enqueued_at = page.evaluate('() => Date.now()')

        active = {'reading', 'parsing', 'extracting'}
        parallel_seen = False
        last_ticks = page.evaluate('() => window.__ticks')
        progress_values = set()
        samples = []
        switched = False
        for i in range(140):
            page.wait_for_timeout(120)
            snap = page.evaluate("""() => WF.ExamStore.tasks().map(function(t){
                return {file:t.fileName, status:t.status, progress:t.progress,
                        questions:t.result?t.result.questions:null,
                        answered:t.result?t.result.answered:null,
                        chars:t.result?t.result.chars:null};
            })""")
            ticks = page.evaluate('() => window.__ticks')
            gap = ticks - last_ticks
            last_ticks = ticks
            report['tick_gaps'].append(gap)
            running = [s for s in snap if s['status'] in active]
            if len(running) >= 2:
                parallel_seen = True
            for s in snap:
                if s['file'] == 'stress-a.txt' and s['status'] == 'extracting':
                    progress_values.add(s['progress'])
            samples.append([{k: s[k] for k in ('file', 'status', 'progress')} for s in snap])
            if i == 4 and not switched:
                switched = True
                body.locator('#examTabs button[data-id="overview"]').click()
                page.wait_for_timeout(220)
                body.locator('#examTabs button[data-id="tasks"]').click()
                page.wait_for_timeout(120)
            done = all(s['status'] in ('completed', 'failed', 'canceled') for s in snap) and len(snap) >= 2
            if done:
                break
        report['progress_samples'] = samples[-1:]
        report['max_tick_gap'] = max(report['tick_gaps'])
        report['parallel_seen'] = parallel_seen
        report['progress_values'] = sorted(progress_values)

        tasks = page.evaluate("""() => WF.ExamStore.tasks().map(function(t){
            return {file:t.fileName, status:t.status, progress:t.progress,
                    questions:t.result?t.result.questions:null,
                    answered:t.result?t.result.answered:null,
                    chars:t.result?t.result.chars:null,
                    matched:t.result?t.result.matched:null,
                    createdAt:t.createdAt, startedAt:t.startedAt, finishedAt:t.finishedAt};
        })""")
        by_file = {t['file']: t for t in tasks}
        a = by_file.get('stress-a.txt') or {}
        b = by_file.get('stress-b.txt') or {}

        step('大文件完成解析', a.get('status') == 'completed' and (a.get('questions') or 0) >= 2900,
             'A=%s' % json.dumps(a, ensure_ascii=False))
        step('大文件答案关联', (a.get('answered') or 0) >= 2900, 'answered=%s' % a.get('answered'))
        step('第二个任务独立完成', b.get('status') == 'completed' and (b.get('questions') or 0) == 400,
             'B=%s' % json.dumps(b, ensure_ascii=False))
        step('两个任务并发处理', parallel_seen, 'parallel_seen=%s' % parallel_seen)
        step('抽取进度为真实递增', len(progress_values) >= 4,
             'distinct=%s %s' % (len(progress_values), sorted(progress_values)[:8]))
        step('大资料不阻塞界面', report['max_tick_gap'] <= 24,
             'max_gap=%d ticks (~%dms)' % (report['max_tick_gap'], report['max_tick_gap'] * 50))
        step('切换页面后任务继续完成', a.get('status') == 'completed' and switched)
        step('无页面异常', not page_errors, page_errors[:2])
        step('无控制台错误', not console_errors, console_errors[:2])
        page.screenshot(path=os.path.join(OUT, '90-stress-done.png'), full_page=True)
        browser.close()

    with open(os.path.join(OUT, 'ui-stress.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps({'steps': len(report['steps']), 'failed': report['failed']}, ensure_ascii=False))
    return 0 if report['failed'] == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
