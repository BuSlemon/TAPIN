import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebPageError } from '../../application/contracts/dictionary';
import { readWebPage } from './web-page';

const SOURCE = 'https://ja.wikipedia.org/wiki/草';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('来源网页读取（/api/web/page）', () => {
  it('成功时按契约拼接请求并解析正文块', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        ok: true,
        page: {
          requestedUrl: SOURCE,
          url: SOURCE,
          title: '草 - Wikipedia',
          siteName: 'Wikipedia',
          byline: null,
          lang: 'ja',
          fetchedAt: 1_764_000_000_000,
          truncated: true,
          charCount: 42,
          blocks: [
            { type: 'heading', level: 2, text: '草' },
            { type: 'paragraph', text: ' 植物的一类。 ' },
            { type: 'list', ordered: false, text: '第一项' },
            { type: 'list', ordered: false, text: '第二项' },
            { type: 'quote', text: '引用' },
            { type: 'code', text: 'const a = 1;\n' },
            { type: 'unknown', text: '未知类型应被忽略' }
          ]
        }
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const doc = await readWebPage({ url: ` ${SOURCE} ` });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/web/page?url=${encodeURIComponent(SOURCE)}`,
      expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) })
    );
    expect(doc.title).toBe('草 - Wikipedia');
    expect(doc.byline).toBeUndefined();
    expect(doc.lang).toBe('ja');
    expect(doc.fetchedAt).toBe(1_764_000_000_000);
    expect(doc.truncated).toBe(true);
    expect(doc.blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'code'
    ]);
    expect(doc.blocks[0]).toMatchObject({ level: 2 });
    expect(doc.blocks[1].text).toBe('植物的一类。');
    expect(doc.blocks[3]).toMatchObject({ ordered: false, text: '第二项' });
    expect(doc.blocks[5].text).toBe('const a = 1;');
  });

  it('HTTP 失败时抛出带 code 的 WebPageError 并映射中文提示', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: false, code: 'BLOCKED_HOST', message: 'blocked' }, 403))
    );

    const failure = readWebPage({ url: 'http://127.0.0.1/' });
    await expect(failure).rejects.toBeInstanceOf(WebPageError);
    await expect(failure).rejects.toMatchObject({
      code: 'BLOCKED_HOST',
      message: '该站点不允许抓取，请选择其他来源。'
    });
  });

  it('非 JSON 响应按 HTTP_ERROR 处理', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>bad gateway</html>', { status: 502 }))
    );

    await expect(readWebPage({ url: 'https://example.com/' })).rejects.toMatchObject({
      code: 'HTTP_ERROR'
    });
  });

  it('网络异常时抛出 FETCH_FAILED', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      })
    );

    await expect(readWebPage({ url: 'https://example.com/' })).rejects.toMatchObject({
      code: 'FETCH_FAILED'
    });
  });

  it('外部 signal 已取消时不发起请求并保持取消语义', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      readWebPage({ url: SOURCE }, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
