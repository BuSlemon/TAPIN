/* 词表页（P-03）：进度 / 词性筛选与分页加载，行点击进入词条详情。 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type {
  LibraryDictCard,
  LibraryEntryRow,
  LibraryFilterId,
  LibraryWordList
} from '../../application/contracts/library';
import { PageState } from '../components/PageState';
import { JlptMaterialPanel } from '../components/dictionary/JlptMaterialPanel';
import { useToast } from '../components/overlays/OverlayHost';
import {
  BackButton,
  Button,
  ChipGroup,
  EmptyState,
  Meter,
  PageHead
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

const PAGE = 80;

const STATE_LABEL: Record<string, string> = {
  new: '未学',
  learning: '学习中',
  mastered: '已掌握'
};

function EntryRow({ row }: { row: LibraryEntryRow }) {
  return (
    <li>
      <Link
        className="lib-word"
        data-state={row.state}
        data-hidden={row.hidden ? 'true' : undefined}
        to={`/word/${encodeURIComponent(row.id)}`}
      >
        <span className="lib-word__main">
          <span className="lib-word__top">
            <span className="lib-word__spelling">{row.spelling}</span>
            {row.starred && <span className="lib-word__star" aria-label="重点">★</span>}
            <span className="lib-word__state">{STATE_LABEL[row.state] || row.state}</span>
          </span>
          {(row.kana || row.romaji) && (
            <span className="lib-word__reading">
              {row.kana}
              {row.kana && row.romaji ? ' · ' : ''}
              {row.romaji}
            </span>
          )}
          <span className="lib-word__def">{row.def || '暂无释义'}</span>
        </span>
        <span className="lib-word__tags">
          {row.pos && <span className="badge">{row.pos}</span>}
          {row.level && <span className="badge">{row.level}</span>}
          {row.hidden && <span className="badge badge--warn">隐藏</span>}
        </span>
      </Link>
    </li>
  );
}

/* 词书头部计划操作：读取该语言计划，只切换词书并同步全局当前语言。 */
function PlanAction({ dict }: { dict: LibraryDictCard }) {
  const { services } = useServices();
  const toast = useToast();
  const [planDictId, setPlanDictId] = useState('');
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving'>('loading');

  useEffect(() => {
    let active = true;
    setPhase('loading');
    services.plan
      .view(dict.lang)
      .then(unwrap)
      .then(
        (view) => {
          if (!active) return;
          setPlanDictId(view.plan.dictId);
          setPhase('ready');
        },
        () => {
          if (!active) return;
          setPlanDictId('');
          setPhase('ready');
        }
      );
    return () => {
      active = false;
    };
  }, [services, dict.lang]);

  async function apply() {
    if (phase !== 'ready') return;
    setPhase('saving');
    /* 计划是否已设置成功：切换语言失败时如实告知，并保留已设置的计划状态。 */
    let planSaved = false;
    try {
      unwrap(await services.plan.setDict(dict.lang, dict.id));
      planSaved = true;
      setPlanDictId(dict.id);
      unwrap(await services.library.setActiveLang(dict.lang));
      toast(`已将「${dict.name}」设为当前计划`);
    } catch (err) {
      const message = err instanceof Error ? err.message : '设置当前计划失败';
      toast(planSaved ? `已设为计划，但切换语言失败：${message}` : message, 'error');
    } finally {
      setPhase('ready');
    }
  }

  if (phase === 'loading') {
    return (
      <div className="lib-summary__plan">
        <span className="panel__note">正在读取当前计划…</span>
      </div>
    );
  }

  const current = planDictId === dict.id;
  return (
    <div className="lib-summary__plan">
      {current ? (
        <span className="lib-tag lib-tag--ok">当前计划</span>
      ) : (
        <Button
          size="sm"
          variant="primary"
          loading={phase === 'saving'}
          disabled={dict.total <= 0}
          onClick={apply}
        >
          设为当前计划
        </Button>
      )}
      {!current && dict.total <= 0 ? (
        <span className="panel__note">该词书暂无词条，暂不能设为当前计划。</span>
      ) : null}
    </div>
  );
}

function WordList({ dictId }: { dictId: string }) {
  const { services } = useServices();
  const toast = useToast();
  const [filter, setFilter] = useState<LibraryFilterId>('all');
  const [pos, setPos] = useState('');
  const [data, setData] = useState<LibraryWordList | null>(null);
  const [rows, setRows] = useState<LibraryEntryRow[]>([]);
  const [phase, setPhase] = useState<'loading' | 'error' | 'ready'>('loading');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [moreLoading, setMoreLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setPhase('loading');
    services.library
      .dictWords({ dictId, filter, pos: pos || undefined, limit: PAGE })
      .then(unwrap)
      .then(
        (result) => {
          if (!active) return;
          setData(result);
          setRows(result.rows);
          setPhase('ready');
        },
        (err: unknown) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : String(err));
          setPhase('error');
        }
      );
    return () => {
      active = false;
    };
  }, [services, dictId, filter, pos, tick]);

  useEffect(() => {
    if (!data || !pos) return;
    if (data.posOptions.some((option) => option.id === pos)) return;
    setPos('');
  }, [data, pos]);

  async function loadMore() {
    if (!data || !data.hasMore || moreLoading) return;
    setMoreLoading(true);
    try {
      const next = unwrap(
        await services.library.dictWords({
          dictId,
          filter,
          pos: pos || undefined,
          offset: data.nextOffset,
          limit: PAGE
        })
      );
      setRows((previous) => [...previous, ...next.rows]);
      setData(next);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载更多失败', 'error');
    } finally {
      setMoreLoading(false);
    }
  }

  if (phase === 'error') {
    return (
      <section className="panel panel--error">
        <p className="state-line">读取失败：{error}</p>
        <Button onClick={() => setTick((value) => value + 1)}>重试</Button>
      </section>
    );
  }

  if (phase === 'loading' || !data) {
    return (
      <section className="panel panel--muted">
        <p className="state-line">正在读取词表…</p>
      </section>
    );
  }

  if (!data.dict) {
    return (
      <EmptyState
        title="词书不存在"
        hint={`没有找到编号为「${dictId}」的词书。`}
        action={<Button onClick={() => setTick((value) => value + 1)}>重新读取</Button>}
      />
    );
  }

  const jlptLevel =
    data.dict.id.startsWith('jlpt-') && /^N[1-5]$/.test(data.dict.level) ? data.dict.level : '';

  return (
    <>
      <section className="panel lib-summary">
        <div className="lib-summary__top">
          <div>
            <p className="lib-summary__name">{data.dict.name}</p>
            <p className="panel__note">
              {data.dict.kind}
              {data.dict.level ? ` · ${data.dict.level}` : ''} · 共 {data.dict.total} 词 · 已学{' '}
              {data.dict.learned} · 掌握 {data.dict.mastered}
            </p>
          </div>
          <span className="lib-summary__rate">{data.dict.rate}%</span>
        </div>
        <Meter value={data.dict.rate} max={100} tone="cyan" />
        <PlanAction dict={data.dict} />
      </section>

      {jlptLevel ? <JlptMaterialPanel level={jlptLevel} /> : null}

      <ChipGroup
        className="lib-filters"
        options={data.filters.map((option) => ({
          id: option.id,
          label: option.label,
          count: option.count
        }))}
        value={filter}
        onChange={(next) => {
          setPos('');
          setFilter(next as LibraryFilterId);
        }}
        ariaLabel="按学习进度筛选"
      />

      {data.posOptions.length > 0 && (
        <ChipGroup
          className="lib-pos"
          options={[
            { id: '', label: '全部词性' },
            ...data.posOptions.map((option) => ({
              id: option.id,
              label: option.label,
              count: option.count
            }))
          ]}
          value={pos}
          onChange={setPos}
          ariaLabel="按词性筛选"
        />
      )}

      {rows.length === 0 ? (
        <EmptyState
          title="该筛选下没有词条"
          hint="换一个进度或词性条件试试。"
        />
      ) : (
        <>
          <ul className="lib-word-list">
            {rows.map((row) => <EntryRow key={row.id} row={row} />)}
          </ul>
          <div className="lib-more">
            <span className="lib-more__count">
              已显示 {rows.length} / {data.total}
            </span>
            {data.hasMore ? (
              <Button size="sm" onClick={loadMore} loading={moreLoading}>
                加载更多
              </Button>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}

export function DictWordsPage() {
  const { dictId = '' } = useParams<{ dictId: string }>();
  const { services } = useServices();
  const { state, reload } = useAsync(async () => {
    const { lang } = unwrap(await services.library.activeLang());
    const dicts = unwrap(await services.library.dicts(lang));
    return { dict: dicts.find((item) => item.id === dictId) ?? null };
  });

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          back={<BackButton to="/dictionary" label="词书" />}
          title={state.status === 'ready' ? state.data.dict?.name || '词表' : '词表'}
          desc={
            state.status === 'ready' && state.data.dict
              ? `${state.data.dict.kind}${state.data.dict.level ? ` · ${state.data.dict.level}` : ''} · 共 ${state.data.dict.total} 词`
              : undefined
          }
        />
      }
    >
      <PageState state={state} onRetry={reload} loadingText="正在读取词书信息…">
        {() => <WordList key={dictId} dictId={dictId} />}
      </PageState>
    </PageShell>
  );
}
