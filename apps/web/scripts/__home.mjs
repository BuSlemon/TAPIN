import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
for (const ms of [1500, 3000, 5000, 8000]) {
  await page.waitForTimeout(ms === 1500 ? 1500 : 0);
  if (ms !== 1500) await page.waitForTimeout(1000);
  const splash = await page.locator('.t-splash').count();
  const op = splash ? await page.locator('.t-splash').evaluate((el) => getComputedStyle(el).opacity) : 'gone';
  console.log(ms, 'splash', splash, op);
  await page.screenshot({ path: `${OUT}/home-${ms}.png` });
}
await browser.close();
