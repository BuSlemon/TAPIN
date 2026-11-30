import { chromium } from 'playwright';
const OUT = 'C:/Users/Administrator/AppData/Local/Temp/tapin-check';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const box = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
}, sel);

await page.goto('http://localhost:4173/#/ai', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);

await page.locator('[aria-label="成员与设置"]').click();
await page.waitForTimeout(700);
await page.locator('.chat-members__invite').click();
await page.waitForTimeout(700);
await shot('j-invite');
await page.locator('.chat-members__invite-close').click();
await page.waitForTimeout(400);

await page.locator('.chat-members__avatars .chat-member').first().click({ button: 'right' });
await page.waitForTimeout(350);
await page.locator('.chat-members__avatars .chat-member').nth(1).click({ button: 'right' });
await page.waitForTimeout(80);
await shot('j-menu-80');
console.log('menu 80ms', JSON.stringify(await box('.chat-member-actions')));
await page.waitForTimeout(100);
await shot('j-menu-180');
console.log('menu 180ms', JSON.stringify(await box('.chat-member-actions')));
await page.waitForTimeout(250);
console.log('menu final', JSON.stringify(await box('.chat-member-actions')));
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// close members panel, send message, right-click message avatar
await page.locator('[aria-label="成员与设置"]').click();
await page.waitForTimeout(500);
console.log('members visible', await page.locator('.chat-float--members').count());
await page.locator('.chat-composer__input').fill('测试消息');
await page.locator('.chat-composer__input').press('Enter');
await page.waitForTimeout(1200);
const avatars = page.locator('.chat-msg .chat-avatar--user');
console.log('msg avatars', await avatars.count());
if (await avatars.count()) {
  await avatars.last().click({ button: 'right' });
  await page.waitForTimeout(350);
  console.log('msg actions', await page.locator('.chat-actions').count());
  await shot('j-msg-avatar-menu');
}
await browser.close();
