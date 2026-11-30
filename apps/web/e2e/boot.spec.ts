import { expect, test } from '@playwright/test';

/* TD-12：旧运行时装载失败必须进入可见错误页，不得白屏或无限 loading。 */
test('legacy 数据脚本加载失败时展示可见错误与重试', async ({ page }) => {
  await page.route('**/legacy/data/corpus-ja.js', (route) => route.abort('failed'));
  await page.goto('/#/home');

  const errorScreen = page.locator('.boot-screen--error');
  await expect(errorScreen).toBeVisible({ timeout: 90_000 });
  await expect(errorScreen.locator('.boot-screen__text')).toHaveText('启动失败');
  await expect(errorScreen.locator('.boot-screen__detail')).toContainText('脚本加载失败');
  await expect(errorScreen.locator('.boot-screen__detail')).toContainText('corpus-ja.js');
  await expect(errorScreen.getByRole('button', { name: '重新加载' })).toBeVisible();
});
