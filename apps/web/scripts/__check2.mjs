import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const noSplash = async () => {
  await page.waitForFunction(() => !document.querySelector('.t-splash'), null, { timeout: 15000 });
  await page.waitForTimeout(200);
};

// ---- dictionary ----
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await noSplash();
await page.screenshot({ path: `${OUT}/d-home.png` });
await page.locator('[data-rail-id="dict"]').click();
await page.waitForTimeout(120); await shot('d-open-120');
await page.waitForTimeout(380); await shot('d-open-500');
await page.waitForTimeout(500); await shot('d-open-1000');
await page.locator('button[data-tab="dictionary"]').click();
await page.waitForTimeout(150); await shot('d-list-150');
await page.waitForTimeout(250); await shot('d-list-400');
await page.waitForTimeout(450); await shot('d-list-850');
const anim = await page.evaluate(() => {
  const card = document.querySelector('.dt-ws__pane.is-active .dt-dcard');
  return card ? getComputedStyle(card).animationName : null;
});
console.log('dict card animation', anim);
await page.locator('button[data-tab="translate"]').click();
await page.waitForTimeout(80); await shot('d-tab-80');
await page.waitForTimeout(220); await shot('d-tab-300');
await page.waitForTimeout(320); await shot('d-tab-620');
await page.locator('button[data-tab="dictionary"]').click();
await page.waitForTimeout(150); await shot('d-back-150');
await page.waitForTimeout(450); await shot('d-back-600');

// ---- drawers ----
await page.locator('[data-rail-id="settings"]').click();
await page.waitForTimeout(550); await shot('e-settings');
await page.locator('[data-rail-id="community"]').click();
await page.waitForTimeout(550); await shot('e-community');

// ---- study transition ----
await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await noSplash();
await page.locator('.dt-start').click();
await page.waitForFunction(() => !!document.querySelector('.ss-qcard'), null, { timeout: 15000 });
await page.waitForTimeout(900);
await shot('f-ask');
await page.locator('.ss-opt').first().click();
for (const [ms, tag] of [[260,'f-reveal-260'],[220,'f-reveal-480'],[220,'f-reveal-700'],[300,'f-reveal-1000'],[400,'f-reveal-1400']]) {
  await page.waitForTimeout(ms);
  const info = await page.evaluate(() => {
    const t = document.querySelector('.ss-qcard__tag');
    const q = document.querySelector('.ss-question');
    return {
      hasQ: !!q,
      phase: q?.getAttribute('data-phase') ?? null,
      transform: t ? getComputedStyle(t).transform : null,
      cardOpacity: q ? getComputedStyle(q).opacity : null
    };
  });
  console.log(tag, JSON.stringify(info));
  await shot(tag);
}
await page.waitForTimeout(600);
await shot('f-explain');

// ---- chat ----
await page.goto('http://localhost:4173/#/ai', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await shot('g-chat');
await page.locator('[aria-label="成员与设置"]').click();
await page.waitForTimeout(600);
await shot('g-members');
await page.locator('.chat-members__invite').click();
await page.waitForTimeout(500);
await shot('g-invite');
await page.locator('.chat-members__invite-close').click();
await page.waitForTimeout(300);
await page.locator('.chat-member').first().click({ button: 'right' });
await page.waitForTimeout(320);
await shot('g-self-menu');
await page.locator('.chat-member').nth(2).click({ button: 'right' });
await page.waitForTimeout(320);
await shot('g-other-menu');
// config
await page.locator('[aria-label="AI 配置"]').click();
await page.waitForTimeout(500);
await shot('g-config');
await page.locator('.chat-config__mode').nth(1).click();
await page.waitForTimeout(300);
const keyType = await page.locator('.chat-field__input').nth(1).getAttribute('type').catch(() => null);
console.log('apikey input type', keyType);
await shot('g-config-custom');
// close via done
await page.locator('.chat-config__confirm').click();
await page.waitForTimeout(500);
console.log('config panel after done', await page.locator('.chat-float--config, .chat-config').count());
await shot('g-after-config');
await browser.close();
