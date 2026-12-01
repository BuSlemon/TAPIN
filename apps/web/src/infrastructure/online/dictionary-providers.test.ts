/* 联网检索源单测：注入 fetch 验证真实响应解析、超时、HTTP 错误、退避跳过与多源合并。
 * 只声明假的 HTTP 响应来验证解析逻辑，不产生任何产品内的模拟数据。
 */

import { describe, expect, it, vi } from 'vitest';
import {
  candidateKey,
  mergeOutcomes,
  ONLINE_PROVIDERS,
  searchOnlineProviders,
  type ProviderOutcome
} from './dictionary-providers';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function text(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });
}

function parseUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe('联网检索源解析', () => {
  it('并发解析 Bangumi / Wikipedia / DuckDuckGo / Bing，并多源合并标记交叉验证', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = parseUrl(input);
      if (url.includes('api.bgm.tv')) {
        return json({
          list: [
            {
              id: 101,
              name: '草',
              name_cn: '草',
              summary: '植物的一类。',
              url: 'https://bgm.tv/subject/101'
            }
          ]
        });
      }
      if (url.includes('ja.wikipedia.org')) {
        return json({
          query: {
            search: [
              { title: '草', snippet: '<span class="searchmatch">草</span>是植物。' },
              { title: '草食動物', snippet: '以草为主食的动物。' }
            ]
          }
        });
      }
      if (url.includes('api.duckduckgo.com')) {
        return json({ Heading: '', AbstractText: '', RelatedTopics: [], Results: [] });
      }
      if (url.includes('r.jina.ai')) {
        return text(
          [
            '## 搜索结果',
            '[杂草 - 维基百科](https://ja.wikipedia.org/wiki/%E9%9B%91%E8%8D%89)',
            '[草 - Bing](https://www.bing.com/search?q=%E8%8D%89)',
            '[草 - Microsoft](https://www.microsoft.com/ja)',
            '[笑（网络俚语）](https://example.com/ww)'
          ].join('\n')
        );
      }
      throw new Error(`unexpected url: ${url}`);
    }) as unknown as typeof fetch;

    const outcomes = await searchOnlineProviders({
      query: '草',
      lang: 'ja',
      fetchImpl,
      now: () => Date.parse('2026-11-23T10:00:00.000Z')
    });

    expect(outcomes.map((item) => item.id)).toEqual(ONLINE_PROVIDERS.map((item) => item.id));
    const byId = new Map(outcomes.map((item) => [item.id, item]));
    const bangumi = byId.get('bangumi') as ProviderOutcome;
    const wikipedia = byId.get('wikipedia') as ProviderOutcome;
    const duck = byId.get('duckduckgo') as ProviderOutcome;
    const bing = byId.get('bing-jina') as ProviderOutcome;

    expect(bangumi.state).toBe('ok');
    expect(bangumi.candidates[0]).toMatchObject({
      title: '草',
      kind: 'pop-culture',
      providerLabel: 'Bangumi 番组'
    });

    expect(wikipedia.state).toBe('ok');
    expect(wikipedia.candidates[0].summary).toBe('草 是植物。');
    expect(wikipedia.candidates[0].url).toBe('https://ja.wikipedia.org/wiki/%E8%8D%89');

    expect(duck.state).toBe('empty');

    // Bing 兜底源过滤 bing / microsoft 自身链接，只保留真实结果。
    expect(bing.state).toBe('ok');
    expect(bing.candidates.map((item) => item.title)).toEqual(['杂草 - 维基百科', '笑（网络俚语）']);
    expect(bing.candidates[0].subtitle).toBe('ja.wikipedia.org');

    const merged = mergeOutcomes(outcomes);
    const cross = merged.find((item) => item.title === '草');
    expect(cross?.crossChecked).toBe(true);
    expect(merged.find((item) => item.title === '草食動物')?.crossChecked).toBe(false);

    // 来源引用必须带抓取时间，便于页面标注「何时抓取」。
    expect(wikipedia.candidates[0].sources[0]).toMatchObject({
      publisher: 'Wikipedia (日本語)',
      verified: false,
      retrievedAt: '2026-11-23T10:00:00.000Z'
    });
  });

  it('被退避禁用的源直接标记 unavailable 且不发请求', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = parseUrl(input);
      if (url.includes('api.duckduckgo.com')) return json({});
      if (url.includes('r.jina.ai')) return text('[示例](https://example.com/a)');
      throw new Error(`unexpected url: ${url}`);
    });
    const fetchImpl = fetchMock as unknown as typeof fetch;

    const now = Date.parse('2026-11-23T10:00:00.000Z');
    const outcomes = await searchOnlineProviders({
      query: 'apple',
      lang: 'en',
      fetchImpl,
      now: () => now,
      disabled: { wikipedia: now + 60_000 }
    });

    const wikipedia = outcomes.find((item) => item.id === 'wikipedia') as ProviderOutcome;
    expect(wikipedia.state).toBe('unavailable');
    expect(wikipedia.detail).toContain('暂停至');
    const requested = (fetchMock.mock.calls as unknown[][]).map((call) =>
      parseUrl(call[0] as RequestInfo | URL)
    );
    expect(requested.some((url) => url.includes('wikipedia.org'))).toBe(false);
  });

  it('超时如实上报 timeout，HTTP 错误如实上报 error', async () => {
    const hangingFetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal) {
          signal.addEventListener('abort', () => {
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }
      });
    }) as unknown as typeof fetch;

    const now = Date.parse('2026-11-23T10:00:00.000Z');
    const outcomes = await searchOnlineProviders({
      query: 'apple',
      lang: 'en',
      fetchImpl: hangingFetch,
      timeoutMs: 20,
      now: () => now
    });
    expect(outcomes.every((item) => item.state === 'timeout')).toBe(true);
    expect(outcomes[0].detail).toContain('超过 20ms 未响应');

    const failingFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = parseUrl(input);
      if (url.includes('ja.wikipedia.org')) return new Response('boom', { status: 500 });
      throw new Error(`unexpected url: ${url}`);
    }) as unknown as typeof fetch;
    const future = now + 60_000;
    const errored = await searchOnlineProviders({
      query: '草',
      lang: 'ja',
      fetchImpl: failingFetch,
      now: () => now,
      disabled: { bangumi: future, duckduckgo: future, 'bing-jina': future }
    });
    const wikipedia = errored.find((item) => item.id === 'wikipedia') as ProviderOutcome;
    expect(wikipedia.state).toBe('error');
    expect(wikipedia.detail).toContain('HTTP 500');
  });

  it('外部取消信号中止在途请求，状态如实标记为 canceled', async () => {
    const controller = new AbortController();
    const hangingFetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        const fail = () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        };
        if (signal.aborted) fail();
        else signal.addEventListener('abort', fail, { once: true });
      });
    }) as unknown as typeof fetch;

    const pending = searchOnlineProviders({
      query: 'apple',
      lang: 'en',
      fetchImpl: hangingFetch,
      timeoutMs: 5000,
      now: () => Date.parse('2026-11-23T10:00:00.000Z'),
      signal: controller.signal
    });
    controller.abort();
    const outcomes = await pending;
    expect(outcomes.every((item) => item.state === 'canceled')).toBe(true);
    expect(outcomes[0].detail).toBe('请求已取消');
  });

  it('候选键在同源同标题同链接下稳定，标题或链接变化则不同', () => {
    const a = candidateKey('wikipedia', '草', 'https://ja.wikipedia.org/wiki/%E8%8D%89');
    const b = candidateKey('wikipedia', ' 草 ', 'https://ja.wikipedia.org/wiki/%E8%8D%89');
    const c = candidateKey('wikipedia', '草', 'https://ja.wikipedia.org/wiki/%E9%9B%91%E8%8D%89');
    const d = candidateKey('bangumi', '草', 'https://ja.wikipedia.org/wiki/%E8%8D%89');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
  });
});
