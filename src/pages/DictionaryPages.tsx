import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Badge,
  Button,
  Empty,
  Icon,
  Input,
  Logo,
  Notice,
  Spinner,
  cx,
  useToast,
} from '../ds';
import { useAuth } from '../lib/auth';
import {
  LEVELS,
  loadDictionary,
  posLabel,
  searchEntries,
  verifyChecksum,
  type DictEntry,
  type DictFile,
} from '../lib/dict';
import { supabase } from '../lib/supabase';
import { ensureReviewItem, type ReviewItem } from '../lib/study';
import { errorMessage, formatDate, relativeTime } from '../lib/utils';
import { useMotionPrefs } from '../motion';
import { dictionaryPreset } from '../motion/presets';
import '../styles/dictionary.css';

type DictMode = 'lookup' | 'translate' | 'ai' | 'manage';

type NoteRow = { id: string; title: string | null; body_text: string; updated_at: string };

const MODE_LABELS: Record<DictMode, string> = {
  lookup: '查词',
  translate: '翻译',
  ai: 'AI 联网查询',
  manage: '更换',
};

/* ------------------------------------------------------------------ */
/* 辞书浮层框架                                                        */
/* ------------------------------------------------------------------ */

function DictFrame({
  children,
  mode = 'lookup',
  onMode,
  plain = false,
  header,
  onClose,
}: {
  children: ReactNode;
  mode?: DictMode;
  onMode?: (mode: DictMode) => void;
  plain?: boolean;
  header?: ReactNode;
  onClose?: () => void;
}) {
  const { reduced } = useMotionPrefs();
  const navigate = useNavigate();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') (onClose ?? (() => navigate('/home')))();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, onClose]);

  return createPortal(
    <div className="dict-stage">
      <motion.div
        className="dict-backdrop"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduced ? 0 : 0.3 }}
      />
      <motion.section
        className="dict-window"
        aria-label="TAPIN 辞书"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.988 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.992 }}
        transition={{ duration: reduced ? 0.01 : dictionaryPreset.stage, ease: [0.22, 1, 0.36, 1] }}
      >
        <aside className="dict-brand">
          <div className="dict-brand__mark">
            <Logo size={72} />
            <div className="dict-brand__word">
              TAPIN
              <span>辞书</span>
            </div>
          </div>
          <div className="dict-brand__foot">
            <span className="dict-brand__hint">辞书与学习计划共用同一套词条状态。</span>
            <button
              type="button"
              className="dict-close"
              aria-label="关闭辞书"
              onClick={onClose ?? (() => navigate('/home'))}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </aside>

        <div className="dict-panel">
          {plain ? (
            <div className="dict-plainhead">{header}</div>
          ) : (
            <>
              <header className="dict-tabs">
                <button
                  type="button"
                  className={cx('dict-tab', mode !== 'manage' && 'is-active')}
                  onClick={() => onMode?.('lookup')}
                >
                  辞书查询
                </button>
                <button
                  type="button"
                  className={cx('dict-tab', mode === 'manage' && 'is-active')}
                  onClick={() => onMode?.('manage')}
                >
                  更换
                </button>
              </header>
              <div className="dict-modes" role="tablist" aria-label="查询方式">
                {(['lookup', 'translate', 'ai'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={mode === item}
                    className={cx('dict-mode', mode === item && 'is-active')}
                    onClick={() => onMode?.(item)}
                  >
                    {MODE_LABELS[item]}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="dict-body">{children}</div>
        </div>
      </motion.section>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* 数据集面板                                                          */
/* ------------------------------------------------------------------ */

type DatasetRow = {
  id: string;
  title: string;
  description: string;
  version: string;
  checksum: string | null;
  entry_count: number;
  status: string;
  published_at: string | null;
  updated_at: string;
};

function DatasetPanel({ id, levels }: { id: string; levels: { level: string; count: number }[] }) {
  const [dataset, setDataset] = useState<DatasetRow | null>(null);
  const [versions, setVersions] = useState<
    { id: string; version: string; entry_count: number; status: string; released_at: string | null }[]
  >([]);
  const [check, setCheck] = useState<{ computed: string; expected: string | null; match: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [dataResult, versionResult] = await Promise.all([
          supabase.from('content_datasets').select('*').eq('id', id).maybeSingle(),
          supabase
            .from('content_versions')
            .select('id,version,entry_count,status,released_at')
            .eq('dataset_id', id)
            .order('released_at', { ascending: false }),
        ]);
        if (dataResult.error) throw dataResult.error;
        if (!active) return;
        setDataset((dataResult.data as DatasetRow | null) ?? null);
        setVersions((versionResult.data ?? []) as never);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  async function runCheck() {
    setChecking(true);
    setError('');
    try {
      setCheck(await verifyChecksum());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="dict-dataset">
      {error ? <Notice tone="wrong">{error}</Notice> : null}
      {!dataset ? (
        <Empty title="未找到数据集" icon="book">
          {`数据集 ${id} 不存在或尚未发布。`}
        </Empty>
      ) : (
        <>
          <div className="dict-dataset__hero">
            <Badge tone={dataset.status === 'published' ? 'correct' : 'violet'}>
              {dataset.status === 'published' ? '已发布' : dataset.status}
            </Badge>
            <h2>{dataset.title}</h2>
            <p>{dataset.description}</p>
          </div>
          <dl className="dict-kv">
            <div>
              <dt>数据集 ID</dt>
              <dd>{dataset.id}</dd>
            </div>
            <div>
              <dt>当前版本</dt>
              <dd>{dataset.version}</dd>
            </div>
            <div>
              <dt>词条数量</dt>
              <dd>{dataset.entry_count}</dd>
            </div>
            <div>
              <dt>发布时间</dt>
              <dd>{dataset.published_at ? formatDate(dataset.published_at, true) : '—'}</dd>
            </div>
            <div>
              <dt>校验和</dt>
              <dd className="dict-kv__mono">{dataset.checksum ?? '—'}</dd>
            </div>
          </dl>

          <div className="dict-dataset__levels">
            {levels.map((item) => (
              <div key={item.level} className="dict-level">
                <span>{item.level}</span>
                <div className="dict-level__bar">
                  <motion.i
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(6, (item.count / Math.max(1, levels[0]?.count ?? 1)) * 100)}%` }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <b>{item.count}</b>
              </div>
            ))}
          </div>

          <div className="dict-dataset__check">
            <div>
              <strong>内容校验</strong>
              <p className="dict-muted">按本地词典的 SHA-256 与发布版本比对，确认前端内容一致。</p>
              {check ? (
                <p className={cx('dict-check', check.match ? 'is-ok' : 'is-bad')}>
                  <Icon name={check.match ? 'check-circle' : 'x-circle'} size={16} />
                  {check.match ? '校验通过' : '校验不一致'} · {check.computed.slice(0, 16)}…
                </p>
              ) : null}
            </div>
            <Button size="sm" loading={checking} onClick={() => void runCheck()}>
              运行校验
            </Button>
          </div>

          {versions.length ? (
            <div className="dict-versions">
              <h3>版本记录</h3>
              {versions.map((item) => (
                <div key={item.id} className="dict-version">
                  <span className="dict-version__tag">v{item.version}</span>
                  <span>{item.entry_count} 词</span>
                  <span className="dict-muted">{item.status}</span>
                  <span className="dict-muted">{item.released_at ? relativeTime(item.released_at) : '—'}</span>
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 辞书首页                                                            */
/* ------------------------------------------------------------------ */

export function DictionaryPage() {
  const [params, setParams] = useSearchParams();
  const [dict, setDict] = useState<DictFile | null>(null);
  const [mode, setMode] = useState<DictMode>('lookup');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [level, setLevel] = useState('');
  const [pos, setPos] = useState('');
  const [limit, setLimit] = useState(40);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    loadDictionary()
      .then((data) => active && setDict(data))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const next = params.get('q');
    if (next !== null) setQuery(next);
  }, [params]);

  const levels = useMemo(() => {
    const available = new Set((dict?.entries ?? []).map((entry) => entry.level));
    return LEVELS.filter((item) => available.has(item));
  }, [dict]);

  const positions = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of dict?.entries ?? []) map.set(entry.pos, (map.get(entry.pos) ?? 0) + 1);
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [dict]);

  const levelCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of dict?.entries ?? []) map.set(entry.level, (map.get(entry.level) ?? 0) + 1);
    return Array.from(map.entries())
      .sort()
      .map(([item, count]) => ({ level: item, count }));
  }, [dict]);

  const results = useMemo(() => {
    if (!dict) return [];
    return searchEntries(dict.entries, query, { level, pos, limit });
  }, [dict, level, limit, pos, query]);

  const totalMatched = useMemo(() => {
    if (!dict) return 0;
    return searchEntries(dict.entries, query, { level, pos, limit: dict.entries.length }).length;
  }, [dict, level, pos, query]);

  function changeMode(next: DictMode) {
    setMode(next);
    if (next === 'manage') {
      setParams((prev) => {
        const copy = new URLSearchParams(prev);
        copy.delete('q');
        return copy;
      });
    }
  }

  function resetFilters() {
    setQuery('');
    setLevel('');
    setPos('');
    setLimit(40);
    setParams({});
  }

  const placeholder =
    mode === 'translate'
      ? '输入中文释义，反查日语词条…'
      : mode === 'ai'
        ? '描述你要查的内容，例如：表示“虽然”的日语表达'
        : '搜索日语、假名、罗马音或中文释义…';

  return (
    <DictFrame mode={mode} onMode={changeMode}>
      {error ? <Notice tone="wrong">{error}</Notice> : null}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={mode}
          className="dict-pane"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {mode === 'manage' ? (
            <DatasetPanel id="tapin-core-ja-zh" levels={levelCounts} />
          ) : mode === 'ai' ? (
            <div className="dict-ai">
              <div className="dict-ai__badge">
                <Icon name="sparkle" size={18} />
                AI 联网查询
              </div>
              <h2>把不确定的查词交给 AI 助手</h2>
              <p>
                辞书负责确定性的词条与释义；遇到用法辨析、语境翻译或没有收录的表达时，带着你的问题进入 AI 对话。
                会话会沿用当前账号的 AI 配置。
              </p>
              <div className="dict-ai__form">
                <Input
                  value={query}
                  placeholder={placeholder}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && query.trim()) {
                      navigate(`/ai?q=${encodeURIComponent(query.trim())}`);
                    }
                  }}
                />
                <Button
                  variant="primary"
                  icon="sparkle"
                  disabled={!query.trim()}
                  onClick={() => navigate(`/ai?q=${encodeURIComponent(query.trim())}`)}
                >
                  询问 AI
                </Button>
              </div>
              <div className="dict-ai__hints">
                {['「は」和「が」的区别', '把这句话翻译成自然的日语', '帮我判断这个词的语感'].map((item) => (
                  <button key={item} type="button" onClick={() => setQuery(item)}>
                    {item}
                  </button>
                ))}
              </div>
              <p className="dict-muted">
                当前辞书：{dict ? `${dict.title} · ${dict.entries.length} 词 · v${dict.version}` : '加载中…'}
              </p>
            </div>
          ) : (
            <>
              <div className="dict-search">
                <Icon name="search" size={20} />
                <Input
                  aria-label="搜索词条"
                  placeholder={placeholder}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setLimit(40);
                  }}
                />
                {query ? (
                  <button type="button" className="dict-search__clear" aria-label="清空" onClick={() => setQuery('')}>
                    <Icon name="close" size={16} />
                  </button>
                ) : null}
              </div>

              <div className="dict-filters">
                <div className="dict-filterrow">
                  <span className="dict-filterrow__label">等级</span>
                  <button type="button" className={cx('dict-chip', !level && 'is-active')} onClick={() => setLevel('')}>
                    全部
                  </button>
                  {levels.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={cx('dict-chip', level === item && 'is-active')}
                      onClick={() => {
                        setLevel(item);
                        setLimit(40);
                      }}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="dict-filterrow">
                  <span className="dict-filterrow__label">词性</span>
                  <button type="button" className={cx('dict-chip', !pos && 'is-active')} onClick={() => setPos('')}>
                    全部
                  </button>
                  {positions.slice(0, 6).map(([item, count]) => (
                    <button
                      key={item}
                      type="button"
                      className={cx('dict-chip', pos === item && 'is-active')}
                      onClick={() => {
                        setPos(item);
                        setLimit(40);
                      }}
                    >
                      {posLabel(item)} {count}
                    </button>
                  ))}
                </div>
              </div>

              <div className="dict-summary">
                <span>
                  共 {totalMatched} 条{query ? `，匹配“${query}”` : ''}
                </span>
                {query || level || pos ? (
                  <button type="button" onClick={resetFilters}>
                    清除筛选
                  </button>
                ) : null}
              </div>

              {!dict ? (
                <div className="dict-loading">
                  <Spinner />
                  <span>加载辞书…</span>
                </div>
              ) : results.length === 0 ? (
                <Empty
                  title="没有找到匹配词条"
                  icon="search"
                  action={
                    <Button size="sm" onClick={resetFilters}>
                      清除筛选
                    </Button>
                  }
                >
                  试试更短的关键词，或切换等级与词性筛选。
                </Empty>
              ) : (
                <div className="dict-results">
                  {results.map((entry, index) => (
                    <motion.div
                      key={entry.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: Math.min(index, 14) * dictionaryPreset.resultStagger,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    >
                      <Link to={`/word/${entry.id}`} className="dict-row">
                        <div className="dict-row__main">
                          <div className="dict-row__term">
                            {entry.term}
                            <span>{entry.reading}</span>
                          </div>
                          <div className="dict-row__meaning">{entry.meanings.join('；')}</div>
                        </div>
                        <div className="dict-row__side">
                          <Badge>{entry.level}</Badge>
                          <span className="dict-muted">{posLabel(entry.pos)}</span>
                          <Icon name="chevron-right" size={16} />
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              )}

              {results.length < totalMatched ? (
                <Button block onClick={() => setLimit((prev) => prev + 40)}>
                  加载更多（{results.length} / {totalMatched}）
                </Button>
              ) : null}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </DictFrame>
  );
}

/* ------------------------------------------------------------------ */
/* 数据集页                                                            */
/* ------------------------------------------------------------------ */

export function DictionaryDetailPage() {
  const { dictId } = useParams();
  const navigate = useNavigate();
  const [dict, setDict] = useState<DictFile | null>(null);

  useEffect(() => {
    loadDictionary().then(setDict).catch(() => setDict(null));
  }, []);

  const levelCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of dict?.entries ?? []) map.set(entry.level, (map.get(entry.level) ?? 0) + 1);
    return Array.from(map.entries())
      .sort()
      .map(([item, count]) => ({ level: item, count }));
  }, [dict]);

  return (
    <DictFrame
      mode="manage"
      plain
      onClose={() => navigate('/dictionary')}
      header={
        <button type="button" className="dict-back" onClick={() => navigate('/dictionary')}>
          <Icon name="arrow-left" size={18} />
          返回辞书
        </button>
      }
    >
      <DatasetPanel id={dictId ?? 'tapin-core-ja-zh'} levels={levelCounts} />
    </DictFrame>
  );
}

/* ------------------------------------------------------------------ */
/* 词条详情                                                            */
/* ------------------------------------------------------------------ */

export function WordPage() {
  const { wordId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();
  const [entry, setEntry] = useState<DictEntry | null>(null);
  const [related, setRelated] = useState<DictEntry[]>([]);
  const [reviewItem, setReviewItem] = useState<ReviewItem | null>(null);
  const [hidden, setHidden] = useState(false);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!wordId) return;
    const dict = await loadDictionary();
    let found = dict.entries.find((item) => item.id === wordId) ?? null;
    if (!found && wordId.startsWith('custom-')) {
      const { data } = await supabase.from('custom_entries').select('*').eq('id', wordId.slice(7)).maybeSingle();
      if (data) {
        const custom = data as {
          term: string;
          reading: string;
          meaning: string;
          pos: string;
          examples: DictEntry['examples'];
        };
        found = {
          id: wordId,
          term: custom.term,
          reading: custom.reading,
          romaji: '',
          pos: custom.pos || '自定义',
          level: '自定义',
          meanings: custom.meaning
            ? custom.meaning
                .split(/[;；,，]/)
                .map((item) => item.trim())
                .filter(Boolean)
            : ['（自定义词）'],
          examples: custom.examples ?? [],
        };
      }
    }
    setEntry(found);
    if (found && !found.id.startsWith('custom-')) {
      setRelated(dict.entries.filter((item) => item.level === found!.level && item.id !== found!.id).slice(0, 6));
    } else {
      setRelated([]);
    }
    const [reviewResult, hiddenResult, noteResult] = await Promise.all([
      supabase.from('review_items').select('*').eq('entry_key', wordId).eq('direction', 'jp2zh').maybeSingle(),
      supabase.from('hidden_entries').select('entry_key').eq('entry_key', wordId).maybeSingle(),
      supabase
        .from('notes')
        .select('id,title,body_text,updated_at')
        .eq('entry_key', wordId)
        .order('updated_at', { ascending: false })
        .limit(5),
    ]);
    setReviewItem((reviewResult.data as ReviewItem | null) ?? null);
    setHidden(Boolean(hiddenResult.data));
    setNotes((noteResult.data ?? []) as NoteRow[]);
  }, [wordId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    load()
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [load]);

  async function addToStudy() {
    if (!entry) return;
    setBusy(true);
    setError('');
    try {
      const item = await ensureReviewItem(entry);
      setReviewItem(item);
      toast.push(item.reps > 0 ? '这个词已在学习计划中' : '已加入学习队列', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden() {
    if (!entry || !user) return;
    setBusy(true);
    setError('');
    try {
      if (hidden) {
        const { error: deleteError } = await supabase.from('hidden_entries').delete().eq('entry_key', entry.id);
        if (deleteError) throw deleteError;
        setHidden(false);
        toast.push('已取消隐藏', 'info');
      } else {
        const { error: insertError } = await supabase
          .from('hidden_entries')
          .insert({ user_id: user.id, entry_key: entry.id });
        if (insertError) throw insertError;
        setHidden(true);
        toast.push('已隐藏，该词不会出现在新学队列', 'info');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DictFrame
      plain
      onClose={() => navigate('/dictionary')}
      header={
        <button type="button" className="dict-back" onClick={() => navigate('/dictionary')}>
          <Icon name="arrow-left" size={18} />
          返回辞书
        </button>
      }
    >
      {loading ? (
        <div className="dict-loading">
          <Spinner />
          <span>加载词条…</span>
        </div>
      ) : !entry ? (
        <Empty
          title="没有找到该词条"
          icon="book"
          action={
            <div className="dict-empty-actions">
              <Button variant="primary" size="sm" onClick={() => navigate('/dictionary')}>
                浏览辞书
              </Button>
              <Button size="sm" onClick={() => navigate('/custom')}>
                查看自定义词
              </Button>
            </div>
          }
        >
          它可能已从辞书中移除，或链接有误。
        </Empty>
      ) : (
        <div className="word">
          {error ? <Notice tone="wrong">{error}</Notice> : null}
          {params.get('added') ? <Notice tone="info">已从自定义词同步。</Notice> : null}

          <section className="word-hero">
            <div className="word-hero__top">
              <div>
                <h1>{entry.term}</h1>
                <p>
                  {entry.reading}
                  {entry.romaji ? ` · ${entry.romaji}` : ''}
                </p>
              </div>
              <div className="word-hero__badges">
                <Badge tone="brand">{entry.level}</Badge>
                <Badge>{posLabel(entry.pos)}</Badge>
                {hidden ? <Badge tone="violet">已隐藏</Badge> : null}
                {reviewItem ? <Badge tone="correct">学习中</Badge> : null}
              </div>
            </div>

            <div className="word-defs">
              {entry.meanings.map((meaning) => (
                <div key={meaning} className="word-def">
                  {meaning}
                </div>
              ))}
            </div>

            {entry.examples?.length ? (
              <div className="word-examples">
                {entry.examples.map((example) => (
                  <div key={example.jp} className="word-example">
                    <div>{example.jp}</div>
                    <p>{example.zh}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <div className="word-actions">
            <Button variant="primary" block loading={busy} onClick={() => void addToStudy()}>
              {reviewItem ? (reviewItem.reps > 0 ? '已在学习计划' : '已加入队列') : '加入学习'}
            </Button>
            <Button block icon="edit" onClick={() => navigate(`/notes?entry=${entry.id}`)}>
              写笔记
            </Button>
            <Button block icon={hidden ? 'eye' : 'eye-off'} disabled={busy || !user} onClick={() => void toggleHidden()}>
              {hidden ? '取消隐藏' : '隐藏此词'}
            </Button>
          </div>

          <section className="word-section">
            <header>
              <h2>学习状态</h2>
              {reviewItem ? <Badge>{reviewItem.state}</Badge> : null}
            </header>
            {reviewItem ? (
              <dl className="word-meta">
                <div>
                  <dt>间隔</dt>
                  <dd>
                    {reviewItem.stability < 1
                      ? `${Math.round(reviewItem.stability * 24)} 小时`
                      : `${Math.round(reviewItem.stability)} 天`}
                  </dd>
                </div>
                <div>
                  <dt>下次复习</dt>
                  <dd>{formatDate(reviewItem.due_at, true)}</dd>
                </div>
                <div>
                  <dt>已复习</dt>
                  <dd>{reviewItem.reps} 次</dd>
                </div>
              </dl>
            ) : (
              <p className="dict-muted">尚未加入学习队列。加入后会按记忆曲线安排复习。</p>
            )}
          </section>

          <section className="word-section">
            <header>
              <h2>相关笔记</h2>
              <Button size="sm" onClick={() => navigate(`/notes?entry=${entry.id}`)}>
                新建
              </Button>
            </header>
            {notes.length === 0 ? (
              <p className="dict-muted">还没有关于这个词的笔记。</p>
            ) : (
              <div className="word-notes">
                {notes.map((note) => (
                  <Link key={note.id} to={`/notes?note=${note.id}`} className="word-note">
                    <div>
                      <strong>{note.title || '无标题笔记'}</strong>
                      <p>{note.body_text.slice(0, 48)}</p>
                    </div>
                    <span>{relativeTime(note.updated_at)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {related.length ? (
            <section className="word-section">
              <header>
                <h2>同等级词条</h2>
                <span className="dict-muted">{entry.level}</span>
              </header>
              <div className="word-related">
                {related.map((item) => (
                  <Link key={item.id} to={`/word/${item.id}`}>
                    <span>{item.term}</span>
                    <small>{item.meanings[0]}</small>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </DictFrame>
  );
}
