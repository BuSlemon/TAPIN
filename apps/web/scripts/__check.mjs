import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const shot = async (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const log = (...a) => console.log(...a);

await page.goto('http://localhost:4173/#/home', { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
await shot('10-home');
await page.locator('.dt-start').click();
await page.waitForTimeout(1100);
await shot('20-study-ask');
log('qcard', await page.locator('.ss-qcard').boundingBox().catch(() => null));
await page.locator('.ss-opt').first().click();
await page.waitForTimeout(750);
await shot('21-study-feedback');
await page.waitForTimeout(1500);
await shot('22-study-explain');
log('SEGMENTS', JSON.stringify(await page.locator('.ss-segments').innerText().catch(() => '')));

// CHAT
await page.goto('http://localhost:4173/#/ai', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await shot('30-chat');
await page.locator('[aria-label="AI 配置"]').click();
await page.waitForTimeout(500);
await shot('31-chat-config');
log('password inputs', await page.locator('.chat-float--config input[type="password"]').count());
log('config panel', await page.locator('.chat-float--config').boundingBox().catch(() => null));
const done = page.locator('.chat-float--config button:has-text("完成配置")');
if (await done.count()) {
  await done.first().click();
  await page.waitForTimeout(700);
}
log('config panel after done', await page.locator('.chat-float--config').count());

await page.locator('[aria-label="邀请"]').click();
await page.waitForTimeout(600);
log('invite panel', await page.locator('.chat-float--invite').boundingBox().catch(() => null));
await shot('32-chat-invite');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

await page.locator('[aria-label="成员与设置"]').click();
await page.waitForTimeout(600);
log('members panel', await page.locator('.chat-float--members').boundingBox().catch(() => null));
await shot('33-chat-members');
const members = page.locator('.chat-member');
log('member count', await members.count());
if (await members.count() > 1) {
  await members.nth(1).click({ button: 'right' });
  await page.waitForTimeout(350);
  await shot('34-member-menu');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}
await members.first().click({ button: 'right' });
await page.waitForTimeout(350);
await shot('35-self-menu');
await browser.close();
