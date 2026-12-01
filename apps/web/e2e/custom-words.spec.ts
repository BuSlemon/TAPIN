import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors, gotoRoute } from './helpers';

test('自定义词写入本地库、随整包备份导出，重置后可恢复', async ({ page }) => {
  const errors = collectErrors(page);
  const word = `テスト${Date.now().toString().slice(-6)}`;

  await boot(page, '/custom');
  await page.locator('.custom-form input').first().fill(word);
  await page.getByRole('button', { name: '添加词条' }).click();
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(1);

  // 重新加载后词条仍存在，说明读的是持久层而不是旧运行时内存快照。
  await boot(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(1);

  // 整包备份必须包含自定义词：修复前只写 old localStorage，备份会缺词。
  await boot(page, '/settings');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出', exact: true }).click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  expect(backupPath, '未取得导出的备份文件').not.toBeNull();
  const backup = await readFile(backupPath as string, 'utf8');
  expect(backup).toContain(word);

  // 重置后自定义词必须真正消失，且刷新后不被旧运行时缓存复活。
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await page.locator('.t-overlay').getByRole('button', { name: '重置', exact: true }).click();
  await gotoRoute(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(0);
  await boot(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(0);

  // 覆盖导入刚才的备份后，自定义词应回到列表（Dexie 与旧运行时同时恢复）。
  await gotoRoute(page, '/settings');
  await page
    .getByLabel('选择备份文件')
    .setInputFiles({ name: 'tapin-backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.locator('.t-overlay').getByRole('button', { name: '覆盖导入' }).click();
  await gotoRoute(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(1);
  await boot(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(1);

  await expectNoErrors(errors);
});
