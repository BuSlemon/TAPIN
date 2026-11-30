import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Icon,
  Inline,
  List,
  ListRow,
  Meter,
  Notice,
  Page,
  PageHeader,
  Section,
  Spinner,
  Stack,
  TextInput,
} from '../ui';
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

export function DictionaryPage() {
  const [dict, setDict] = useState<DictFile | null>(null);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [pos, setPos] = useState('');
  const [limit, setLimit] = useState(40);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadDictionary()
      .then((data) => active && setDict(data))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  const levels = useMemo(() => {
    const available = new Set((dict?.entries ?? []).map((entry) => entry.level));
    return LEVELS.filter((item) => available.has(item));
  }, [dict]);

  const positions = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of dict?.entries ?? []) map.set(entry.pos, (map.get(entry.pos) ?? 0) + 1);
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [dict]);

  const results = useMemo(() => {
    if (!dict) return [];
    return searchEntries(dict.entries, query, { level, pos, limit });
  }, [dict, level, limit, pos, query]);

  const totalMatched = useMemo(() => {
    if (!dict) return 0;
    return searchEntries(dict.entries, query, { level, pos, limit: dict.entries.length }).length;
  }, [dict, level, pos, query]);

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          eyebrow="DICTIONARY"
          title="辞书"
          description={dict ? `${dict.title} · ${dict.entries.length} 词 · v${dict.version}` : '正在加载辞书…'}
          actions={
            <ButtonLink to="/dictionary/tapin-core-ja-zh" size="sm">
              数据集信息
            </ButtonLink>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Card>
          <Stack gap="md">
            <div className="tp-search">
              <Icon name="search" size={18} />
              <TextInput
                aria-label="搜索词条"
                placeholder="搜索日语、假名、罗马音或中文释义…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(40);
                }}
              />
              {query ? (
                <Button variant="ghost" size="sm" onClick={() => setQuery('')}>
                  清空
                </Button>
              ) : null}
            </div>
            <div className="tp-tag-row">
              <button
                type="button"
                className={`tp-tag${level === '' ? ' is-active' : ''}`}
                onClick={() => {
                  setLevel('');
                  setLimit(40);
                }}
              >
                全部等级
              </button>
              {levels.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`tp-tag${level === item ? ' is-active' : ''}`}
                  onClick={() => {
                    setLevel(item);
                    setLimit(40);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="tp-tag-row">
              <button
                type="button"
                className={`tp-tag${pos === '' ? ' is-active' : ''}`}
                onClick={() => {
                  setPos('');
                  setLimit(40);
                }}
              >
                全部词性
              </button>
              {positions.slice(0, 8).map(([item, count]) => (
                <button
                  key={item}
                  type="button"
                  className={`tp-tag${pos === item ? ' is-active' : ''}`}
                  onClick={() => {
                    setPos(item);
                    setLimit(40);
                  }}
                >
                  {posLabel(item)} {count}
                </button>
              ))}
            </div>
            <div className="tp-small tp-muted">
              共 {totalMatched} 条结果{query ? `，匹配“${query}”` : ''}
            </div>
          </Stack>
        </Card>

        {!dict ? (
          <div style={{ display: 'grid', placeItems: 'center', minHeight: 160 }}>
            <Spinner label="加载辞书" />
          </div>
        ) : results.length === 0 ? (
          <EmptyState
            title="没有找到匹配词条"
            hint="试试更短的关键词，或切换等级与词性筛选。"
            icon="search"
            action={
              <Button
                size="sm"
                onClick={() => {
                  setQuery('');
                  setLevel('');
                  setPos('');
                }}
              >
                清除筛选
              </Button>
            }
          />
        ) : (
          <div className="tp-word-grid">
            {results.map((entry) => (
              <Link key={entry.id} to={`/word/${entry.id}`} className="tp-word-card">
                <div className="tp-word-card__head">
                  <span className="tp-word-card__term">{entry.term}</span>
                  <span className="tp-word-card__reading">{entry.reading}</span>
                </div>
                <div className="tp-word-card__meaning">{entry.meanings.join('；')}</div>
                <div className="tp-word-card__foot">
                  <Inline gap="xs">
                    <Badge>{entry.level}</Badge>
                    <Badge>{posLabel(entry.pos)}</Badge>
                  </Inline>
                  <Icon name="arrow" size={14} />
                </div>
              </Link>
            ))}
          </div>
        )}

        {results.length < totalMatched ? (
          <Button block onClick={() => setLimit((prev) => prev + 40)}>
            加载更多（已显示 {results.length} / {totalMatched}）
          </Button>
        ) : null}
      </Stack>
    </Page>
  );
}

export function DictionaryDetailPage() {
  const { dictId } = useParams();
  const [dataset, setDataset] = useState<{
    id: string;
    title: string;
    description: string;
    version: string;
    checksum: string | null;
    entry_count: number;
    status: string;
    published_at: string | null;
    updated_at: string;
  } | null>(null);
  const [dict, setDict] = useState<DictFile | null>(null);
  const [versions, setVersions] = useState<
    { id: string; version: string; entry_count: number; status: string; released_at: string | null }[]
  >([]);
  const [check, setCheck] = useState<{ computed: string; expected: string | null; match: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const id = dictId ?? 'tapin-core-ja-zh';

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [dataResult, versionResult, data] = await Promise.all([
          supabase.from('content_datasets').select('*').eq('id', id).maybeSingle(),
          supabase
            .from('content_versions')
            .select('id,version,entry_count,status,released_at')
            .eq('dataset_id', id)
            .order('released_at', { ascending: false }),
          loadDictionary(),
        ]);
        if (dataResult.error) throw dataResult.error;
        if (!active) return;
        setDataset((dataResult.data as never) ?? null);
        setVersions((versionResult.data ?? []) as never);
        setDict(data);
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

  const levelCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of dict?.entries ?? []) map.set(entry.level, (map.get(entry.level) ?? 0) + 1);
    return Array.from(map.entries()).sort();
  }, [dict]);

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader
          eyebrow="CONTENT DATASET"
          title="数据集信息"
          description="辞书内容以版本化数据集发布，前端按校验和核验一致性。"
          actions={
            <ButtonLink to="/dictionary" size="sm">
              返回辞书
            </ButtonLink>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}

        {!dataset ? (
          <EmptyState title="未找到数据集" hint={`数据集 ${id} 不存在或尚未发布。`} icon="layers" />
        ) : (
          <>
            <Section
              title={dataset.title}
              meta={dataset.description}
              action={
                <Badge tone={dataset.status === 'published' ? 'success' : 'warning'}>
                  {dataset.status === 'published' ? '已发布' : dataset.status}
                </Badge>
              }
            >
              <dl className="tp-kv">
                <dt>数据集 ID</dt>
                <dd>{dataset.id}</dd>
                <dt>当前版本</dt>
                <dd>{dataset.version}</dd>
                <dt>词条数量</dt>
                <dd>{dataset.entry_count}</dd>
                <dt>发布时间</dt>
                <dd>{dataset.published_at ? formatDate(dataset.published_at, true) : '—'}</dd>
                <dt>校验和</dt>
                <dd style={{ wordBreak: 'break-all' }}>{dataset.checksum ?? '未登记'}</dd>
              </dl>
              <div style={{ marginTop: 18 }}>
                <Button onClick={() => void runCheck()} disabled={checking}>
                  {checking ? '核验中…' : '核验本地辞书校验和'}
                </Button>
              </div>
              {check ? (
                <div style={{ marginTop: 12 }}>
                  <Notice tone={check.match ? 'success' : 'warning'}>
                    {check.match
                      ? '校验通过：本地辞书与数据库登记版本一致。'
                      : `校验未通过：本地 ${check.computed.slice(0, 12)}…，登记 ${check.expected?.slice(0, 12) ?? '无'}`}
                  </Notice>
                </div>
              ) : null}
            </Section>

            <Section title="词条分布" meta="按 JLPT 等级统计">
              <Stack gap="sm">
                {levelCounts.map(([level, count]) => (
                  <Meter
                    key={level}
                    label={level}
                    value={count}
                    max={dict?.entries.length ?? 1}
                    hint={`${count} 词`}
                    tone="brand"
                  />
                ))}
              </Stack>
              <p className="tp-small tp-muted" style={{ marginTop: 14 }}>
                许可证：{dict?.license ?? '—'} · 生成时间：{dict ? formatDate(dict.generated_at) : '—'}
              </p>
            </Section>

            <Section title="版本历史">
              {versions.length === 0 ? (
                <p className="tp-small tp-muted">暂无版本记录。</p>
              ) : (
                <List>
                  {versions.map((version) => (
                    <ListRow
                      key={version.id}
                      title={`v${version.version}`}
                      meta={`${version.entry_count} 词`}
                      trail={version.released_at ? relativeTime(version.released_at) : '未发布'}
                    />
                  ))}
                </List>
              )}
            </Section>
          </>
        )}
      </Stack>
    </Page>
  );
}

type NoteRow = { id: string; title: string; body_text: string; updated_at: string };

export function WordPage() {
  const { wordId } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [entry, setEntry] = useState<DictEntry | null>(null);
  const [related, setRelated] = useState<DictEntry[]>([]);
  const [reviewItem, setReviewItem] = useState<ReviewItem | null>(null);
  const [hidden, setHidden] = useState(false);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!wordId) return;
    const dict = await loadDictionary();
    let found = dict.entries.find((item) => item.id === wordId) ?? null;
    if (!found && wordId.startsWith('custom-')) {
      const { data } = await supabase.from('custom_entries').select('*').eq('id', wordId.slice(7)).maybeSingle();
      if (data) {
        const custom = data as { term: string; reading: string; meaning: string; pos: string; examples: DictEntry['examples'] };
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
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordId]);

  async function addToStudy() {
    if (!entry) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const item = await ensureReviewItem(entry);
      setReviewItem(item);
      setMessage(item.reps > 0 ? '这个词已经在学习计划中。' : '已加入学习队列，下次学习时会遇到它。');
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
    setMessage('');
    try {
      if (hidden) {
        const { error: deleteError } = await supabase.from('hidden_entries').delete().eq('entry_key', entry.id);
        if (deleteError) throw deleteError;
        setHidden(false);
        setMessage('已取消隐藏。');
      } else {
        const { error: insertError } = await supabase.from('hidden_entries').insert({ user_id: user.id, entry_key: entry.id });
        if (insertError) throw insertError;
        setHidden(true);
        setMessage('已隐藏，该词不会出现在新学队列。');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Page width="narrow">
        <div style={{ display: 'grid', placeItems: 'center', minHeight: 320 }}>
          <Spinner label="加载词条" />
        </div>
      </Page>
    );
  }

  if (!entry) {
    return (
      <Page width="narrow">
        <Stack gap="lg">
          <PageHeader eyebrow="WORD" title="词条详情" actions={<ButtonLink to="/dictionary" size="sm">返回辞书</ButtonLink>} />
          <EmptyState
            title="没有找到该词条"
            hint="它可能已从辞书中移除，或链接有误。"
            icon="book"
            action={
              <Inline gap="sm">
                <ButtonLink to="/dictionary" variant="primary" size="sm">
                  浏览辞书
                </ButtonLink>
                <ButtonLink to="/custom" size="sm">
                  查看自定义词
                </ButtonLink>
              </Inline>
            }
          />
        </Stack>
      </Page>
    );
  }

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader
          eyebrow="WORD DETAIL"
          title="词条详情"
          description={entry.id}
          actions={
            <ButtonLink to="/dictionary" size="sm">
              返回辞书
            </ButtonLink>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}
        {params.get('added') ? <Notice tone="info">已从自定义词同步。</Notice> : null}

        <div className="tp-word-detail">
          <Stack gap="md">
            <section className="tp-word-hero">
              <div className="tp-word-hero__term">{entry.term}</div>
              <div className="tp-word-hero__reading">
                {entry.reading}
                {entry.romaji ? ` · ${entry.romaji}` : ''}
              </div>
              <div className="tp-word-hero__badges">
                <Badge tone="brand">{entry.level}</Badge>
                <Badge>{posLabel(entry.pos)}</Badge>
                {hidden ? <Badge tone="warning">已隐藏</Badge> : null}
                {reviewItem ? <Badge tone="success">学习中</Badge> : null}
              </div>

              <div className="tp-def-list" style={{ marginTop: 20 }}>
                {entry.meanings.map((meaning) => (
                  <div key={meaning} className="tp-def-item">
                    <div className="tp-def-item__text">{meaning}</div>
                  </div>
                ))}
              </div>

              {entry.examples?.length ? (
                <div style={{ marginTop: 20 }}>
                  {entry.examples.map((example) => (
                    <div key={example.jp} className="tp-example">
                      <div className="tp-example__ja">{example.jp}</div>
                      <div className="tp-example__zh">{example.zh}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <Section
              title="相关笔记"
              meta="记录在这个词条下"
              action={
                <ButtonLink to={`/notes?entry=${entry.id}`} size="sm">
                  新建
                </ButtonLink>
              }
            >
              {notes.length === 0 ? (
                <p className="tp-small tp-muted">还没有关于这个词的笔记。</p>
              ) : (
                <List>
                  {notes.map((note) => (
                    <ListRow
                      key={note.id}
                      to={`/notes?note=${note.id}`}
                      title={note.title || '无标题笔记'}
                      meta={note.body_text.slice(0, 48)}
                      trail={relativeTime(note.updated_at)}
                    />
                  ))}
                </List>
              )}
            </Section>
          </Stack>

          <Stack gap="md">
            <Section title="学习状态">
              <Stack gap="sm">
                <Button variant="primary" block onClick={() => void addToStudy()} disabled={busy}>
                  {reviewItem ? (reviewItem.reps > 0 ? '已在学习计划' : '已加入队列') : '加入学习'}
                </Button>
                <ButtonLink to={`/notes?entry=${entry.id}`} block>
                  写笔记
                </ButtonLink>
                <Button variant="ghost" block onClick={() => void toggleHidden()} disabled={busy || !user}>
                  {hidden ? '取消隐藏' : '隐藏此词'}
                </Button>
              </Stack>

              {reviewItem ? (
                <div className="tp-meta-list" style={{ marginTop: 18 }}>
                  <div className="tp-meta-list__row">
                    <span className="tp-meta-list__label">状态</span>
                    <span className="tp-meta-list__value">{reviewItem.state}</span>
                  </div>
                  <div className="tp-meta-list__row">
                    <span className="tp-meta-list__label">间隔</span>
                    <span className="tp-meta-list__value">
                      {reviewItem.stability < 1
                        ? `${Math.round(reviewItem.stability * 24)} 小时`
                        : `${Math.round(reviewItem.stability)} 天`}
                    </span>
                  </div>
                  <div className="tp-meta-list__row">
                    <span className="tp-meta-list__label">下次复习</span>
                    <span className="tp-meta-list__value">{formatDate(reviewItem.due_at, true)}</span>
                  </div>
                  <div className="tp-meta-list__row">
                    <span className="tp-meta-list__label">已复习</span>
                    <span className="tp-meta-list__value">{reviewItem.reps} 次</span>
                  </div>
                </div>
              ) : (
                <p className="tp-small tp-muted" style={{ marginTop: 14 }}>
                  尚未加入学习队列。加入后会按记忆曲线安排复习。
                </p>
              )}
            </Section>
          </Stack>
        </div>

        {related.length ? (
          <Section title="同等级词条" meta={entry.level}>
            <div className="tp-word-grid">
              {related.map((item) => (
                <Link key={item.id} to={`/word/${item.id}`} className="tp-word-card">
                  <div className="tp-word-card__head">
                    <span className="tp-word-card__term">{item.term}</span>
                    <span className="tp-word-card__reading">{item.reading}</span>
                  </div>
                  <div className="tp-word-card__meaning">{item.meanings[0]}</div>
                </Link>
              ))}
            </div>
          </Section>
        ) : null}
      </Stack>
    </Page>
  );
}
