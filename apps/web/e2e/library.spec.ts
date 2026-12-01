import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors } from './helpers';

test('词书 → 词表 → 词条读取真实本地词库', async ({ page }) => {
  const errors = collectErrors(page);

  await boot(page, '/dictionary');
  await expect(page.getByRole('heading', { name: '词书' })).toBeVisible();
  await expect(page.getByText('JLPT N5 基础')).toBeVisible();

  await page.getByRole('link', { name: /JLPT N5 基础/ }).click();
  await expect(page).toHaveURL(/#\/dictionary\/jlpt-n5/);
  await expect(page.getByText('共 666 词').first()).toBeVisible();
  await expect(page.getByText('食べる').first()).toBeVisible();

  await page.locator('a.lib-word').first().click();
  await expect(page).toHaveURL(/#\/word\/ja-taberu/);
  await expect(page.getByText('食べる').first()).toBeVisible();
  await expect(page.getByText('たべる').first()).toBeVisible();
  await expect(page.getByText('吃，食用').first()).toBeVisible();
  await expect(page.getByText('朝ごはんを食べてから、学校へ行きます。')).toBeVisible();
  await expect(page.getByText('掌握度').first()).toBeVisible();
  await expect(page.getByText('词条 ID')).toBeVisible();

  await expectNoErrors(errors);
});
