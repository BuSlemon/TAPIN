import { expect, test, type Page } from '@playwright/test';
import { boot, collectErrors, expectNoErrors } from './helpers';

/**
 * 全站动态交互（V2）回归。
 * 只依赖真实 DOM 与计算样式：入场编排、悬停/按压、几何漂浮与视差、
 * 答题反馈、覆盖层退出、统计生长与减弱动效都必须真实生效。
 */

async function styleOf(page: Page, selector: string, prop: string, index = 0): Promise<string> {
  return page
    .locator(selector)
    .nth(index)
    .evaluate((el, name) => getComputedStyle(el).getPropertyValue(name as string).trim(), prop);
}

async function animationName(page: Page, selector: string, index = 0): Promise<string> {
  return styleOf(page, selector, 'animation-name', index);
}

test.describe('桌面端', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('页面分层入场、几何漂浮与悬停反馈', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/home');

    // 首页为首屏自定义骨架（无页头），内容块必须逐层入场且第二块错时。
    expect(await animationName(page, '.t-page[data-motion="page"] .t-page__body > *')).toContain(
      't-rise-in',
    );
    expect(
      await styleOf(page, '.t-page[data-motion="page"] .t-page__body > *', 'animation-delay', 1),
    ).not.toBe('0s');

    // 几何碎片：入场后持续漂浮。
    expect(await animationName(page, '.t-geo__piece')).toContain('t-geo-float');

    // 视差：指针移动后容器写入位移变量。
    await page.mouse.move(1180, 160);
    await page.waitForTimeout(420);
    const geoX = await page
      .locator('.t-geo')
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--geo-x'));
    expect(geoX, '几何层未响应指针视差').not.toBe('');

    // 导航切换后激活标记播放弹出动画。
    await page
      .getByRole('navigation', { name: '主导航' })
      .getByRole('link', { name: '词书', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: '词书' }).first()).toBeVisible();
    expect(await animationName(page, '.t-nav__link.is-active .t-nav__mark')).toContain('t-nav-pop');

    // 标准页面骨架：页头与内容分别入场。
    await expect(page.locator('.t-page__head')).toBeVisible();
    expect(await animationName(page, '.t-page__head')).toContain('t-head-in');

    // 卡片悬停产生真实位移，移开后复位。
    const card = page.locator('.lib-card').first();
    await expect(card).toBeVisible();
    await card.hover();
    await page.waitForTimeout(320);
    expect(await card.evaluate((el) => getComputedStyle(el).translate)).toMatch(/-2px/);
    await page.mouse.move(6, 6);
    await page.waitForTimeout(320);
    expect(await card.evaluate((el) => getComputedStyle(el).translate)).not.toMatch(/-2px/);

    await expectNoErrors(errors);
  });
});

test.describe('移动端', () => {
  test('动画中途连续切换仍保持单层并重新编排', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/home');

    const nav = page.getByRole('navigation', { name: '主导航' });
    await nav.getByRole('link', { name: '词书', exact: true }).click();
    await page.waitForTimeout(50);
    await nav.getByRole('link', { name: 'AI 训练', exact: true }).click();
    await page.waitForTimeout(50);
    await nav.getByRole('link', { name: '我的', exact: true }).click();

    await expect(page.locator('.t-transition')).toHaveAttribute('data-phase', 'active');
    await expect(page.locator('.t-page-view')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: '我的' }).first()).toBeVisible();
    expect(await animationName(page, '.t-page[data-motion="page"] .t-page__body > *')).toContain(
      't-rise-in',
    );
    await expectNoErrors(errors);
  });

  test('返回上一级恢复页面并重新入场', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/dictionary');
    await expect(page.getByRole('heading', { name: '词书' }).first()).toBeVisible();

    const card = page.locator('.lib-card').first();
    await expect(card).toBeVisible();
    await card.click();
    // 词书卡片进入词库详情（二级页），再返回词书列表。
    await expect(page).toHaveURL(/#\/dictionary\/[^/]+$/);
    await expect(page.locator('.t-page__head')).toBeVisible();
    expect(await animationName(page, '.t-page__head')).toContain('t-head-in');

    await page.locator('.t-back').first().click();
    await expect(page).toHaveURL(/#\/dictionary$/);
    await expect(page.locator('.t-page-view')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: '词书' }).first()).toBeVisible();
    expect(await animationName(page, '.t-page__head')).toContain('t-head-in');
    await expectNoErrors(errors);
  });

  test('连续答题：换题入场、判定反馈与反馈面板动画', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/study');
    await page.getByRole('button', { name: '开始新词学习' }).click();
    await expect(page.getByText(/第 1 \/ \d+ 题/)).toBeVisible();
    expect(await animationName(page, '.quiz-stage > .quiz__card')).toContain('t-quiz-card-in');

    for (let round = 1; round <= 3; round += 1) {
      const option = page.locator('button.option').first();
      if ((await option.count()) > 0) {
        await option.click();
      } else {
        await page.getByPlaceholder('输入答案后回车提交').fill('テスト');
        await page.getByRole('button', { name: '提交' }).click();
      }
      await expect(page.getByText(/回答正确|回答错误|已跳过/)).toBeVisible();

      // 反馈面板与判定选项各自播放动画。
      expect(await animationName(page, '.feedback')).toContain('t-feedback-in');
      const judged = page.locator('.quiz__options .option.is-correct, .quiz__options .option.is-wrong');
      if ((await judged.count()) > 0) {
        expect(await animationName(page, '.quiz__options .option.is-correct, .quiz__options .option.is-wrong')).toMatch(
          /t-opt-(correct|wrong)/,
        );
      }

      if (round < 3) {
        await page.getByRole('button', { name: '下一题' }).click();
        await expect(page.getByText(new RegExp(`第 ${round + 1} / \\d+ 题`))).toBeVisible();
        expect(await animationName(page, '.quiz-stage > .quiz__card')).toContain('t-quiz-card-in');
        if ((await page.locator('.quiz-stage .quiz__options > li').count()) > 0) {
          expect(await animationName(page, '.quiz-stage .quiz__options > li')).toContain('t-rise-in');
        }
      }
    }

    await expectNoErrors(errors);
  });

  test('通知中心入口与轻提示反复出现无残留', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/notifications');

    // 模拟手机状态栏已彻底移除，通知只走真实系统通道。
    await expect(page.getByRole('heading', { name: '通知中心' })).toBeVisible();
    await expect(page.locator('.t-statusbar')).toHaveCount(0);
    await expect(page.locator('.notif-headsup')).toHaveCount(0);

    // 轻提示：出现 → 保留内容播退出 → 卸载（提交真实新增词条）。
    await boot(page, '/custom');
    await page.locator('.custom-form input').first().fill(`テスト${Date.now().toString().slice(-6)}`);
    await page.getByRole('button', { name: '添加词条' }).click();
    const toast = page.locator('.t-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveAttribute('data-state', 'open');
    expect(await animationName(page, '.t-toast')).toContain('t-toast-in');

    // closing 窗口只有 --t-dur-2，逐帧等待才能稳定捕获退出动画。
    await page.waitForFunction(
      () => document.querySelector('.t-toast')?.getAttribute('data-state') === 'closing',
      undefined,
      { timeout: 8_000 },
    );
    expect(await animationName(page, '.t-toast')).toContain('t-toast-out');
    await expect(page.locator('.t-toast')).toHaveCount(0);
    await expectNoErrors(errors);
  });

  test('减弱动效：页面编排、几何漂浮与悬停位移全部关闭', async ({ page }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, '/dictionary');

    expect(await animationName(page, '.t-page__head')).toBe('none');
    expect(await animationName(page, '.t-page[data-motion="page"] .t-page__body > *')).toBe('none');
    expect(await animationName(page, '.t-geo__piece')).toBe('none');
    expect(await styleOf(page, '.t-geo', 'transform')).toBe('none');
    expect(await styleOf(page, '.t-btn, .btn', 'transition-duration')).toBe('0s');

    await page
      .getByRole('navigation', { name: '主导航' })
      .getByRole('link', { name: '我的', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: '我的' }).first()).toBeVisible();
    await expect(page.locator('.t-page-view')).toHaveCount(1);
    await expectNoErrors(errors);
  });
});
