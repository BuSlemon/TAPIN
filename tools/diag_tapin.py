from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    pg = b.new_context(viewport={'width': 430, 'height': 932}).new_page()
    pg.goto('file:///F:/Documents/Trae-CN/temp_20261119_02/index.html', wait_until='load')
    pg.wait_for_selector('[data-start]', timeout=20000)
    pg.wait_for_timeout(1200)
    q = "() => { var e=document.querySelector('[data-start]'); var s=getComputedStyle(e); return [s.transform, s.filter]; }"
    print('before', pg.evaluate(q))
    pg.hover('[data-start]')
    pg.wait_for_timeout(260)
    print('hover ', pg.evaluate(q))
    print('headsUp display (home)', pg.evaluate("getComputedStyle(document.getElementById('headsUp')).display"))
    pg.click('[data-start]')
    pg.wait_for_timeout(900)
    print('headsUp display (study)', pg.evaluate("getComputedStyle(document.getElementById('headsUp')).display"))
    print('combo text', pg.evaluate("(document.querySelector('.sx-combo')||{}).innerText"))
    b.close()
