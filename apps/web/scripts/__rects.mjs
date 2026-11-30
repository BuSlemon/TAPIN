import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !document.querySelector('.t-splash'), null, { timeout: 15000 });
await page.waitForTimeout(300);
await page.locator('.dt-start').click();
await page.waitForFunction(() => !!document.querySelector('.ss-qcard'), null, { timeout: 15000 });
await page.waitForTimeout(1200);
const rects = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: cs.display, opacity: cs.opacity };
  };
  return {
    page: pick('.ss-page'),
    qcard: pick('.ss-qcard'),
    headline: pick('.ss-qcard__headline'),
    title: pick('.ss-qcard__title'),
    type: pick('.ss-qcard__type'),
    acts: pick('.ss-qcard__acts'),
    share: pick('.ss-qcard__share'),
    combo: pick('.ss-combo'),
    qcardHtml: document.querySelector('.ss-qcard')?.className
  };
});
console.log(JSON.stringify(rects, null, 2));
await page.screenshot({ path: `${OUT}/crop-ask-full.png` });
await browser.close();
