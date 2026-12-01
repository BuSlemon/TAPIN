import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const rect = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
}, sel);

// ---- study ----
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !document.querySelector('.t-splash'), null, { timeout: 15000 });
await page.waitForTimeout(300);
await page.locator('.dt-start').click();
await page.waitForFunction(() => !!document.querySelector('.ss-qcard'), null, { timeout: 15000 });
await page.waitForTimeout(800);
const combo = await rect('.ss-combo');
const acts = await rect('.ss-qcard__acts');
const overlap = combo && acts
  ? !(combo.x >= acts.right || combo.right <= acts.x || combo.y >= acts.bottom || combo.bottom <= acts.y)
  : null;
console.log('combo', JSON.stringify(combo), 'acts', JSON.stringify(acts), 'overlap', overlap);
await page.screenshot({ path: `${OUT}/h-ask.png` });

const readAvatars = () => page.$$eval('.ss-qcard__avatar', (els) =>
  els.map((e) => {
    const s = getComputedStyle(e);
    return { opacity: s.opacity, radius: s.borderRadius, transform: s.transform };
  })
);
console.log('avatars closed', JSON.stringify(await readAvatars()));
await page.locator('.ss-qcard__share').hover();
await page.waitForTimeout(520);
console.log('avatars hover', JSON.stringify(await readAvatars()));
await page.screenshot({ path: `${OUT}/h-share.png` });
await page.mouse.move(10, 10);
await page.waitForTimeout(400);
console.log('avatars leave', JSON.stringify(await readAvatars()));

// ---- chat config closes ----
await page.goto('http://localhost:4173/#/ai', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.locator('[aria-label="AI 配置"]').click();
await page.waitForTimeout(500);
console.log('config open count', await page.locator('.chat-float--config').count());
await page.locator('.chat-config__mode').first().click();
await page.waitForTimeout(200);
await page.locator('.chat-config__confirm').click();
await page.waitForTimeout(600);
console.log('config after confirm', await page.locator('.chat-float--config').count());
const confirmColor = await page.evaluate(() => {
  const btn = document.querySelector('.chat-config__confirm');
  return btn ? getComputedStyle(btn).color : null;
});
console.log('confirm color (before close, may be null)', confirmColor);
await page.screenshot({ path: `${OUT}/h-after-config.png` });
await browser.close();
