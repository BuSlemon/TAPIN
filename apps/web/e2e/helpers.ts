import { expect, type Page } from '@playwright/test';

/**
 * U-11 E2E 公共步骤。
 * 只做真实界面操作与可见结果断言，不向 IndexedDB 注入业务数据。
 */

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

export async function expectNoErrors(errors: string[]): Promise<void> {
  expect(errors, `页面出现运行时错误：\n${errors.join('\n')}`).toEqual([]);
}

/** 打开应用并等待首次词库装载完成（应用外壳出现即代表启动成功）。 */
export async function boot(page: Page, route = '/home'): Promise<void> {
  await page.goto(`/#${route}`);
  await expect(page.locator('.t-app')).toBeVisible({ timeout: 60_000 });
}

/** hash 路由切换：不重新加载文档，复用已装载的词库。 */
export async function gotoRoute(page: Page, route: string): Promise<void> {
  await page.evaluate((next) => {
    window.location.hash = `#${next}`;
  }, route);
}

/** 在 /study 启动一组真实新词学习。 */
export async function startNewWordSession(page: Page): Promise<void> {
  await boot(page, '/study');
  await page.getByRole('button', { name: '开始新词学习' }).click();
  await expect(page.getByText(/第 1 \/ \d+ 题/)).toBeVisible();
}

/** 作答当前题目（选择题点第一个选项；输入题填一个错误答案），只依赖界面真实状态。 */
export async function answerCurrentQuestion(page: Page): Promise<void> {
  const option = page.locator('button.option').first();
  if ((await option.count()) > 0) {
    await option.click();
  } else {
    await page.getByPlaceholder('输入答案后回车提交').fill('テスト');
    await page.getByRole('button', { name: '提交' }).click();
  }
  await expect(page.getByText(/回答正确|回答错误|已跳过/)).toBeVisible();
}

/** 点击反馈后的「下一题 / 查看结算」。 */
export async function advance(page: Page): Promise<void> {
  await page.getByRole('button', { name: /下一题|查看结算/ }).click();
}

/** 结算页：跳过动画并等待统计面板可见。 */
export async function waitSettlement(page: Page): Promise<void> {
  await expect(page).toHaveURL(/#\/result\//, { timeout: 15_000 });
  const skip = page.getByRole('button', { name: '跳过动画' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(page.getByText('本次结算')).toBeVisible();
  await expect(page.locator('.result__stats')).toBeVisible();
}

/** 断言结算评级是引擎真实产出的等级，而不是空占位。 */
export async function expectRealGrade(page: Page): Promise<void> {
  const grade = page.locator('.result__grade');
  await expect(grade).toBeVisible();
  await expect(grade).toHaveText(/^(SSS\+|SSS|SS|S\+|S|S-|A\+|A|A-|B\+|B|C|D)$/);
}
