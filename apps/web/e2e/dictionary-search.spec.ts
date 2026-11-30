import { expect, test } from '@playwright/test';
import { boot, collectErrors, expectNoErrors } from './helpers';

/**
 * P-02 辞书联网检索与导入闭环。
 * 联网源在 E2E 中拦截为固定 HTTP 响应，用于稳定复现解析 / 缓存 / 导入链路；
 * 本地检索、索引重建、个人词库写入均使用真实引擎与真实 IndexedDB。
 */
test('完整命中优先、无命中自动联网、候选导入后重建索引', async ({ page }) => {
  const errors = collectErrors(page);
  const word = `E2E検証語${Date.now().toString().slice(-6)}`;

  await page.route('https://api.bgm.tv/**', (route) => route.fulfill({ json: { list: [] } }));
  await page.route('https://ja.wikipedia.org/**', (route) =>
    route.fulfill({
      json: {
        query: {
          search: [
            {
              title: word,
              snippet: `<span class="searchmatch">${word}</span>は E2E 検証用の架空語。`
            }
          ]
        }
      }
    })
  );
  await page.route('https://api.duckduckgo.com/**', (route) =>
    route.fulfill({ json: { Heading: '', AbstractText: '', RelatedTopics: [], Results: [] } })
  );
  await page.route('https://r.jina.ai/**', (route) =>
    route.fulfill({ contentType: 'text/plain', body: '' })
  );

  await boot(page, '/dictionary');

  const input = page.getByLabel('检索词条');
  const searchButton = page.getByRole('button', { name: '检索', exact: true });

  // 0. 输入即触发五阶段检索预览。
  await input.fill('勉');
  await expect(page.getByRole('list', { name: '五阶段检索进度' })).toBeVisible();
  await expect(page.locator('.lib-stage')).toHaveCount(5);

  // 1. 本地完整命中：进入「完整命中」分区，且不自动联网。
  await input.fill('勉強');
  await searchButton.click();
  await expect(page.getByRole('heading', { name: /完整命中/ })).toBeVisible();
  await expect(page.locator('.lib-result__word', { hasText: '勉強' }).first()).toBeVisible();

  // 2. 本地无完整命中：自动联网，如实展示各来源状态与候选。
  await input.fill(word);
  await searchButton.click();
  await expect(page.getByRole('heading', { name: /完整命中/ })).toHaveCount(0);
  await expect(page.locator('.lib-candidate__title', { hasText: word })).toBeVisible();
  await expect(page.locator('.lib-provider[data-state="ok"]')).toHaveCount(1);
  await expect(page.locator('.lib-provider[data-state="empty"]')).toHaveCount(3);

  // 3. 导入个人词库：按钮变为「已加入」，词条进入个人词库列表。
  await page.getByRole('button', { name: '导入个人词库' }).click();
  await expect(page.getByRole('link', { name: '已加入个人词库' })).toBeVisible();

  await boot(page, '/custom');
  await expect(page.locator('.custom-row', { hasText: word })).toHaveCount(1);

  // 4. 重新装载后再次检索：索引已重建，导入词成为完整命中。
  await boot(page, '/dictionary');
  await page.getByLabel('检索词条').fill(word);
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(page.getByRole('heading', { name: /完整命中/ })).toBeVisible();
  await expect(page.locator('.lib-result__word', { hasText: word }).first()).toBeVisible();

  await expectNoErrors(errors);
});

test('容错检索仍能找回词条：形近字与释义反查', async ({ page }) => {
  const errors = collectErrors(page);

  // 结果仍会触发联网阶段；外部源固定为空，保证断言只依赖本地引擎。
  await page.route('https://api.bgm.tv/**', (route) => route.fulfill({ json: { list: [] } }));
  await page.route('https://ja.wikipedia.org/**', (route) =>
    route.fulfill({ json: { query: { search: [] } } })
  );
  await page.route('https://api.duckduckgo.com/**', (route) =>
    route.fulfill({ json: { Heading: '', AbstractText: '', RelatedTopics: [], Results: [] } })
  );
  await page.route('https://r.jina.ai/**', (route) =>
    route.fulfill({ contentType: 'text/plain', body: '' })
  );

  await boot(page, '/dictionary');
  const input = page.getByLabel('检索词条');
  const searchButton = page.getByRole('button', { name: '检索', exact: true });

  // 形近字容错：日木 → 日本。
  await input.fill('日木');
  await searchButton.click();
  await expect(page.locator('.lib-result__word', { hasText: '日本' }).first()).toBeVisible();

  // 释义反查：中文释义找回外语词。
  await input.fill('苹果');
  await searchButton.click();
  await expect(page.locator('.lib-result__word', { hasText: '林檎' }).first()).toBeVisible();

  await expectNoErrors(errors);
});
