#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用 Playwright 采集 TAPIN 当前页面截图与交互录屏（验收证据）。

输出：
  artifacts/reference/tapin/*.png
  artifacts/reference/video/tapin-flow.webm
  artifacts/reference/tapin/console.json
"""
import json
import os
import shutil
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'artifacts', 'reference', 'tapin')
VIDEO = os.path.join(ROOT, 'artifacts', 'reference', 'video')
URL = 'file:///F:/Documents/Trae-CN/temp_20261119_02/index.html'
MODE = os.environ.get('CAPTURE_MODE', 'mixed')
PREFIX = 'F' if MODE == 'fc' else 'T'

os.makedirs(SHOTS, exist_ok=True)
os.makedirs(VIDEO, exist_ok=True)

errors = []
steps = []


def log(msg):
    print(msg)
    steps.append(msg)


def shot(page, name):
    path = os.path.join(SHOTS, PREFIX + name[1:] if name.startswith('T') else name)
    page.screenshot(path=path)
    log('shot %s' % os.path.basename(path))


def answer(page):
    """FC 模式按 Store 中的正确答案作答；混合模式取第一个选项。"""
    if MODE == 'fc':
        info = page.evaluate("""() => {
          try {
            var raw = localStorage.getItem('wordflow.db.v1');
            var db = raw ? JSON.parse(raw) : null;
            var lang = WF.Store.activeLang();
            var sid = db && db.currentSession ? db.currentSession[lang] : null;
            var s = sid ? WF.Store.session(sid) : null;
            if (!s) return null;
            var it = s.items.filter(function (i) { return !i.answered; })[0];
            if (!it) return null;
            var q = it.question || {};
            return { answerId: q.answerId || null, answer: q.answer == null ? '' : String(q.answer) };
          } catch (e) { return null; }
        }""")
        if info and info.get('answerId'):
            loc = page.locator('[data-opt="%s"]:visible' % info['answerId'])
            if loc.count():
                loc.first.click()
                return True
        if info and info.get('answer'):
            inp = page.locator('[data-input]:visible')
            if inp.count():
                inp.first.fill(info['answer'])
                page.click('[data-submit]')
                return True
    if page.locator('.sx-opt:visible').count():
        page.locator('.sx-opt:visible').first.click()
        return True
    if page.locator('[data-input]:visible').count():
        page.fill('[data-input]', 'test')
        page.click('[data-submit]')
        return True
    return False


def navigate(page, nav):
    page.click('[data-nav="%s"]' % nav)
    page.wait_for_timeout(750)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True,
                                args=['--autoplay-policy=no-user-gesture-required', '--mute-audio'])
    ctx = browser.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2,
                              record_video_dir=VIDEO, record_video_size={'width': 430, 'height': 932})
    page = ctx.new_page()
    page.on('console', lambda m: errors.append({'type': m.type, 'text': m.text}) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append({'type': 'pageerror', 'text': str(e)}))
    ctx.route('**/sw.js', lambda route: route.abort())

    page.goto(URL, wait_until='load')
    try:
        page.wait_for_selector('[data-start]', timeout=25000)
    except Exception:
        shot(page, 'T00-fail.png')
        print('BOOT ERRORS', errors[:5])
        raise
    page.wait_for_timeout(1200)

    # A. 首页 / 导航
    shot(page, 'T01-home.png')
    page.hover('[data-start]')
    page.wait_for_timeout(260)
    shot(page, 'T02-home-hover.png')
    box = page.locator('[data-start]').bounding_box()
    page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    page.mouse.down()
    page.wait_for_timeout(120)
    shot(page, 'T03-home-pressed.png')
    page.mouse.move(8, 8)
    page.mouse.up()
    page.wait_for_timeout(300)

    # B. 词书列表 / 词条详情
    navigate(page, 'dict')
    page.wait_for_timeout(400)
    shot(page, 'T04-dict.png')
    page.click('.dict-card[data-dict="jlpt-n5"]')
    page.wait_for_timeout(850)
    shot(page, 'T05-dict-words.png')
    page.locator('.word-row').first.click()
    page.wait_for_timeout(800)
    shot(page, 'T06-dict-detail.png')
    page.locator('[data-back]:visible').first.click()
    page.wait_for_timeout(500)
    page.locator('[data-back]:visible').first.click()
    page.wait_for_timeout(400)
    navigate(page, 'home')

    # C. 背单词 / 选项按压 / 释义
    if MODE == 'fc':
        page.evaluate("WF.Store.patchSettings({extraStageEnabled:false})")
    page.click('[data-start]')
    page.wait_for_timeout(950)
    shot(page, 'T07-study-question.png')
    opt = page.locator('.sx-opt:visible')
    if opt.count():
        ob = opt.first.bounding_box()
        page.mouse.move(ob['x'] + ob['width'] / 2, ob['y'] + ob['height'] / 2)
        page.mouse.down()
        page.wait_for_timeout(120)
        shot(page, 'T08-option-pressed.png')
        page.mouse.move(8, 8)
        page.mouse.up()
        page.wait_for_timeout(260)
    answer(page)
    page.wait_for_timeout(950)
    shot(page, 'T09-explain.png')
    if page.locator('[data-next]:visible').count():
        page.click('[data-next]')
        page.wait_for_timeout(650)

    # 连续答题直到结算
    combo_seen = 0
    for i in range(1, 32):
        if page.locator('.rx').count():
            break
        answer(page)
        page.wait_for_timeout(620)
        if MODE == 'fc' and page.locator('.rx').count() == 0:
            combo = page.evaluate("""() => {
              try {
                var db = JSON.parse(localStorage.getItem('wordflow.db.v1'));
                var sid = db.currentSession[WF.Store.activeLang()];
                return sid && WF.Store.session(sid) ? WF.Store.session(sid).combo : 0;
              } catch (e) { return 0; }
            }""")
            if combo in (1, 3, 5, 7):
                shot(page, 'T10-combo-%d.png' % combo)
        try:
            page.wait_for_selector('[data-next]:visible', timeout=4500)
            page.click('[data-next]:visible')
            page.wait_for_timeout(600)
        except Exception:
            page.wait_for_timeout(400)

    page.wait_for_selector('.rx', timeout=8000)
    page.wait_for_timeout(280)
    shot(page, 'T11-result-reveal.png')
    page.wait_for_timeout(1700)
    shot(page, 'T12-result.png')
    combo_seen = page.locator('.rx').inner_text()[:200]
    log('result text: ' + combo_seen.replace('\n', ' | '))

    # D. 我的 / AI 情景训练
    page.click('[data-home]')
    page.wait_for_timeout(900)
    navigate(page, 'profile')
    page.wait_for_timeout(300)
    shot(page, 'T13-profile.png')
    navigate(page, 'ai')
    page.wait_for_timeout(300)
    shot(page, 'T14-ai.png')

    ctx.close()
    video = page.video.path() if page.video else None
    browser.close()

    if video and os.path.exists(video):
        dst = os.path.join(VIDEO, 'tapin-fullcombo.webm' if MODE == 'fc' else 'tapin-flow.webm')
        if os.path.exists(dst):
            os.remove(dst)
        shutil.move(video, dst)
        log('video %s' % dst)

with open(os.path.join(SHOTS, 'console-%s.json' % MODE), 'w', encoding='utf-8') as f:
    json.dump({'errors': errors, 'steps': steps}, f, ensure_ascii=False, indent=2)

print('ERRORS', len(errors))
for e in errors[:10]:
    print(e)
