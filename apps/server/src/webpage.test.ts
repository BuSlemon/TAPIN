import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/* 先指向临时目录并固定测试密钥，再导入服务端模块，避免污染 apps/server/data。 */
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapin-webpage-test-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_SECRET = 'tapin-webpage-test-secret-0123456789';

const { extractReadable, fetchWebPage, resolveProxyUrl, WebPageError } = await import('./webpage.ts');
const { webPageRoutes } = await import('./routes/webpage.ts');
const { default: Fastify } = await import('fastify');

after(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const FIXTURE = `<!doctype html>
<html lang="ja">
<head>
  <title>猫 - Wikipedia</title>
  <meta name="author" content="ウィキペディア執筆者">
  <meta property="og:site_name" content="Wikipedia">
</head>
<body>
  <header>
    <h1>猫</h1>
    <nav><a href="/">首页</a></nav>
  </header>
  <div id="mw-content-text"><div class="mw-parser-output">
    <div class="hatnote">参见：猫科的其他条目</div>
    <table class="navbox"><tbody><tr><td><div class="NavFrame"><ul><li>导航模板项不应出现</li></ul></div></td></tr></tbody></table>
    <h2>概要<span class="mw-editsection">[編集]</span></h2>
    <p>ネコ（猫）は、狭義には食肉目ネコ科ネコ属に分類される小型哺乳類である<sup class="reference"><a href="#cite1">[1]</a></sup>。</p>
    <script>window.ad = '广告脚本不应出现';</script>
    <p>ネコ（猫）は、狭義には食肉目ネコ科ネコ属に分類される小型哺乳類である<sup class="reference"><a href="#cite1">[1]</a></sup>。</p>
    <table class="infobox"><tbody><tr><td><p>信息框文本不应出现</p></td></tr></tbody></table>
    <p>■</p>
    <p><sup class="reference"><a href="#cite2">[2]</a></sup></p>
    <table><tbody><tr><td><p>数据表文本不应出现</p></td></tr></tbody></table>
    <h3>分類</h3>
    <ul><li>哺乳綱</li><li>食肉目</li></ul>
    <ol><li>第一项</li><li>第二项</li></ol>
    <blockquote><p>引用段落一</p><p>引用段落二</p></blockquote>
    <pre>code line 1
code line 2</pre>
    <div>没有块级标签的纯文本</div>
  </div></div>
  <footer>版权信息</footer>
</body></html>`;

function publicLookup(): Promise<Array<{ address: string; family: number }>> {
  return Promise.resolve([{ address: '93.184.216.34', family: 4 }]);
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  });
}

async function buildApp(
  fetchImpl: typeof fetch,
  lookup: (host: string) => Promise<Array<{ address: string; family: number }>> = publicLookup
) {
  const app = Fastify({ logger: false });
  await app.register(webPageRoutes, { fetchImpl, lookup });
  await app.ready();
  return app;
}

test('extractReadable：按文档顺序抽取块并去噪', () => {
  const doc = extractReadable(FIXTURE, 'https://ja.wikipedia.org/wiki/%E7%8C%AB');

  assert.equal(doc.title, '猫');
  assert.equal(doc.siteName, 'Wikipedia');
  assert.equal(doc.lang, 'ja');
  assert.equal(doc.byline, 'ウィキペディア執筆者');
  assert.equal(doc.url, 'https://ja.wikipedia.org/wiki/%E7%8C%AB');
  assert.equal(doc.truncated, false);

  assert.deepEqual(
    doc.blocks.map((block) => block.type),
    ['heading', 'paragraph', 'heading', 'list', 'list', 'list', 'list', 'quote', 'code']
  );
  assert.equal(doc.blocks[0].text, '概要');
  assert.equal(doc.blocks[0].level, 2);
  assert.equal(doc.blocks[2].text, '分類');
  assert.equal(doc.blocks[2].level, 3);
  assert.equal(doc.blocks[3].ordered, false);
  assert.equal(doc.blocks[5].ordered, true);
  assert.equal(doc.blocks[7].text, '引用段落一引用段落二');
  assert.equal(doc.blocks[8].text, 'code line 1 code line 2');

  const joined = doc.blocks.map((block) => block.text).join('\n');
  assert.ok(!joined.includes('編集'), '编辑链接应被移除');
  assert.ok(!joined.includes('广告脚本'), '脚本内容应被移除');
  assert.ok(!joined.includes('首页'), '导航应被移除');
  assert.ok(!joined.includes('版权信息'), '页脚应被移除');
  assert.ok(!joined.includes('没有块级标签'), '非块级标签文本不参与抽取');
  assert.ok(!joined.includes('导航模板项'), 'navbox 不应产生块');
  assert.ok(!joined.includes('信息框文本'), 'infobox 不应产生块');
  assert.ok(!joined.includes('数据表文本'), 'table 不应产生块');
  assert.ok(!joined.includes('参见：猫科'), 'hatnote 不应产生块');
  assert.ok(!joined.includes('[1]') && !joined.includes('[2]'), '引用标记应被移除或被整体丢弃');
  assert.ok(!doc.blocks.some((block) => block.text === '■'), '纯符号块应被丢弃');
  assert.equal(doc.blocks[1].text, 'ネコ（猫）は、狭義には食肉目ネコ科ネコ属に分類される小型哺乳類である。');
  assert.deepEqual(
    doc.blocks.slice(0, 3).map((block) => block.text),
    ['概要', 'ネコ（猫）は、狭義には食肉目ネコ科ネコ属に分類される小型哺乳類である。', '分類'],
    '去噪后正文段落顺序应保持不变'
  );

  const lastParagraph = doc.blocks[1].text;
  assert.equal(doc.blocks.filter((block) => block.text === lastParagraph).length, 1, '连续重复块应跳过');
  assert.equal(doc.charCount, doc.blocks.reduce((total, block) => total + block.text.length, 0));
});

test('extractReadable：bgm 结构下 .mainWrapper 生效且站点导航/页脚不生成块', () => {
  const html = `<html><head><title>村上春樹の「螢」・オーウェルの「一九八四年」 - Bangumi</title></head>
    <body class="bangumi"><div id="wrapperNeue">
      <div id="headerNeue2"><div id="navNeue2"><ul>
        <li>动画 近期注目</li><li>书籍 近期注目</li>
      </ul></div></div>
      <div id="main" class="mainWrapper"></div>
      <div id="headerSubject"><h1>村上春樹の「螢」・オーウェルの「一九八四年」</h1></div>
      <div class="mainWrapper mainXL">
        <div class="columns clearit">
          <div id="columnSubjectHomeA" class="column">
            <div id="bangumiInfo" class="infobox">
              <ul><li>中文名: 村上春树的《萤》</li><li>话数: 2</li></ul>
            </div>
            <div id="subjectPanelIndex" class="SimpleSidePanel"><h2>推荐本条目的目录</h2></div>
          </div>
          <div id="columnSubjectHomeB" class="column"><div id="subject_detail">
            <div id="subject_summary" class="subject_summary collapsed">2篇の名作を奇跡のマンガ化。</div>
          </div>
          <div id="panelInterestWrapper"><h2>谁读这本书?</h2></div>
          <div class="subject_section"><h2>讨论版</h2></div>
          </div>
        </div>
        <div id="footer"><ul><li>关于我们</li><li>帮助</li></ul></div>
      </div>
    </div></body></html>`;

  const doc = extractReadable(html, 'http://bgm.tv/subject/297150');
  assert.equal(doc.title, '村上春樹の「螢」・オーウェルの「一九八四年」');
  assert.deepEqual(
    doc.blocks.map((block) => block.text),
    ['2篇の名作を奇跡のマンガ化。'],
    '应从作品简介开始；infobox、侧栏面板与页脚都不产生块'
  );
  const joined = doc.blocks.map((block) => block.text).join('\n');
  assert.ok(!joined.includes('近期注目'), '站点导航不应产生块');
  assert.ok(!joined.includes('关于我们'), '页脚不应产生块');
  assert.ok(!joined.includes('推荐本条目的目录') && !joined.includes('谁读这本书'), '侧栏面板不应产生块');
  assert.ok(!joined.includes('讨论版'), '空分区标题不应产生块');
  assert.ok(!joined.includes('中文名'), 'infobox 不应产生块');
});

test('extractReadable：<title> 去掉站点后缀，正文根优先 main/article', () => {
  const html = `<html><head><title>猫 - Wikipedia</title>
    <meta property="og:site_name" content="Wikipedia"></head>
    <body><main><article><p>正文内容</p></article></main></body></html>`;
  const doc = extractReadable(html, 'https://ja.wikipedia.org/wiki/cat');
  assert.equal(doc.title, '猫');
  assert.equal(doc.siteName, 'Wikipedia');
  assert.deepEqual(doc.blocks, [{ type: 'paragraph', text: '正文内容' }]);
});

test('extractReadable：超过 200 块与 24000 字符时截断', () => {
  const many = Array.from({ length: 260 }, (_, index) => `<p>段落 ${index} 的内容文本</p>`).join('');
  const manyDoc = extractReadable(`<html><body><article>${many}</article></body></html>`, 'https://example.com/many');
  assert.equal(manyDoc.blocks.length, 200);
  assert.equal(manyDoc.truncated, true);
  assert.equal(manyDoc.charCount, manyDoc.blocks.reduce((total, block) => total + block.text.length, 0));

  const longDoc = extractReadable(
    `<html><body><article><p>${'あ'.repeat(30_000)}</p></article></body></html>`,
    'https://example.com/long'
  );
  assert.equal(longDoc.blocks.length, 1);
  assert.equal(longDoc.charCount, 24_000);
  assert.equal(longDoc.blocks[0].text.length, 24_000);
  assert.equal(longDoc.truncated, true);
});

test('extractReadable：没有正文块时抛 EMPTY_CONTENT', () => {
  assert.throws(
    () => extractReadable('<html><body><div>纯文本</div></body></html>', 'https://example.com/empty'),
    (err: unknown) => err instanceof WebPageError && err.code === 'EMPTY_CONTENT'
  );
});

test('SSRF：内网、回环、非 http(s) 与带凭据地址被拒绝', async () => {
  let fetchCalls = 0;
  const fetchImpl = (async () => {
    fetchCalls += 1;
    return htmlResponse('<html><body><p>不应抓取</p></body></html>');
  }) as typeof fetch;
  const lookup = (host: string) =>
    Promise.resolve(
      host === 'metadata.google.internal'
        ? [{ address: '169.254.169.254', family: 4 }]
        : [{ address: '127.0.0.1', family: 4 }]
    );

  const cases: Array<[string, string]> = [
    ['http://127.0.0.1/', 'BLOCKED_HOST'],
    ['http://localhost/', 'BLOCKED_HOST'],
    ['http://[::1]/', 'BLOCKED_HOST'],
    ['http://10.1.2.3/private', 'BLOCKED_HOST'],
    ['http://[::ffff:192.168.1.1]/', 'BLOCKED_HOST'],
    ['http://metadata.google.internal/latest', 'BLOCKED_HOST'],
    ['file:///etc/passwd', 'INVALID_URL'],
    ['http://user:pass@example.com/', 'INVALID_URL'],
    ['http://example.com:8080/', 'INVALID_URL'],
    ['ftp://example.com/', 'INVALID_URL']
  ];

  for (const [url, code] of cases) {
    await assert.rejects(
      fetchWebPage(url, { fetchImpl, lookup }),
      (err: unknown) => err instanceof WebPageError && err.code === code,
      `${url} 应返回 ${code}`
    );
  }
  assert.equal(fetchCalls, 0, '被拦截的地址不应发起真实请求');
});

test('超时映射 TIMEOUT，网络异常映射 FETCH_FAILED，路由分别返回 504/502', async () => {
  const timeoutFetch = (async () => {
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  }) as typeof fetch;
  await assert.rejects(
    fetchWebPage('https://slow.example.com/page', { fetchImpl: timeoutFetch, lookup: publicLookup }),
    (err: unknown) => err instanceof WebPageError && err.code === 'TIMEOUT'
  );

  const brokenFetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await assert.rejects(
    fetchWebPage('https://broken.example.com/page', { fetchImpl: brokenFetch, lookup: publicLookup }),
    (err: unknown) => err instanceof WebPageError && err.code === 'FETCH_FAILED'
  );

  const timeoutApp = await buildApp(timeoutFetch);
  try {
    const response = await timeoutApp.inject({
      method: 'GET',
      url: `/api/web/page?url=${encodeURIComponent('https://slow.example.com/page')}`
    });
    assert.equal(response.statusCode, 504);
    assert.equal(response.json().code, 'TIMEOUT');
  } finally {
    await timeoutApp.close();
  }
});

test('resolveProxyUrl：HTTPS_PROXY 优先，未配置或非法时为 null', () => {
  assert.equal(resolveProxyUrl({}), null);
  assert.equal(resolveProxyUrl({ HTTP_PROXY: 'http://127.0.0.1:7890' }), 'http://127.0.0.1:7890/');
  assert.equal(
    resolveProxyUrl({ HTTP_PROXY: 'http://127.0.0.1:7890', HTTPS_PROXY: 'http://127.0.0.1:7891' }),
    'http://127.0.0.1:7891/',
    'HTTPS_PROXY 应优先于 HTTP_PROXY'
  );
  assert.equal(resolveProxyUrl({ https_proxy: ' http://127.0.0.1:7892 ' }), 'http://127.0.0.1:7892/');
  assert.equal(resolveProxyUrl({ HTTPS_PROXY: '' }), null, '空值不应启用代理');
  assert.equal(resolveProxyUrl({ HTTP_PROXY: 'socks5://127.0.0.1:7890' }), null, '仅支持 http(s) 代理');
  assert.equal(resolveProxyUrl({ HTTP_PROXY: 'not-a-url' }), null);
});

test('GET /api/web/page：真实抽取返回 200，同 URL 第二次命中缓存', async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return htmlResponse(`<html lang="ja"><head><title>猫のニュース - Example News</title></head>
      <body><nav>菜单</nav><article>
        <h2>概要</h2><p>本文第一段。</p>
        <ul><li>要点一</li></ul>
      </article></body></html>`);
  }) as typeof fetch;

  const app = await buildApp(fetchImpl);
  try {
    const url = 'https://news.example.com/articles/cat-1';
    const first = await app.inject({ method: 'GET', url: `/api/web/page?url=${encodeURIComponent(url)}` });
    assert.equal(first.statusCode, 200);
    const body = first.json();
    assert.equal(body.ok, true);
    assert.equal(body.page.title, '猫のニュース');
    assert.equal(body.page.siteName, 'news.example.com');
    assert.equal(body.page.requestedUrl, url);
    assert.equal(body.page.url, url);
    assert.equal(typeof body.page.fetchedAt, 'number');
    assert.deepEqual(
      body.page.blocks.map((block: { type: string }) => block.type),
      ['heading', 'paragraph', 'list']
    );
    assert.equal(body.page.blocks[0].text, '概要');
    assert.ok(body.page.charCount > 0);

    const second = await app.inject({ method: 'GET', url: `/api/web/page?url=${encodeURIComponent(url)}` });
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().page.fetchedAt, body.page.fetchedAt);
    assert.equal(calls, 1, '同一 URL 第二次请求应命中缓存');
  } finally {
    await app.close();
  }
});

test('GET /api/web/page：上游 500 返回 502 HTTP_ERROR', async () => {
  const fetchImpl = (async () => new Response('boom', { status: 500, headers: { 'content-type': 'text/html' } })) as typeof fetch;
  const app = await buildApp(fetchImpl);
  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/web/page?url=${encodeURIComponent('https://down.example.com/page')}`
    });
    assert.equal(response.statusCode, 502);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.code, 'HTTP_ERROR');
    assert.equal(typeof body.message, 'string');
    assert.ok(body.message.length > 0);
  } finally {
    await app.close();
  }
});

test('GET /api/web/page：缺少 url 返回 400，内网地址返回 403', async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return htmlResponse('<html><body><p>不应抓取</p></body></html>');
  }) as typeof fetch;
  const app = await buildApp(fetchImpl);
  try {
    const missing = await app.inject({ method: 'GET', url: '/api/web/page' });
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().code, 'INVALID_URL');

    const blocked = await app.inject({
      method: 'GET',
      url: `/api/web/page?url=${encodeURIComponent('http://127.0.0.1/admin')}`
    });
    assert.equal(blocked.statusCode, 403);
    assert.equal(blocked.json().code, 'BLOCKED_HOST');
    assert.equal(calls, 0);
  } finally {
    await app.close();
  }
});
