import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Grid,
  Inline,
  Notice,
  Page,
  PageHeader,
  Section,
  Spinner,
  Stack,
  Switch,
  TextArea,
  TextInput,
} from '../ui';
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
    return notes.filter((note) => `${note.title} ${note.body_text} ${note.tags.join(' ')}`.toLowerCase().includes(q));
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
      <Stack gap="lg">
        <PageHeader
          eyebrow="NOTES"
          title="笔记"
          description="记录语法、例句和易错点，可与词条关联。"
          actions={
            <Button variant="primary" size="sm" onClick={() => setDraft(emptyDraft())}>
              新建笔记
            </Button>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        <div className="tp-notes-layout">
          <Card padded={false}>
            <div style={{ padding: 14 }}>
              <TextInput
                aria-label="搜索笔记"
                placeholder="搜索标题、正文或标签"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {loading ? (
              <div style={{ display: 'grid', placeItems: 'center', padding: 32 }}>
                <Spinner label="加载笔记" />
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ padding: '8px 16px 18px' }}>
                <p className="tp-small tp-muted">
                  {search ? '没有匹配的笔记。' : '暂无笔记，点击右上角新建，或从词条页写笔记。'}
                </p>
              </div>
            ) : (
              <div className="tp-note-list" style={{ padding: '0 14px 14px' }}>
                {filtered.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    className={`tp-note-card${draft?.id === note.id ? ' is-active' : ''}`}
                    onClick={() => open(note)}
                  >
                    <div className="tp-note-card__title">
                      {note.pinned ? '置顶 · ' : ''}
                      {note.title || '无标题笔记'}
                    </div>
                    <div className="tp-note-card__excerpt">{note.body_text.slice(0, 60) || '空白笔记'}</div>
                    <div className="tp-note-card__meta">
                      <span>{relativeTime(note.updated_at)}</span>
                      {note.tags.slice(0, 3).map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card className="tp-note-editor">
            {draft ? (
              <Stack gap="md">
                <div className="tp-note-editor__toolbar">
                  <h2 className="tp-card-title">{draft.id ? '编辑笔记' : '新建笔记'}</h2>
                  <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                    关闭
                  </Button>
                </div>
                <Field label="标题" htmlFor="note-title">
                  <TextInput
                    id="note-title"
                    maxLength={200}
                    placeholder="例如：に 和 で 的区别"
                    value={draft.title}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  />
                </Field>
                <Field label="正文" htmlFor="note-body">
                  <TextArea
                    id="note-body"
                    rows={12}
                    placeholder="写下你的理解、例句或易错点…"
                    value={draft.body_text}
                    onChange={(event) => setDraft({ ...draft, body_text: event.target.value })}
                  />
                </Field>
                <Grid cols={2}>
                  <Field label="关联词条 ID" htmlFor="note-entry" hint="可选，例如 tapin-0001">
                    <TextInput
                      id="note-entry"
                      placeholder="tapin-0001"
                      value={draft.entry_key}
                      onChange={(event) => setDraft({ ...draft, entry_key: event.target.value })}
                    />
                  </Field>
                  <Field label="标签" htmlFor="note-tags" hint="用逗号分隔">
                    <TextInput
                      id="note-tags"
                      placeholder="语法, 助词"
                      value={draft.tags}
                      onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
                    />
                  </Field>
                </Grid>
                <Switch
                  checked={draft.pinned}
                  onChange={(checked) => setDraft({ ...draft, pinned: checked })}
                  label="置顶这条笔记"
                  description="置顶后会显示在笔记列表顶部"
                />
                <Inline gap="sm">
                  <Button variant="primary" onClick={() => void save()} disabled={busy}>
                    {busy ? '保存中…' : '保存笔记'}
                  </Button>
                  {draft.id ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        const note = notes.find((item) => item.id === draft.id);
                        if (note) void remove(note);
                      }}
                    >
                      删除
                    </Button>
                  ) : null}
                </Inline>
              </Stack>
            ) : (
              <EmptyState
                icon="note"
                title="选择一条笔记开始编辑"
                hint="或者新建一条空白笔记。"
                action={
                  <Button size="sm" onClick={() => setDraft(emptyDraft())}>
                    新建笔记
                  </Button>
                }
              />
            )}
          </Card>
        </div>
      </Stack>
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
      <Stack gap="lg">
        <PageHeader
          eyebrow="CUSTOM WORDS"
          title="自定义词"
          description="把辞书之外的词收进自己的词库，支持标签与例句。"
          actions={
            <Button variant="primary" size="sm" onClick={startCreate}>
              新增自定义词
            </Button>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        {showForm ? (
          <Section title={editing ? '编辑自定义词' : '新增自定义词'}>
            <form onSubmit={save}>
              <Stack gap="md">
                <Grid cols={2}>
                  <Field label="词条" htmlFor="custom-term" hint="必填">
                    <TextInput
                      id="custom-term"
                      value={form.term}
                      onChange={(event) => setForm({ ...form, term: event.target.value })}
                    />
                  </Field>
                  <Field label="读音" htmlFor="custom-reading">
                    <TextInput
                      id="custom-reading"
                      value={form.reading}
                      onChange={(event) => setForm({ ...form, reading: event.target.value })}
                    />
                  </Field>
                </Grid>
                <Field label="释义" htmlFor="custom-meaning">
                  <TextInput
                    id="custom-meaning"
                    value={form.meaning}
                    onChange={(event) => setForm({ ...form, meaning: event.target.value })}
                  />
                </Field>
                <Grid cols={2}>
                  <Field label="词性" htmlFor="custom-pos">
                    <TextInput
                      id="custom-pos"
                      placeholder="名词 / 动词…"
                      value={form.pos}
                      onChange={(event) => setForm({ ...form, pos: event.target.value })}
                    />
                  </Field>
                  <Field label="标签" htmlFor="custom-tags" hint="用逗号分隔">
                    <TextInput
                      id="custom-tags"
                      value={form.tags}
                      onChange={(event) => setForm({ ...form, tags: event.target.value })}
                    />
                  </Field>
                </Grid>
                <Grid cols={2}>
                  <Field label="例句（日语）" htmlFor="custom-example-jp">
                    <TextInput
                      id="custom-example-jp"
                      value={form.example_jp}
                      onChange={(event) => setForm({ ...form, example_jp: event.target.value })}
                    />
                  </Field>
                  <Field label="例句（中文）" htmlFor="custom-example-zh">
                    <TextInput
                      id="custom-example-zh"
                      value={form.example_zh}
                      onChange={(event) => setForm({ ...form, example_zh: event.target.value })}
                    />
                  </Field>
                </Grid>
                <Inline gap="sm">
                  <Button type="submit" variant="primary" disabled={busy}>
                    {busy ? '保存中…' : '保存'}
                  </Button>
                  <Button variant="ghost" onClick={() => setShowForm(false)}>
                    取消
                  </Button>
                </Inline>
              </Stack>
            </form>
          </Section>
        ) : null}

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', minHeight: 200 }}>
            <Spinner label="加载自定义词" />
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            title="还没有自定义词"
            hint="遇到辞书没有收录的词，就把它加进来。"
            icon="plus"
            action={
              <Button size="sm" onClick={startCreate}>
                新增第一个
              </Button>
            }
          />
        ) : (
          <Section title="我的词库" meta={`${entries.length} 个自定义词`}>
            <ul className="tp-list">
              {entries.map((entry) => (
                <li key={entry.id} className="tp-list-row">
                  <div className="tp-list-row__hit" style={{ cursor: 'default' }}>
                    <span className="tp-list-row__body">
                      <Link to={`/extras/${entry.id}`} className="tp-list-row__title">
                        {entry.term}
                        <span className="tp-small tp-muted" style={{ marginLeft: 8, fontWeight: 400 }}>
                          {entry.reading}
                        </span>
                      </Link>
                      <span className="tp-list-row__meta">{entry.meaning || '暂无释义'}</span>
                      {entry.tags.length ? (
                        <span className="tp-tag-row" style={{ marginTop: 6 }}>
                          {entry.tags.map((tag) => (
                            <span key={tag} className="tp-tag">
                              #{tag}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </span>
                    <span className="tp-list-row__trail">
                      <Inline gap="xs">
                        {entry.pos ? <Badge>{posLabel(entry.pos)}</Badge> : null}
                        <Button size="sm" onClick={() => startEdit(entry)}>
                          编辑
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void remove(entry)}>
                          删除
                        </Button>
                      </Inline>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </Stack>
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
      <Page width="narrow">
        <div style={{ display: 'grid', placeItems: 'center', minHeight: 300 }}>
          <Spinner label="加载自定义词" />
        </div>
      </Page>
    );
  }

  if (!entry) {
    return (
      <Page width="narrow">
        <Stack gap="lg">
          <PageHeader eyebrow="CUSTOM WORD" title="自定义词" actions={<ButtonLink to="/custom" size="sm">返回</ButtonLink>} />
          <EmptyState
            title="未找到自定义词"
            hint="它可能已被删除。"
            icon="book"
            action={
              <ButtonLink to="/custom" variant="primary" size="sm">
                查看全部
              </ButtonLink>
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
          eyebrow="CUSTOM WORD"
          title="自定义词详情"
          actions={
            <ButtonLink to="/custom" size="sm">
              返回自定义词
            </ButtonLink>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        <section className="tp-word-hero">
          <div className="tp-word-hero__term">{entry.term}</div>
          {entry.reading ? <div className="tp-word-hero__reading">{entry.reading}</div> : null}
          <div className="tp-word-hero__badges">
            <Badge tone="brand">自定义</Badge>
            {entry.pos ? <Badge>{posLabel(entry.pos)}</Badge> : null}
            <span className="tp-small tp-muted">创建于 {formatDate(entry.created_at)}</span>
          </div>

          <div className="tp-def-list" style={{ marginTop: 20 }}>
            <div className="tp-def-item">
              <div className="tp-def-item__text">{entry.meaning || '暂无释义'}</div>
            </div>
          </div>

          {entry.examples.length ? (
            <div style={{ marginTop: 18 }}>
              {entry.examples.map((example) => (
                <div key={example.jp} className="tp-example">
                  <div className="tp-example__ja">{example.jp}</div>
                  <div className="tp-example__zh">{example.zh}</div>
                </div>
              ))}
            </div>
          ) : null}

          {entry.tags.length ? (
            <div className="tp-tag-row" style={{ marginTop: 18 }}>
              {entry.tags.map((tag) => (
                <span key={tag} className="tp-tag">
                  #{tag}
                </span>
              ))}
            </div>
          ) : null}

          <div style={{ marginTop: 22 }}>
            <Inline gap="sm">
              <Button variant="primary" onClick={() => void addToStudy()} disabled={busy}>
                加入学习
              </Button>
              <ButtonLink to="/custom">编辑或删除</ButtonLink>
            </Inline>
          </div>
        </section>
      </Stack>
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
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader
          eyebrow="HIDDEN WORDS"
          title="隐藏词条"
          description="隐藏的词不会进入新学队列，已有复习安排仍会跳过它。"
          actions={
            <ButtonLink to="/custom" size="sm">
              自定义词
            </ButtonLink>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', minHeight: 200 }}>
            <Spinner label="加载隐藏词条" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="没有隐藏的词条"
            hint="在词条详情可以隐藏不想学的词。"
            icon="eyeOff"
            action={
              <ButtonLink to="/dictionary" variant="primary" size="sm">
                浏览辞书
              </ButtonLink>
            }
          />
        ) : (
          <Section title="已隐藏" meta={`${rows.length} 个词条`}>
            <ul className="tp-list">
              {rows.map((row) => {
                const entry = entries.find((item) => item.id === row.entry_key);
                return (
                  <li key={row.entry_key} className="tp-list-row">
                    <div className="tp-list-row__hit" style={{ cursor: 'default' }}>
                      <span className="tp-list-row__body">
                        <Link to={`/word/${row.entry_key}`} className="tp-list-row__title">
                          {entry?.term ?? row.entry_key}
                        </Link>
                        <span className="tp-list-row__meta">
                          {entry?.reading ?? formatDate(row.created_at)}
                          {entry ? ` · ${entry.meanings.slice(0, 2).join('；')}` : ''}
                        </span>
                      </span>
                      <span className="tp-list-row__trail">
                        <Button size="sm" onClick={() => void unhide(row.entry_key)}>
                          取消隐藏
                        </Button>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}
      </Stack>
    </Page>
  );
}
