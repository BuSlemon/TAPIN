import { expect, test } from '@playwright/test';
import {
  advance,
  answerCurrentQuestion,
  boot,
  collectErrors,
  expectNoErrors,
  expectRealGrade,
  gotoRoute,
  waitSettlement
} from './helpers';

test('首页进入学习，完成 10 道真实题目并生成结算与统计', async ({ page }) => {
  const errors = collectErrors(page);

  await boot(page);
  await expect(page.getByText('今日已学')).toBeVisible();
  await page.getByRole('link', { name: '开始学习' }).click();
  await expect(page).toHaveURL(/#\/study/);

  await page.getByRole('button', { name: '开始新词学习' }).click();
  await expect(page.getByText(/第 1 \/ 10 题/)).toBeVisible();

  for (let index = 1; index <= 10; index += 1) {
    await expect(page.getByText(new RegExp(`第 ${index} / 10 题`))).toBeVisible();
    await answerCurrentQuestion(page);
    await advance(page);
    if (index < 10) {
      await expect(page.getByText(new RegExp(`第 ${index + 1} / 10 题`))).toBeVisible();
    }
  }

  await waitSettlement(page);
  await expectRealGrade(page);
  await expect(page.locator('.result__stats')).toContainText('最大连击');
  await expect(page.locator('.result__stats')).toContainText('获得经验');

  // 结算真实写入统计与档案，不是页面内临时数字。
  await gotoRoute(page, '/stats');
  await expect(page.getByRole('heading', { name: '统计' })).toBeVisible();
  await expect(page.getByText('还没有结算记录')).toHaveCount(0);
  await expect(page.getByText('还没有答题记录')).toHaveCount(0);
  await expect(page.locator('body')).toContainText(/今日 10 题/);

  await gotoRoute(page, '/profile');
  await expect(page.getByRole('heading', { name: '我的' })).toBeVisible();
  await expect(page.locator('body')).toContainText(/10\s*已学单词/);

  await expectNoErrors(errors);
});
