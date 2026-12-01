import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !document.querySelector('.t-splash'), null, { timeout: 15000 });
await page.waitForTimeout(200);
await page.locator('.dt-start').click();
await page.waitForFunction(() => !!document.querySelector('.ss-qcard'), null, { timeout: 15000 });
await page.waitForTimeout(900);
const dump = () => page.evaluate(() => {
  const c = document.querySelector('.ss-combo');
  const cr = c?.getBoundingClientRect();
  const cs = c ? getComputedStyle(c) : null;
  const acts = document.querySelector('.ss-qcard__acts')?.getBoundingClientRect();
  return {
    combo: c ? { x: Math.round(cr.x), y: Math.round(cr.y), w: Math.round(cr.width), h: Math.round(cr.height), docked: c.getAttribute('data-docked'), left: cs.left, top: cs.top } : null,
    acts: acts ? { x: Math.round(acts.x), y: Math.round(acts.y), w: Math.round(acts.width) } : null
  };
});
console.log('ask', JSON.stringify(await dump()));
await page.locator('.ss-opt').first().click();
await page.waitForTimeout(2200);
console.log('explain', JSON.stringify(await dump()));
await browser.close();
