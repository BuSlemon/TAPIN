import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors } from './helpers';

test('通知中心手动生成真实题目，仅展示只读状态而不模拟通知栏', async ({ page }) => {
  const errors = collectErrors(page);

  await boot(page, '/notifications');
  await expect(page.getByRole('heading', { name: '通知中心' })).toBeVisible();

  // 能力边界必须如实展示（浏览器限制不伪装成已实现）。
  await expect(page.getByText('后台定时', { exact: true })).toBeVisible();
  await expect(page.getByText('不支持（浏览器限制）')).toBeVisible();
  await expect(page.getByText('系统通知', { exact: true })).toBeVisible();
  await expect(page.getByText('通知权限', { exact: true })).toBeVisible();

  // 手动生成绕过推送时段；这是应用打开时的真实前台能力。
  await page.getByRole('button', { name: '立即来一条' }).last().click();
  await expect(
    page.getByText('题目已在系统通知中展示。请直接点击通知栏中的 A/B/C/D 作答，本页不再模拟通知栏。')
  ).toBeVisible();

  // Web 不再渲染模拟手机通知栏，也不提供站内选项作答。
  await expect(page.locator('.notif-card')).toHaveCount(0);
  await expect(page.locator('.notif-opt')).toHaveCount(0);

  // 推送本身仍写入真实统计与历史。
  const stats = page.locator('.notif-stats');
  await expect(stats).toContainText(/推送\s*1/);
  await expect(page.locator('.notif-history')).toContainText('未作答');

  await expectNoErrors(errors);
});
