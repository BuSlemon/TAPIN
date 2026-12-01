import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:4173/#/ai', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.locator('[aria-label="成员与设置"]').click();
await page.waitForTimeout(600);
await page.locator('.chat-member').first().click({ button: 'right' });
await page.waitForTimeout(300);
const info = await page.evaluate(() => {
  const menu = document.querySelector('.chat-member-actions');
  if (!menu) return { menu: null };
  const r = menu.getBoundingClientRect();
  const chain = [];
  let el = menu.parentElement;
  while (el && chain.length < 8) {
    const cs = getComputedStyle(el);
    const rr = el.getBoundingClientRect();
    chain.push({ cls: el.className, overflow: cs.overflow, x: Math.round(rr.x), y: Math.round(rr.y), w: Math.round(rr.width), h: Math.round(rr.height) });
    el = el.parentElement;
  }
  return { menu: { x: r.x, y: r.y, w: r.width, h: r.height, cls: menu.className }, chain };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: `${OUT}/probe-self-menu.png` });
await browser.close();
