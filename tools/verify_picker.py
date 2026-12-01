# -*- coding: utf-8 -*-
"""验证应用内选择器与导航开始键视觉（file:// 加载，避免 SW 干扰）"""
import os, sys, time
from playwright.sync_api import sync_playwright

URL = 'file:///F:/Documents/Trae-CN/temp_20261119_02/index.html'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'artifacts', 'reference', 'tapin')
os.makedirs(OUT, exist_ok=True)

def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2,
                                  locale='zh-CN', timezone_id='Asia/Shanghai')
        ctx.route('**/sw.js', lambda r: r.abort())
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL, wait_until='load')
        page.wait_for_selector('[data-start]')
        page.wait_for_timeout(700)

        # 1) 导航开始键
        page.screenshot(path=os.path.join(OUT, 'G01-nav-start.png'), clip={'x': 0, 'y': 832, 'width': 430, 'height': 100})
        # 实测计算样式
        nav = page.evaluate("""() => {
          const mid = document.querySelector('.nav__mid .nav__orb');
          const other = document.querySelector('.nav__item:not(.nav__mid)');
          const cs = getComputedStyle(mid);
          return { orbBg: cs.backgroundColor, orbColor: cs.color, orbW: cs.width, orbH: cs.height,
                   midLabel: getComputedStyle(document.querySelector('.nav__mid')).color,
                   otherLabel: getComputedStyle(other).color };
        }""")
        print('NAV', nav)
        page.screenshot(path=os.path.join(OUT, 'G01-home.png'))

        # 2) 我的 -> 选时间
        page.click('[data-nav="profile"]')
        page.wait_for_timeout(600)
        page.locator('#secNotif').scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.click('[data-hour="startHour"]')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, 'G02-time-picker.png'))
        # 选 06:00
        page.click('[data-pick="6"]')
        page.wait_for_timeout(500)
        val = page.inner_text('[data-hour="startHour"]')
        print('PICKED', val)
        page.screenshot(path=os.path.join(OUT, 'G03-time-changed.png'))

        # 3) 学习计划选择器
        page.evaluate("WF.App.go('plan')")
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, 'G04-plan.png'))
        page.click('#planDict')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT, 'G05-dict-picker.png'))
        page.evaluate("WF.App.closeSheet()")
        page.wait_for_timeout(400)

        # 4) 词表词性筛选
        page.evaluate("WF.App.go('dict')")
        page.wait_for_timeout(500)
        page.click('.dict-card[data-dict="jlpt-n5"]')
        page.wait_for_timeout(700)
        if page.locator('#posFilter').count():
            page.click('#posFilter')
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, 'G06-pos-picker.png'))
            page.evaluate("WF.App.closeSheet()")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, 'G07-words.png'))

        print('ERRORS', len(errors), errors[:6])
        browser.close()

main()
