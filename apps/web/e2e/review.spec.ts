import { expect, test } from '@playwright/test';
import {
  advance,
  answerCurrentQuestion,
  boot,
  collectErrors,
  expectNoErrors,
  gotoRoute,
  startNewWordSession,
  waitSettlement
} from './helpers';

test('未完成会话可跨页面恢复，并继续完成真实结算', async ({ page }) => {
  const errors = collectErrors(page);

  await boot(page, '/review');
  await expect(page.getByText('当前没有到期的复习词')).toBeVisible();

  await startNewWordSession(page);
  await answerCurrentQuestion(page);

  // 不点「下一题」，直接离开学习页；会话应作为未完成记录保留。
  await gotoRoute(page, '/review');
  await expect(page.getByText('有未完成的会话')).toBeVisible();
  await expect(page.getByText(/已作答 1 \/ 10 题/)).toBeVisible();
  await page.getByRole('button', { name: '继续作答' }).click();
  await expect(page.getByText(/第 2 \/ 10 题/)).toBeVisible();

  for (let index = 2; index <= 10; index += 1) {
    await expect(page.getByText(new RegExp(`第 ${index} / 10 题`))).toBeVisible();
    await answerCurrentQuestion(page);
    await advance(page);
  }

  await waitSettlement(page);
  await expect(page.locator('.result__top')).toContainText('STUDY');

  await gotoRoute(page, '/review');
  await expect(page.getByText('有未完成的会话')).toHaveCount(0);
  await expect(page.getByText('当前没有到期的复习词')).toBeVisible();

  await expectNoErrors(errors);
});
