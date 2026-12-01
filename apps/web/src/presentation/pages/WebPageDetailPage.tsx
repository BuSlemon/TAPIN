/* 来源详情页（/dictionary/web）：在应用内展示联网候选对应的来源网页正文。
 * 正文由服务端 /api/web/page 抓取并结构化，页面只读渲染，不跳转外部网站。
 */

import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import {
  WebPageError,
  type WebPageBlock,
  type WebPageDoc,
  type WebPageErrorCode
} from '../../application/contracts/dictionary';
import { PageState } from '../components/PageState';
import { BackButton, EmptyState, PageHead } from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';

type DetailState =
  | { status: 'loading' }
  | { status: 'ready'; data: WebPageDoc }
  | { status: 'error'; code: WebPageErrorCode | 'UNKNOWN'; message: string };

interface PageTarget {
  href: string;
  host: string;
}

/** 只接受 http(s) 绝对地址；与卡片生成链接时的校验保持一致。 */
function parseTarget(raw: string): PageTarget | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return { href: parsed.toString(), host: parsed.host };
  } catch {
    return null;
  }
}

function formatFetchedAt(value: number): string {
  if (!value) return '未知';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 按块渲染正文；连续 list 合并为同一个 ul/ol，其余块逐条渲染。 */
function WebPageBlocks({ blocks }: { blocks: WebPageBlock[] }) {
  const nodes: ReactNode[] = [];
  let items: string[] = [];
  let ordered = false;

  const flushList = () => {
    if (!items.length) return;
    const ListTag = ordered ? 'ol' : 'ul';
    nodes.push(
      <ListTag key={`list-${nodes.length}`} className="webpage-list">
        {items.map((text, index) => (
          <li key={`${index}-${text.slice(0, 12)}`}>{text}</li>
        ))}
      </ListTag>
    );
    items = [];
  };

  blocks.forEach((block, index) => {
    if (block.type === 'list') {
      if (items.length > 0 && ordered !== (block.ordered === true)) flushList();
      if (items.length === 0) ordered = block.ordered === true;
      items.push(block.text);
      return;
    }
    flushList();
    const key = `block-${index}`;
    if (block.type === 'heading') {
      const HeadingTag = (block.level ?? 2) <= 2 ? 'h3' : 'h4';
      nodes.push(
        <HeadingTag key={key} className="webpage-heading">
          {block.text}
        </HeadingTag>
      );
      return;
    }
    if (block.type === 'quote') {
      nodes.push(
        <blockquote key={key} className="webpage-quote">
          {block.text}
        </blockquote>
      );
      return;
    }
    if (block.type === 'code') {
      nodes.push(
        <pre key={key} className="webpage-code">
          <code>{block.text}</code>
        </pre>
      );
      return;
    }
    nodes.push(
      <p key={key} className="webpage-paragraph">
        {block.text}
      </p>
    );
  });
  flushList();

  return <div className="webpage-blocks">{nodes}</div>;
}

export function WebPageDetailPage() {
  const { services } = useServices();
  const [searchParams] = useSearchParams();
  const rawUrl = searchParams.get('url') || '';
  const titleHint = (searchParams.get('title') || '').trim();
  const target = parseTarget(rawUrl);
  const href = target?.href || '';
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!href) return;
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading' });
    services.dictionary
      .readWebPage({ url: href }, { signal: controller.signal })
      .then((data) => {
        if (active) setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        if (error instanceof WebPageError) {
          setState({ status: 'error', code: error.code, message: error.message });
        } else {
          setState({ status: 'error', code: 'UNKNOWN', message: '读取来源网页失败，请稍后重试。' });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [href, services, tick]);

  if (!target) {
    return (
      <PageShell
        skeleton="S1"
        head={
          <PageHead
            back={<BackButton to="/dictionary" label="返回词书" />}
            title="来源详情"
          />
        }
      >
        <section className="panel">
          <EmptyState
            title="来源链接无效"
            hint="缺少网址，或网址不是完整的 http(s) 链接；请返回词书重新选择候选。"
            action={<BackButton to="/dictionary" label="返回词书" />}
          />
        </section>
      </PageShell>
    );
  }

  const doc = state.status === 'ready' ? state.data : null;
  const headTitle = doc
    ? doc.title || doc.siteName || target.host
    : titleHint || '来源详情';

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          back={<BackButton to="/dictionary" label="返回词书" />}
          title={headTitle}
          desc="在应用内阅读来源网页正文，不会跳转外部网站。"
        />
      }
    >
      {state.status === 'error' ? (
        <section className="panel panel--error" data-code={state.code}>
          <p className="state-line">读取失败：{state.message}</p>
          <div className="webpage-error__actions">
            <button type="button" className="btn" onClick={() => setTick((value) => value + 1)}>
              重试
            </button>
            <a className="btn btn--ghost" href={target.href} target="_blank" rel="noreferrer">
              在浏览器打开原文
            </a>
          </div>
        </section>
      ) : (
        <PageState state={state} onRetry={() => setTick((value) => value + 1)} loadingText="正在读取来源网页…">
          {(page) => (
            <>
              <section className="panel webpage-meta" aria-label="来源信息">
                <dl className="webpage-meta__items">
                  <div className="webpage-meta__pair">
                    <dt>站点</dt>
                    <dd>{page.siteName || target.host}</dd>
                  </div>
                  <div className="webpage-meta__pair">
                    <dt>抓取时间</dt>
                    <dd>{formatFetchedAt(page.fetchedAt)}</dd>
                  </div>
                  <div className="webpage-meta__pair">
                    <dt>正文</dt>
                    <dd>{page.charCount} 字</dd>
                  </div>
                  {page.byline ? (
                    <div className="webpage-meta__pair">
                      <dt>作者</dt>
                      <dd>{page.byline}</dd>
                    </div>
                  ) : null}
                </dl>
                <a
                  className="webpage-meta__origin"
                  href={page.url || target.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  在浏览器打开原文
                </a>
                {page.truncated ? (
                  <p className="webpage-meta__notice">
                    正文较长，已截断展示；完整内容请在浏览器打开原文查看。
                  </p>
                ) : null}
              </section>
              <article className="panel webpage-article" lang={page.lang || undefined}>
                <WebPageBlocks blocks={page.blocks} />
              </article>
            </>
          )}
        </PageState>
      )}
    </PageShell>
  );
}
