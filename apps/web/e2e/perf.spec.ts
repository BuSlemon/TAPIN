import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors, gotoRoute } from './helpers';

/**
 * U-11 基线性能采集（本机 Edge + 生产构建 + 本地预览，非网络环境 benchmark）。
 * 指标只用于回归对比：首次可用时间、路由切换耗时、检索响应、脚本传输量与堆占用。
 */
test('采集首屏可用与路由切换基线', async ({ page }) => {
  const errors = collectErrors(page);

  const bootStart = Date.now();
  await boot(page);
  await expect(page.getByRole('link', { name: '开始学习' })).toBeVisible();
  const bootMs = Date.now() - bootStart;

  const samples: Record<string, number> = {};
  const routes: Array<[string, RegExp]> = [
    ['/dictionary', /词书/],
    ['/review', /复习/],
    ['/plan', /学习计划/],
    ['/settings', /设置/],
    ['/notifications', /通知中心/]
  ];
  for (const [route, heading] of routes) {
    const start = Date.now();
    await gotoRoute(page, route);
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    samples[route] = Date.now() - start;
  }

  /* 检索延迟：从提交到结果渲染完成，覆盖 4.7 万词条全内存索引的查询路径。 */
  await gotoRoute(page, '/dictionary');
  await expect(page.getByRole('heading', { name: /词书/ }).first()).toBeVisible();
  const searchStart = Date.now();
  await page.getByLabel('检索词条').fill('学');
  await page.getByLabel('检索词条').press('Enter');
  await page.waitForFunction(
    () => {
      const box = document.querySelector('.lib-search-result');
      if (!box) return false;
      const text = box.textContent ?? '';
      return !text.includes('正在检索') && !text.includes('读取失败');
    },
    undefined,
    { timeout: 30_000 }
  );
  const searchMs = Date.now() - searchStart;

  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const sum = (list: PerformanceResourceTiming[], pick: (entry: PerformanceResourceTiming) => number) =>
      Math.round(list.reduce((total, entry) => total + pick(entry), 0));
    const legacy = resources.filter((entry) => entry.name.includes('/legacy/'));
    const legacyData = legacy.filter((entry) => entry.name.includes('/legacy/data/'));
    const slowest = legacy
      .map((entry) => ({
        name: entry.name.split('/').pop() ?? entry.name,
        ms: Math.round(entry.duration),
        kb: Math.round(entry.decodedBodySize / 1024)
      }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5);
    const memory = (
      performance as unknown as {
        memory?: { usedJSHeapSize: number; totalJSHeapSize: number };
      }
    ).memory;
    const marks: Record<string, number> = {};
    for (const entry of performance.getEntriesByType('mark')) {
      if (entry.name.startsWith('tapin:')) marks[entry.name] = Math.round(entry.startTime);
    }
    return {
      domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
      loadEvent: nav ? Math.round(nav.loadEventEnd) : 0,
      resourceCount: resources.length,
      transferKB: Math.round(sum(resources, (entry) => entry.transferSize) / 1024),
      decodedKB: Math.round(sum(resources, (entry) => entry.decodedBodySize) / 1024),
      legacyCount: legacy.length,
      legacyDataCount: legacyData.length,
      legacyDecodedKB: Math.round(sum(legacy, (entry) => entry.decodedBodySize) / 1024),
      legacyDataDecodedKB: Math.round(sum(legacyData, (entry) => entry.decodedBodySize) / 1024),
      heapUsedMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : 0,
      heapTotalMB: memory ? Math.round(memory.totalJSHeapSize / 1048576) : 0,
      marks,
      slowest
    };
  });

  console.log(`PERF_BOOT_MS=${bootMs}`);
  console.log(`PERF_SEARCH_MS=${searchMs}`);
  console.log(`PERF_ROUTES_MS=${JSON.stringify(samples)}`);
  console.log(`PERF_METRICS=${JSON.stringify(metrics)}`);

  // 宽松上限：只拦截明显退化，不把机器抖动当失败。
  expect(bootMs).toBeLessThan(30_000);
  expect(searchMs, '辞书检索过慢').toBeLessThan(3_000);
  for (const [route, ms] of Object.entries(samples)) {
    expect(ms, `${route} 路由切换过慢`).toBeLessThan(3_000);
  }

  await expectNoErrors(errors);
});
