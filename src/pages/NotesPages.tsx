import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle } from '../components/ui';
import { loadDictionary, posLabel, type DictEntry } from '../lib/dict';
import { supabase } from '../lib/supabase';
import { ensureReviewItem } from '../lib/study';
import { errorMessage, formatDate, relativeTime } from '../lib/utils';

type Note = {
  id: string;
  entry_key: string | null;
  title: string;
  body_text: string;
  tags: string[];
  pinned: boolean;
  updated_at: string;
  created_at: string;
};

type NoteDraft = {
  id: string | null;
  entry_key: string;
  title: string;
  body_text: string;
  tags: string;
  pinned: boolean;
};

function emptyDraft(entryKey = ''): NoteDraft {
  return { id: null, entry_key: entryKey, title: '', body_text: '', tags: '', pinned: false };
}

function parseTags(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[,，、\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ).slice(0, 20);
}

export function NotesPage() {
  const [params] = useSearchParams();
  const [notes, setNotes] = useState<Note[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dictEntries, setDictEntries] = useState<DictEntry[]>([]);
  const prefilled = useRef(false);

  async function load() {
    const { data, error: queryError } = await supabase
      .from('notes')
      .select('id,entry_key,title,body_text,tags,pinned,updated_at,created_at')
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false });
    if (queryError) throw queryError;
    setNotes((data ?? []) as Note[]);
    return (data ?? []) as Note[];
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [, dict] = await Promise.all([load(), loadDictionary()]);
        if (active) setDictEntries(dict.entries);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (loading || prefilled.current) return;
    prefilled.current = true;
    const noteId = params.get('note');
    const entryKey = params.get('entry') ?? '';
    if (noteId) {
      const found = notes.find((note) => note.id === noteId);
      if (found) {
        setDraft({
          id: found.id,
          entry_key: found.entry_key ?? '',
          title: found.title,
          body_text: found.body_text,
          tags: found.tags.join(', '),
          pinned: found.pinned,
        });
        return;
      }
    }
    if (entryKey) {
      const entry = dictEntries.find((item) => item.id === entryKey) ?? null;
      setDraft({ ...emptyDraft(entryKey), title: entry ? `关于「${entry.term}」` : '' });
    }
  }, [dictEntries, loading, notes, params]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((note) =>
      `${note.title} ${note.body_text} ${note.tags.join(' ')}`.toLowerCase().includes(q),
    );
  }, [notes, search]);

  function open(note: Note) {
    setDraft({
      id: note.id,
      entry_key: note.entry_key ?? '',
      title: note.title,
      body_text: note.body_text,
      tags: note.tags.join(', '),
      pinned: note.pinned,
    });
    setMessage('');
    setError('');
  }

  async function save() {
    if (!draft) return;
    if (!draft.title.trim() && !draft.body_text.trim()) {
      setError('标题和正文至少填写一项');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        entry_key: draft.entry_key || null,
        title: draft.title.trim().slice(0, 200),
        body_text: draft.body_text,
        body: {
          type: 'doc',
          content: draft.body_text
            .split(/\r?\n/)
            .filter(Boolean)
            .map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
        },
        tags: parseTags(draft.tags),
        pinned: draft.pinned,
        updated_at: new Date().toISOString(),
      };
      if (draft.id) {
        const { error: updateError } = await supabase.from('notes').update(payload).eq('id', draft.id);
        if (updateError) throw updateError;
        setMessage('笔记已保存');
      } else {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error('未登录');
        const { error: insertError } = await supabase.from('notes').insert({ ...payload, user_id: userData.user.id });
        if (insertError) throw insertError;
        setMessage('笔记已创建');
      }
      const updated = await load();
      if (!draft.id && draft.entry_key) {
        const created = updated.find((note) => note.entry_key === draft.entry_key && note.title === payload.title);
        if (created) setDraft({ ...draft, id: created.id });
      }
      setDraft(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(note: Note) {
    if (!window.confirm(`删除笔记「${note.title || '无标题'}」？此操作不可撤销。`)) return;
    setError('');
    try {
      const { error: deleteError } = await supabase.from('notes').delete().eq('id', note.id);
      if (deleteError) throw deleteError;
      if (draft?.id === note.id) setDraft(null);
      await load();
      setMessage('笔记已删除');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Page>
      <PageTitle
        title="笔记"
        sub="记录语法、例句和易错点，可与词条关联。"
        action={
          <button className="btn btn-primary btn-sm" type="button" onClick={() => setDraft(emptyDraft())}>
            新建笔记
          </button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

      <div className="notes-layout">
        <section className="card card-flush notes-list">
          <div className="notes-search">
            <input
              className="input"
              placeholder="搜索标题、正文或标签"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {loading ? (
            <div className="empty">
              <div className="spinner" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty">
              <div className="card-title">暂无笔记</div>
              <div className="small">点击右上角新建，或从词条页写笔记。</div>
            </div>
          ) : (
            <ul className="note-items">
              {filtered.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    className={`note-item${draft?.id === note.id ? ' active' : ''}`}
                    onClick={() => open(note)}
                  >
                    <div className="row">
                      {note.pinned ? <span className="pin">置顶</span> : null}
                      <span className="note-title">{note.title || '无标题笔记'}</span>
                      <span className="spacer" />
                      <span className="tiny muted">{relativeTime(note.updated_at)}</span>
                    </div>
                    <div className="note-preview">{note.body_text.slice(0, 60) || '空白笔记'}</div>
                    <div className="row tiny muted">
                      {note.entry_key ? <span className="badge">{note.entry_key}</span> : null}
                      {note.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="tag">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card notes-editor">
          {draft ? (
            <div className="stack-sm">
              <div className="row">
                <h2 className="card-title">{draft.id ? '编辑笔记' : '新建笔记'}</h2>
                <span className="spacer" />
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDraft(null)}>
                  关闭
                </button>
              </div>
              <label className="label">
                标题
                <input
                  className="input"
                  maxLength={200}
                  placeholder="例如：に 和 で 的区别"
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </label>
              <label className="label">
                正文
                <textarea
                  className="input textarea"
                  rows={12}
                  placeholder="写下你的理解、例句或易错点…"
                  value={draft.body_text}
                  onChange={(event) => setDraft({ ...draft, body_text: event.target.value })}
                />
              </label>
              <div className="grid-2">
                <label className="label">
                  关联词条 ID（可选）
                  <input
                    className="input"
                    placeholder="tapin-0001"
                    value={draft.entry_key}
                    onChange={(event) => setDraft({ ...draft, entry_key: event.target.value })}
                  />
                </label>
                <label className="label">
                  标签（逗号分隔）
                  <input
                    className="input"
                    placeholder="语法, 助词"
                    value={draft.tags}
                    onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
                  />
                </label>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={draft.pinned}
                  onChange={(event) => setDraft({ ...draft, pinned: event.target.checked })}
                />
                置顶这条笔记
              </label>
              <div className="row">
                <button className="btn btn-primary" type="button" onClick={() => void save()} disabled={busy}>
                  {busy ? '保存中…' : '保存笔记'}
                </button>
                {draft.id ? (
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={() => {
                      const note = notes.find((item) => item.id === draft.id);
                      if (note) void remove(note);
                    }}
                  >
                    删除
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="empty notes-empty">
              <div className="empty-icon">记</div>
              <div className="card-title">选择一条笔记开始编辑</div>
              <div className="small muted">或者新建一条空白笔记。</div>
              <button className="btn btn-sm" type="button" onClick={() => setDraft(emptyDraft())}>
                新建笔记
              </button>
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}

export function CustomPage() {
  const [entries, setEntries] = useState<CustomEntry[]>([]);
  const [editing, setEditing] = useState<CustomEntry | null>(null);
  const [form, setForm] = useState({ term: '', reading: '', meaning: '', pos: '', tags: '', example_jp: '', example_zh: '' });
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const { data, error: queryError } = await supabase
      .from('custom_entries')
      .select('*')
      .order('created_at', { ascending: false });
    if (queryError) throw queryError;
    setEntries((data ?? []) as CustomEntry[]);
  }

  useEffect(() => {
    let active = true;
    load()
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  function startCreate() {
    setEditing(null);
    setForm({ term: '', reading: '', meaning: '', pos: '', tags: '', example_jp: '', example_zh: '' });
    setShowForm(true);
    setMessage('');
    setError('');
  }

  function startEdit(entry: CustomEntry) {
    setEditing(entry);
    const example = entry.examples[0];
    setForm({
      term: entry.term,
      reading: entry.reading,
      meaning: entry.meaning,
      pos: entry.pos,
      tags: entry.tags.join(', '),
      example_jp: example?.jp ?? '',
      example_zh: example?.zh ?? '',
    });
    setShowForm(true);
    setMessage('');
    setError('');
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.term.trim()) {
      setError('请填写词条');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const examples = form.example_jp.trim() ? [{ jp: form.example_jp.trim(), zh: form.example_zh.trim() }] : [];
      const payload = {
        term: form.term.trim(),
        reading: form.reading.trim(),
        meaning: form.meaning.trim(),
        pos: form.pos.trim(),
        tags: parseTags(form.tags),
        examples,
        updated_at: new Date().toISOString(),
      };
      if (editing) {
        const { error: updateError } = await supabase.from('custom_entries').update(payload).eq('id', editing.id);
        if (updateError) throw updateError;
        setMessage('自定义词已更新');
      } else {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error('未登录');
        const { error: insertError } = await supabase.from('custom_entries').insert({ ...payload, user_id: userData.user.id });
        if (insertError) throw insertError;
        setMessage('自定义词已创建');
      }
      setShowForm(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: CustomEntry) {
    if (!window.confirm(`删除自定义词「${entry.term}」？`)) return;
    try {
      const { error: deleteError } = await supabase.from('custom_entries').delete().eq('id', entry.id);
      if (deleteError) throw deleteError;
      await load();
      setMessage('已删除');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Page>
      <PageTitle
        title="自定义词"
        sub="把辞书之外的词收进自己的词库，支持标签与例句。"
        action={
          <button className="btn btn-primary btn-sm" type="button" onClick={startCreate}>
            新增自定义词
          </button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

      {showForm ? (
        <form className="card stack" onSubmit={save}>
          <div className="row">
            <h2 className="card-title">{editing ? '编辑自定义词' : '新增自定义词'}</h2>
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShowForm(false)}>
              取消
            </button>
          </div>
          <div className="grid-2">
            <label className="label">
              词条 *
              <input className="input" value={form.term} onChange={(event) => setForm({ ...form, term: event.target.value })} />
            </label>
            <label className="label">
              读音
              <input className="input" value={form.reading} onChange={(event) => setForm({ ...form, reading: event.target.value })} />
            </label>
          </div>
          <label className="label">
            释义
            <input className="input" value={form.meaning} onChange={(event) => setForm({ ...form, meaning: event.target.value })} />
          </label>
          <div className="grid-2">
            <label className="label">
              词性
              <input className="input" placeholder="名词 / 动词…" value={form.pos} onChange={(event) => setForm({ ...form, pos: event.target.value })} />
            </label>
            <label className="label">
              标签（逗号分隔）
              <input className="input" value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} />
            </label>
          </div>
          <div className="grid-2">
            <label className="label">
              例句（日语）
              <input className="input" value={form.example_jp} onChange={(event) => setForm({ ...form, example_jp: event.target.value })} />
            </label>
            <label className="label">
              例句（中文）
              <input className="input" value={form.example_zh} onChange={(event) => setForm({ ...form, example_zh: event.target.value })} />
            </label>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </button>
        </form>
      ) : null}

      {loading ? (
        <div className="center-screen">
          <div className="spinner" />
        </div>
      ) : entries.length === 0 ? (
        <div className="card empty">
          <div className="card-title">还没有自定义词</div>
          <div className="small muted">遇到辞书没有收录的词，就把它加进来。</div>
          <button className="btn btn-sm" type="button" onClick={startCreate}>
            新增第一个
          </button>
        </div>
      ) : (
        <section className="card card-flush">
          <ul className="custom-list">
            {entries.map((entry) => (
              <li key={entry.id} className="custom-row">
                <Link to={`/extras/${entry.id}`} className="custom-main">
                  <div className="row">
                    <span className="jp custom-term">{entry.term}</span>
                    <span className="small muted">{entry.reading}</span>
                    {entry.pos ? <span className="badge">{posLabel(entry.pos)}</span> : null}
                  </div>
                  <div className="small">{entry.meaning || '暂无释义'}</div>
                  {entry.tags.length ? (
                    <div className="row tiny muted">
                      {entry.tags.map((tag) => (
                        <span key={tag} className="tag">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </Link>
                <div className="row">
                  <button className="btn btn-sm" type="button" onClick={() => startEdit(entry)}>
                    编辑
                  </button>
                  <button className="btn btn-sm btn-danger" type="button" onClick={() => void remove(entry)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

type CustomEntry = {
  id: string;
  term: string;
  reading: string;
  meaning: string;
  pos: string;
  tags: string[];
  examples: { jp: string; zh: string }[];
  created_at: string;
  updated_at: string;
};

export function CustomDetailPage() {
  const { id } = useParams();
  const [entry, setEntry] = useState<CustomEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!id) return;
    (async () => {
      const { data, error: queryError } = await supabase.from('custom_entries').select('*').eq('id', id).maybeSingle();
      if (queryError) {
        if (active) setError(errorMessage(queryError));
      } else if (active) {
        setEntry((data as CustomEntry | null) ?? null);
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [id]);

  async function addToStudy() {
    if (!entry) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const pseudo: DictEntry = {
        id: `custom-${entry.id}`,
        term: entry.term,
        reading: entry.reading,
        romaji: '',
        pos: entry.pos || '自定义',
        level: '自定义',
        meanings: entry.meaning ? entry.meaning.split(/[;；,，]/).map((item) => item.trim()).filter(Boolean) : ['（自定义词）'],
        examples: entry.examples,
      };
      await ensureReviewItem(pseudo);
      setMessage('已加入学习队列。');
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
        <PageTitle title="自定义词" action={<Link className="btn btn-sm" to="/custom">返回</Link>} />
        <div className="card empty">
          <div className="card-title">未找到自定义词</div>
          <Link className="btn btn-sm" to="/custom">
            查看全部
          </Link>
        </div>
      </Page>
    );
  }

  return (
    <Page narrow>
      <PageTitle title="自定义词详情" action={<Link className="btn btn-sm" to="/custom">返回自定义词</Link>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      <section className="card word-card">
        <div className="row">
          <span className="badge badge-brand">自定义</span>
          {entry.pos ? <span className="badge">{posLabel(entry.pos)}</span> : null}
          <span className="spacer" />
          <span className="tiny muted">创建于 {formatDate(entry.created_at)}</span>
        </div>
        <div className="word-head">
          <div className="word-term">{entry.term}</div>
          {entry.reading ? <div className="word-reading">{entry.reading}</div> : null}
          <div className="word-meaning">{entry.meaning || '暂无释义'}</div>
        </div>
        {entry.examples.length ? (
          <div className="example-box">
            {entry.examples.map((example) => (
              <div key={example.jp} className="example-item">
                <div className="jp">{example.jp}</div>
                <div className="small muted">{example.zh}</div>
              </div>
            ))}
          </div>
        ) : null}
        {entry.tags.length ? (
          <div className="row wrap">
            {entry.tags.map((tag) => (
              <span key={tag} className="tag">
                #{tag}
              </span>
            ))}
          </div>
        ) : null}
        <div className="row wrap">
          <button className="btn btn-primary" type="button" onClick={() => void addToStudy()} disabled={busy}>
            加入学习
          </button>
          <Link className="btn" to="/custom">
            编辑或删除
          </Link>
        </div>
      </section>
    </Page>
  );
}

export function HiddenPage() {
  const [rows, setRows] = useState<{ entry_key: string; created_at: string }[]>([]);
  const [entries, setEntries] = useState<DictEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const [hiddenResult, dict] = await Promise.all([
      supabase.from('hidden_entries').select('entry_key,created_at').order('created_at', { ascending: false }),
      loadDictionary(),
    ]);
    if (hiddenResult.error) throw hiddenResult.error;
    setRows((hiddenResult.data ?? []) as never);
    setEntries(dict.entries);
  }

  useEffect(() => {
    let active = true;
    load()
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  async function unhide(entryKey: string) {
    setError('');
    try {
      const { error: deleteError } = await supabase.from('hidden_entries').delete().eq('entry_key', entryKey);
      if (deleteError) throw deleteError;
      setRows((prev) => prev.filter((row) => row.entry_key !== entryKey));
      setMessage('已取消隐藏，该词可以重新进入学习队列。');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Page narrow>
      <PageTitle title="隐藏词条" sub="隐藏的词不会进入新学队列，已有复习安排仍会跳过它。" action={<Link className="btn btn-sm" to="/custom">自定义词</Link>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      {loading ? (
        <div className="center-screen">
          <div className="spinner" />
        </div>
      ) : rows.length === 0 ? (
        <div className="card empty">
          <div className="card-title">没有隐藏的词条</div>
          <div className="small muted">在词条详情可以隐藏不想学的词。</div>
          <Link className="btn btn-sm" to="/dictionary">
            浏览辞书
          </Link>
        </div>
      ) : (
        <section className="card card-flush">
          <ul className="compact-list">
            {rows.map((row) => {
              const entry = entries.find((item) => item.id === row.entry_key);
              return (
                <li key={row.entry_key} className="list-row">
                  <div className="stack-sm" style={{ gap: 2 }}>
                    <span className="jp">{entry?.term ?? row.entry_key}</span>
                    <span className="tiny muted">{entry?.reading ?? formatDate(row.created_at)}</span>
                  </div>
                  <span className="spacer" />
                  <span className="small muted">{entry?.meanings.slice(0, 2).join('；')}</span>
                  <button className="btn btn-sm" type="button" onClick={() => void unhide(row.entry_key)}>
                    取消隐藏
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Page>
  );
}
