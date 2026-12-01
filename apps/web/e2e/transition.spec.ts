import { expect, test, type Page } from '@playwright/test';
import { boot, collectErrors, expectNoErrors } from './helpers';

/**
 * C-76 页面转场回归。
 * 只依赖真实 DOM：任意时刻仅一层 .t-page-view；退出与进入都必须产生连续透明度变化，
 * 不允许以删除动画的方式规避重影。
 */

interface Sample {
  t: number;
  views: number;
  phase: string | null;
  opacity: number;
}

async function startRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __samples: unknown[]; __stop: boolean };
    w.__samples = [];
    w.__stop = false;
    const started = performance.now();
    const tick = () => {
      const root = document.querySelector('.t-transition');
      const view = document.querySelector('.t-page-view');
      (w.__samples as Sample[]).push({
        t: Math.round(performance.now() - started),
        views: document.querySelectorAll('.t-page-view').length,
        phase: root?.getAttribute('data-phase') ?? null,
        opacity: view ? Number(getComputedStyle(view).opacity) : -1,
      });
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function readSamples(page: Page): Promise<Sample[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __samples: Sample[]; __stop: boolean };
    w.__stop = true;
    return w.__samples;
  });
}

async function waitSettled(page: Page): Promise<void> {
  await expect(page.locator('.t-transition')).toHaveAttribute('data-phase', 'active');
  await page.waitForTimeout(80);
}

function phasesOf(samples: Sample[]): string[] {
  return samples.map((sample) => sample.phase ?? '');
}

function expectSingleLayer(samples: Sample[]): void {
  const offenders = samples.filter((sample) => sample.views !== 1);
  expect(offenders.length, `出现非单层渲染：${JSON.stringify(offenders.slice(0, 5))}`).toBe(0);
}

function intermediate(samples: Sample[], phase: string): number[] {
  return samples
    .filter((sample) => sample.phase === phase && sample.opacity > 0.05 && sample.opacity < 0.95)
    .map((sample) => sample.opacity);
}

test('tab 切换保持单层渲染并完整播放淡出淡入', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);

  await startRecorder(page);
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '词书', exact: true }).click();
  await expect(page.getByRole('heading', { name: '词书' }).first()).toBeVisible();
  await page.waitForTimeout(700);
  const samples = await readSamples(page);

  expectSingleLayer(samples);
  const phases = phasesOf(samples);
  expect(phases).toContain('exit');
  expect(phases).toContain('enter-start');
  expect(phases).toContain('enter');

  // 退出与进入都必须存在中间透明度，证明淡入淡出没有被删除或弱化。
  expect(intermediate(samples, 'exit').length, '退出阶段缺少连续透明度变化').toBeGreaterThan(2);
  expect(intermediate(samples, 'enter').length, '进入阶段缺少连续透明度变化').toBeGreaterThan(2);

  await waitSettled(page);
  await expect(page.locator('.t-page-view')).toHaveCount(1);
  expect(Math.round(Number(await page.locator('.t-page-view').evaluate((el) => getComputedStyle(el).opacity)))).toBe(1);
  await expectNoErrors(errors);
});

test('快速连续切换多个 tab 不残留旧页', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);

  await startRecorder(page);
  const nav = page.getByRole('navigation', { name: '主导航' });
  await nav.getByRole('link', { name: '词书', exact: true }).click();
  await page.waitForTimeout(40);
  await nav.getByRole('link', { name: 'AI 训练', exact: true }).click();
  await page.waitForTimeout(40);
  await nav.getByRole('link', { name: '我的', exact: true }).click();
  await expect(page.getByRole('heading', { name: '我的' }).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(900);
  const samples = await readSamples(page);

  expectSingleLayer(samples);
  await waitSettled(page);
  await expect(page.locator('.t-page-view')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: '我的' }).first()).toBeVisible();
  await expectNoErrors(errors);
});

test('二级页前进与返回都保留转场', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, '/profile');

  await startRecorder(page);
  await page.getByRole('link', { name: '查看详细统计' }).click();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.getByRole('heading', { name: '统计' }).first()).toBeVisible();
  await page.waitForTimeout(700);
  const forward = await readSamples(page);
  expectSingleLayer(forward);
  expect(phasesOf(forward)).toContain('exit');
  expect(phasesOf(forward)).toContain('enter');
  expect(intermediate(forward, 'exit').length).toBeGreaterThan(2);
  expect(intermediate(forward, 'enter').length).toBeGreaterThan(2);

  await startRecorder(page);
  await page.getByRole('link', { name: /返回/ }).first().click();
  await expect(page).toHaveURL(/#\/profile$/);
  await expect(page.getByRole('heading', { name: '我的' }).first()).toBeVisible();
  await page.waitForTimeout(700);
  const back = await readSamples(page);

  expectSingleLayer(back);
  expect(phasesOf(back)).toContain('exit');
  expect(phasesOf(back)).toContain('enter');
  expect(intermediate(back, 'exit').length).toBeGreaterThan(2);
  expect(intermediate(back, 'enter').length).toBeGreaterThan(2);

  await waitSettled(page);
  await expect(page.locator('.t-page-view')).toHaveCount(1);
  await expectNoErrors(errors);
});
