import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors, gotoRoute } from './helpers';

test('昵称持久化到本地档案，同步与登录如实显示未配置', async ({ page }) => {
  const errors = collectErrors(page);

  await boot(page, '/settings');
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible();

  // 账号边界：本地模式、登录未启用、同步未配置，不伪造成功。
  await expect(page.getByText('当前为本地模式，账号登录尚未启用')).toBeVisible();
  await expect(page.getByText('登录 / 注册')).toBeVisible();
  await expect(page.getByText('未启用', { exact: true })).toBeVisible();
  await expect(page.getByText('未配置同步端点；本地数据暂不离开本设备')).toBeVisible();
  await expect(page.getByText('当前没有可用的同步端点，应用不会伪造同步成功。')).toBeVisible();

  const name = page.getByLabel('昵称');
  await name.fill('端到端测试者');
  await name.blur();
  await expect(page.getByText('昵称已保存')).toBeVisible();

  await gotoRoute(page, '/profile');
  await expect(page.getByText('端到端测试者')).toBeVisible();

  // 重新加载文档，确认昵称来自本地持久化而不是页面内状态。
  await boot(page, '/settings');
  await expect(page.getByLabel('昵称')).toHaveValue('端到端测试者');

  await expectNoErrors(errors);
});
