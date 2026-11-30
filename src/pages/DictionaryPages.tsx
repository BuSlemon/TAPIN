import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle } from '../components/ui';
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
      <PageTitle
        title="辞书"
        sub={dict ? `${dict.title} · ${dict.entries.length} 词 · v${dict.version}` : '正在加载辞书…'}
        action={
          <Link className="btn btn-sm" to="/dictionary/tapin-core-ja-zh">
            数据集信息
          </Link>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}

      <section className="card">
        <div className="search-box">
          <span className="search-icon" aria-hidden>
            ⌕
          </span>
          <input
            className="input search-input"
            placeholder="搜索日语、假名、罗马音或中文释义…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(40);
            }}
          />
          {query ? (
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setQuery('')}>
              清空
            </button>
          ) : null}
        </div>
        <div className="filter-row">
          <button type="button" className={`chip${level === '' ? ' on' : ''}`} onClick={() => { setLevel(''); setLimit(40); }}>
            全部等级
          </button>
          {levels.map((item) => (
            <button key={item} type="button" className={`chip${level === item ? ' on' : ''}`} onClick={() => { setLevel(item); setLimit(40); }}>
              {item}
            </button>
          ))}
        </div>
        <div className="filter-row">
          <button type="button" className={`chip${pos === '' ? ' on' : ''}`} onClick={() => { setPos(''); setLimit(40); }}>
            全部词性
          </button>
          {positions.slice(0, 8).map(([item, count]) => (
            <button key={item} type="button" className={`chip${pos === item ? ' on' : ''}`} onClick={() => { setPos(item); setLimit(40); }}>
              {posLabel(item)} {count}
            </button>
          ))}
        </div>
        <div className="small muted">
          共 {totalMatched} 条结果{query ? `，匹配“${query}”` : ''}
        </div>
      </section>

      {dict && results.length === 0 ? (
        <div className="card empty">
          <div className="card-title">没有找到匹配词条</div>
          <div className="small">试试更短的关键词，或切换等级与词性筛选。</div>
        </div>
      ) : null}

      <section className="card card-flush">
        <ul className="dict-list">
          {results.map((entry) => (
            <li key={entry.id}>
              <Link to={`/word/${entry.id}`} className="dict-row">
                <div className="dict-main">
                  <div className="dict-term-line">
                    <span className="jp dict-term">{entry.term}</span>
                    <span className="small muted">{entry.reading}</span>
                    <span className="tiny muted">{entry.romaji}</span>
                  </div>
                  <div className="small dict-meaning">{entry.meanings.join('；')}</div>
                </div>
                <div className="dict-meta">
                  <span className="badge">{entry.level}</span>
                  <span className="badge">{posLabel(entry.pos)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {results.length < totalMatched ? (
        <button className="btn btn-block" type="button" onClick={() => setLimit((prev) => prev + 40)}>
          加载更多（已显示 {results.length} / {totalMatched}）
        </button>
      ) : null}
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
  const [versions, setVersions] = useState<{ id: string; version: string; entry_count: number; status: string; released_at: string | null }[]>([]);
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
    <Page narrow>
      <PageTitle title="数据集信息" sub="辞书内容以版本化数据集发布，前端按校验和核验一致性。" action={<Link className="btn btn-sm" to="/dictionary">返回辞书</Link>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!dataset ? (
        <div className="card empty">
          <div className="card-title">未找到数据集</div>
          <div className="small muted">数据集 {id} 不存在或尚未发布。</div>
        </div>
      ) : (
        <>
          <section className="card">
            <div className="row">
              <div>
                <h2 className="card-title">{dataset.title}</h2>
                <div className="small muted">{dataset.description}</div>
              </div>
              <span className="spacer" />
              <span className={`badge ${dataset.status === 'published' ? 'badge-success' : 'badge-warn'}`}>{dataset.status === 'published' ? '已发布' : dataset.status}</span>
            </div>
            <dl className="kv-list">
              <div>
                <dt>数据集 ID</dt>
                <dd className="mono">{dataset.id}</dd>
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
                <dd className="mono break">{dataset.checksum ?? '未登记'}</dd>
              </div>
            </dl>
            <button className="btn" type="button" onClick={() => void runCheck()} disabled={checking}>
              {checking ? '核验中…' : '核验本地辞书校验和'}
            </button>
            {check ? (
              <Notice tone={check.match ? 'success' : 'warning'}>
                {check.match ? '校验通过：本地辞书与数据库登记版本一致。' : `校验未通过：本地 ${check.computed.slice(0, 12)}…，登记 ${check.expected?.slice(0, 12) ?? '无'}`}
              </Notice>
            ) : null}
          </section>

          <section className="card">
            <h2 className="card-title">词条分布</h2>
            <div className="level-bars">
              {levelCounts.map(([level, count]) => (
                <div key={level} className="level-bar">
                  <span className="badge">{level}</span>
                  <div className="level-bar-track">
                    <div className="level-bar-fill" style={{ width: `${Math.round((count / (dict?.entries.length ?? 1)) * 100)}%` }} />
                  </div>
                  <span className="small muted">{count}</span>
                </div>
              ))}
            </div>
            <div className="small muted">许可证：{dict?.license ?? '—'} · 生成时间：{dict ? formatDate(dict.generated_at) : '—'}</div>
          </section>

          <section className="card">
            <h2 className="card-title">版本历史</h2>
            {versions.length === 0 ? (
              <div className="small muted">暂无版本记录</div>
            ) : (
              <ul className="compact-list">
                {versions.map((version) => (
                  <li key={version.id} className="list-row">
                    <span>v{version.version}</span>
                    <span className="small muted">{version.entry_count} 词</span>
                    <span className="spacer" />
                    <span className="tiny muted">{version.released_at ? relativeTime(version.released_at) : '未发布'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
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
          meanings: custom.meaning ? custom.meaning.split(/[;；,，]/).map((item) => item.trim()).filter(Boolean) : ['（自定义词）'],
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
      supabase.from('notes').select('id,title,body_text,updated_at').eq('entry_key', wordId).order('updated_at', { ascending: false }).limit(5),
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
      <Page narrow>
        <div className="center-screen">
          <div className="spinner" />
        </div>
      </Page>
    );
  }

  if (!entry) {
    return (
      <Page narrow>
        <PageTitle title="词条详情" action={<Link className="btn btn-sm" to="/dictionary">返回辞书</Link>} />
        <div className="card empty">
          <div className="card-title">没有找到该词条</div>
          <div className="small muted">它可能已从辞书中移除，或链接有误。</div>
          <div className="row">
            <Link className="btn btn-sm" to="/dictionary">
              浏览辞书
            </Link>
            <Link className="btn btn-sm" to="/custom">
              查看自定义词
            </Link>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page narrow>
      <PageTitle title="词条详情" action={<Link className="btn btn-sm" to="/dictionary">返回辞书</Link>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      {params.get('added') ? <Notice tone="info">已从自定义词同步。</Notice> : null}

      <section className="card word-card">
        <div className="row">
          <span className="badge badge-brand">{entry.level}</span>
          <span className="badge">{posLabel(entry.pos)}</span>
          {hidden ? <span className="badge badge-warn">已隐藏</span> : null}
          {reviewItem ? <span className="badge badge-success">学习中</span> : null}
          <span className="spacer" />
          <span className="tiny muted mono">{entry.id}</span>
        </div>
        <div className="word-head">
          <div className="word-term">{entry.term}</div>
          <div className="word-reading">
            {entry.reading} · {entry.romaji}
          </div>
          <div className="word-meaning">{entry.meanings.join('；')}</div>
        </div>

        {entry.examples?.length ? (
          <div className="example-box">
            {entry.examples.map((example) => (
              <div key={example.jp} className="example-item">
                <div className="jp">{example.jp}</div>
                <div className="small muted">{example.zh}</div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="row wrap">
          <button className="btn btn-primary" type="button" onClick={() => void addToStudy()} disabled={busy}>
            {reviewItem ? (reviewItem.reps > 0 ? '已在学习计划' : '已加入队列') : '加入学习'}
          </button>
          <Link className="btn" to={`/notes?entry=${entry.id}`}>
            写笔记
          </Link>
          <button className="btn" type="button" onClick={() => void toggleHidden()} disabled={busy}>
            {hidden ? '取消隐藏' : '隐藏此词'}
          </button>
        </div>

        {reviewItem ? (
          <div className="review-meta">
            <span>状态：{reviewItem.state}</span>
            <span>间隔：{reviewItem.stability < 1 ? `${Math.round(reviewItem.stability * 24)} 小时` : `${Math.round(reviewItem.stability)} 天`}</span>
            <span>下次复习：{formatDate(reviewItem.due_at, true)}</span>
            <span>已复习 {reviewItem.reps} 次</span>
          </div>
        ) : null}
      </section>

      <section className="card">
        <div className="row">
          <h2 className="card-title">相关笔记</h2>
          <span className="spacer" />
          <Link className="small link" to={`/notes?entry=${entry.id}`}>
            新建
          </Link>
        </div>
        {notes.length === 0 ? (
          <div className="empty empty-compact">
            <div className="small muted">还没有关于这个词的笔记。</div>
          </div>
        ) : (
          <ul className="compact-list">
            {notes.map((note) => (
              <li key={note.id}>
                <Link to={`/notes?note=${note.id}`} className="list-row">
                  <div className="stack-sm" style={{ gap: 2 }}>
                    <span>{note.title || '无标题笔记'}</span>
                    <span className="tiny muted">{note.body_text.slice(0, 48)}</span>
                  </div>
                  <span className="spacer" />
                  <span className="tiny muted">{relativeTime(note.updated_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {related.length ? (
        <section className="card">
          <h2 className="card-title">同等级词条</h2>
          <div className="related-grid">
            {related.map((item) => (
              <Link key={item.id} to={`/word/${item.id}`} className="related-item">
                <span className="jp">{item.term}</span>
                <span className="tiny muted">{item.reading}</span>
                <span className="tiny muted">{item.meanings[0]}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </Page>
  );
}
