from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = ctx.new_page()
    pg.goto('https://osu.ppy.sh/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_timeout(6000)
    pg.screenshot(path='artifacts/reference/osu/A05-osu-website.png')
    print('title', pg.title())
    b.close()
