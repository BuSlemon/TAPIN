import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Badge,
  Button,
  Empty,
  Field,
  Icon,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  Spinner,
  Textarea,
  cx,
  useConfirm,
  useToast,
} from '../ds';
import { useMotionPrefs } from '../motion';
import { du, ease, spring } from '../motion/tokens';
import { loadDictionary, posLabel, type DictEntry } from '../lib/dict';
import { supabase } from '../lib/supabase';
import { ensureReviewItem } from '../lib/study';
import { errorMessage, formatDate, relativeTime } from '../lib/utils';
import '../styles/notes.css';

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

type NoteFields = {
  id: string | null;
  entry_key: string;
  title: string;
  body_text: string;
  tags: string;
  pinned: boolean;
};

type NoteDraft = NoteFields & { baseline: string };

type NoteSort = 'updated' | 'created' | 'title';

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

function noteSignature(fields: NoteFields): string {
  return JSON.stringify([fields.entry_key, fields.title, fields.body_text, fields.tags, fields.pinned]);
}

function emptyDraft(entryKey = ''): NoteDraft {
  const fields: NoteFields = {
    id: null,
    entry_key: entryKey,
    title: '',
    body_text: '',
    tags: '',
    pinned: false,
  };
  return { ...fields, baseline: noteSignature(fields) };
}

function noteToDraft(note: Note): NoteDraft {
  const fields: NoteFields = {
    id: note.id,
    entry_key: note.entry_key ?? '',
    title: note.title,
    body_text: note.body_text,
    tags: note.tags.join(', '),
    pinned: note.pinned,
  };
  return { ...fields, baseline: noteSignature(fields) };
}

function draftHasContent(draft: NoteDraft): boolean {
  return Boolean(
    draft.title.trim() || draft.body_text.trim() || draft.entry_key.trim() || draft.tags.trim(),
  );
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

export function NotesPage() {
  const [params] = useSearchParams();
  const toast = useToast();
  const { confirm, confirmNode } = useConfirm();
  const { reduced } = useMotionPrefs();
  const mobile = useMediaQuery('(max-width: 900px)');

  const [notes, setNotes] = useState<Note[]>([]);
  const [dictEntries, setDictEntries] = useState<DictEntry[]>([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<NoteSort>('updated');
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const prefilled = useRef(false);

  const dirty = Boolean(draft && noteSignature(draft) !== draft.baseline);
  const linkedEntry = draft?.entry_key ? dictEntries.find((entry) => entry.id === draft.entry_key) : undefined;

  const fetchNotes = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('notes')
      .select('id,entry_key,title,body_text,tags,pinned,updated_at,created_at')
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false });
    if (queryError) throw queryError;
    return (data ?? []) as Note[];
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [list, dict] = await Promise.all([fetchNotes(), loadDictionary()]);
        if (!active) return;
        setNotes(list);
        setDictEntries(dict.entries);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchNotes]);

  useEffect(() => {
    if (loading || prefilled.current) return;
    prefilled.current = true;
    const noteId = params.get('note');
    const entryKey = params.get('entry') ?? '';
    if (noteId) {
      const found = notes.find((note) => note.id === noteId);
      if (found) {
        setDraft(noteToDraft(found));
        setView('detail');
        return;
      }
    }
    if (entryKey) {
      const entry = dictEntries.find((item) => item.id === entryKey) ?? null;
      setDraft({ ...emptyDraft(entryKey), title: entry ? `关于「${entry.term}」` : '' });
      setView('detail');
    }
  }, [dictEntries, loading, notes, params]);

  useEffect(() => {
    const pending = Boolean(draft && dirty && draftHasContent(draft));
    if (!pending) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [draft, dirty]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matched = query
      ? notes.filter((note) => `${note.title} ${note.body_text} ${note.tags.join(' ')}`.toLowerCase().includes(query))
      : notes.slice();
    matched.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sort === 'title') return (a.title || '无标题笔记').localeCompare(b.title || '无标题笔记', 'zh-Hans-CN');
      if (sort === 'created') return b.created_at.localeCompare(a.created_at);
      return b.updated_at.localeCompare(a.updated_at);
    });
    return matched;
  }, [notes, search, sort]);

  async function persist(target: NoteDraft): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setError('');
    try {
      const payload = {
        entry_key: target.entry_key.trim() || null,
        title: target.title.trim().slice(0, 200),
        body_text: target.body_text,
        body: {
          type: 'doc',
          content: target.body_text
            .split(/\r?\n/)
            .filter(Boolean)
            .map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
        },
        tags: parseTags(target.tags),
        pinned: target.pinned,
        updated_at: new Date().toISOString(),
      };

      let savedId = target.id;
      if (target.id) {
        const { error: updateError } = await supabase.from('notes').update(payload).eq('id', target.id);
        if (updateError) throw updateError;
      } else {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error('未登录');
        const { data: inserted, error: insertError } = await supabase
          .from('notes')
          .insert({ ...payload, user_id: userData.user.id })
          .select('id')
          .single();
        if (insertError) throw insertError;
        const created = inserted as { id: string } | null;
        if (!created) throw new Error('保存失败，请重试');
        savedId = created.id;
      }

      const list = await fetchNotes();
      setNotes(list);
      const fields: NoteFields = {
        id: savedId,
        entry_key: target.entry_key,
        title: target.title,
        body_text: target.body_text,
        tags: target.tags,
        pinned: target.pinned,
      };
      setDraft((prev) => (prev ? { ...prev, id: savedId, baseline: noteSignature(fields) } : prev));
      toast.push('已保存', 'correct');
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function selectNote(note: Note) {
    if (saving) return;
    if (draft?.id === note.id) {
      setView('detail');
      return;
    }
    setError('');
    if (draft && dirty && draftHasContent(draft)) {
      const ok = await persist(draft);
      if (!ok) return;
    }
    setDraft(noteToDraft(note));
    setView('detail');
  }

  async function startCreate() {
    if (saving) return;
    if (draft && dirty && draftHasContent(draft)) {
      const ok = await persist(draft);
      if (!ok) return;
    }
    setError('');
    setDraft(emptyDraft());
    setView('detail');
  }

  async function goList() {
    if (saving) return;
    if (draft && dirty && draftHasContent(draft)) {
      const ok = await persist(draft);
      if (!ok) return;
    }
    if (draft && !draft.id && !draftHasContent(draft)) setDraft(null);
    setView('list');
  }

  async function removeNote() {
    if (!draft?.id || saving) return;
    const noteId = draft.id;
    const ok = await confirm(`删除笔记「${draft.title.trim() || '无标题'}」？`, '删除后无法恢复。');
    if (!ok) return;
    setDeleting(noteId);
    setError('');
    try {
      const { error: deleteError } = await supabase.from('notes').delete().eq('id', noteId);
      if (deleteError) throw deleteError;
      setNotes((prev) => prev.filter((note) => note.id !== noteId));
      if (draft.id === noteId) setDraft(null);
      if (mobile) setView('list');
      toast.push('笔记已删除', 'info');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  const listPane = (
    <Panel className="notes-list">
      <div className="notes-list__head">
        <div className="notes-search">
          <Icon name="search" size={16} />
          <Input
            aria-label="搜索笔记"
            placeholder="搜索标题、正文或标签"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select
          aria-label="排序方式"
          value={sort}
          onChange={(event) => setSort(event.target.value as NoteSort)}
        >
          <option value="updated">最近更新</option>
          <option value="created">创建时间</option>
          <option value="title">标题</option>
        </Select>
      </div>
      <div className="notes-list__count">
        <span className="small muted">
          {search.trim() ? `匹配 ${filtered.length} / ${notes.length} 条` : `${notes.length} 条笔记`}
        </span>
        {dirty ? (
          <span className="notes-dirty">
            <span className="notes-dirty__dot" aria-hidden="true" />
            未保存
          </span>
        ) : null}
      </div>
      <div className="notes-list__scroll">
        {loading ? (
          <div className="notes-loading">
            <Spinner />
          </div>
        ) : filtered.length === 0 ? (
          search.trim() ? (
            <Empty
              icon="search"
              title="没有匹配的笔记"
              action={
                <Button size="sm" onClick={() => setSearch('')}>
                  清空搜索
                </Button>
              }
            >
              换个关键词试试。
            </Empty>
          ) : (
            <Empty
              icon="note"
              title="还没有笔记"
              action={
                <Button size="sm" variant="primary" onClick={() => void startCreate()}>
                  写第一条
                </Button>
              }
            >
              记录语法、例句或易错点。
            </Empty>
          )
        ) : (
          <ul className="notes-rows">
            <AnimatePresence initial={false}>
              {filtered.map((note) => {
                const active = draft?.id === note.id;
                return (
                  <motion.li
                    key={note.id}
                    layout={!reduced}
                    className="notes-row-item"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={reduced ? { duration: 0 } : spring.soft}
                  >
                    <button
                      type="button"
                      className={cx('notes-row', active && 'is-active')}
                      onClick={() => void selectNote(note)}
                      aria-current={active ? 'true' : undefined}
                    >
                      {active ? (
                        <motion.span
                          layoutId="notes-active-bar"
                          className="notes-row__bar"
                          transition={reduced ? { duration: 0 } : spring.soft}
                          aria-hidden="true"
                        />
                      ) : null}
                      {active && mobile ? (
                        <motion.span
                          layoutId="notes-mobile-surface"
                          className="notes-row__surface"
                          transition={reduced ? { duration: 0 } : spring.soft}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="notes-row__top">
                        <span className="notes-row__title">{note.title || '无标题笔记'}</span>
                        {note.pinned ? <Badge tone="brand">置顶</Badge> : null}
                      </span>
                      <span className="notes-row__excerpt">
                        {note.body_text.replace(/\s+/g, ' ').trim().slice(0, 64) || '空白笔记'}
                      </span>
                      <span className="notes-row__meta">
                        <span>{relativeTime(note.updated_at)}</span>
                        {note.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="notes-row__tag">
                            #{tag}
                          </span>
                        ))}
                      </span>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </Panel>
  );

  const editorState = saving
    ? '保存中…'
    : dirty
      ? draft?.id
        ? '未保存'
        : '新笔记 · 未保存'
      : draft?.id
        ? '已保存'
        : '新笔记';
  const currentSaved = draft?.id ? notes.find((note) => note.id === draft.id) : undefined;

  const detailPane = (
    <motion.div
      className="ds-panel notes-detail"
      layout={!reduced && !mobile}
      layoutId={mobile && draft ? 'notes-mobile-surface' : undefined}
      transition={reduced ? { duration: 0 } : spring.soft}
    >
      {loading ? (
        <div className="notes-loading notes-loading--detail">
          <Spinner />
        </div>
      ) : !draft ? (
        <Empty
          icon="note"
          title="选择一条笔记开始编辑"
          action={
            <Button size="sm" variant="primary" onClick={() => void startCreate()}>
              新建笔记
            </Button>
          }
        >
          或者直接写下新的想法。
        </Empty>
      ) : (
        <div className="notes-editor-stack">
          <AnimatePresence initial={false}>
            <motion.div
              key={draft.id ?? 'new-note'}
              className="notes-editor"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reduced ? { duration: 0 } : { duration: du.component, ease: ease.out }}
            >
              <header className="notes-editor__head">
                <div className="notes-editor__lead">
                  {mobile ? (
                    <IconButton icon="arrow-left" label="返回笔记列表" onClick={() => void goList()} />
                  ) : null}
                  <span className={cx('notes-editor__state', dirty && 'is-dirty')}>
                    {dirty ? <span className="notes-dirty__dot" aria-hidden="true" /> : null}
                    {editorState}
                  </span>
                </div>
                <span className="small muted">
                  {currentSaved ? `更新于 ${relativeTime(currentSaved.updated_at)}` : '尚未保存'}
                </span>
              </header>

              <Input
                className="notes-title"
                aria-label="笔记标题"
                placeholder="无标题笔记"
                maxLength={200}
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />

              <div className="notes-editor__meta">
                <label className="notes-pin">
                  <input
                    type="checkbox"
                    checked={draft.pinned}
                    onChange={(event) => setDraft({ ...draft, pinned: event.target.checked })}
                  />
                  置顶这条笔记
                </label>
                {linkedEntry ? (
                  <Link className="notes-entrylink" to={`/word/${linkedEntry.id}`}>
                    关联词条：{linkedEntry.term}
                  </Link>
                ) : draft.entry_key ? (
                  <span className="small muted">关联 ID：{draft.entry_key}</span>
                ) : null}
              </div>

              <Field label="正文" htmlFor="note-body" hint="支持换行，保存时会整理为段落。">
                <Textarea
                  id="note-body"
                  className="notes-body"
                  rows={12}
                  placeholder="写下你的理解、例句或易错点…"
                  value={draft.body_text}
                  onChange={(event) => setDraft({ ...draft, body_text: event.target.value })}
                />
              </Field>

              <div className="grid-2">
                <Field label="关联词条 ID" htmlFor="note-entry" hint="可选，例如 tapin-0001">
                  <Input
                    id="note-entry"
                    placeholder="tapin-0001"
                    value={draft.entry_key}
                    onChange={(event) => setDraft({ ...draft, entry_key: event.target.value })}
                  />
                </Field>
                <Field label="标签" htmlFor="note-tags" hint="用逗号分隔">
                  <Input
                    id="note-tags"
                    placeholder="语法, 助词"
                    value={draft.tags}
                    onChange={(event) => setDraft({ ...draft, tags: event.target.value })}
                  />
                </Field>
              </div>

              <footer className="notes-editor__foot">
                <div className="notes-editor__save">
                  <Button
                    variant="primary"
                    icon="check"
                    loading={saving}
                    disabled={!dirty}
                    onClick={() => void persist(draft)}
                  >
                    {saving ? '保存中…' : '保存笔记'}
                  </Button>
                  {dirty ? (
                    <span className="notes-dirty">
                      <span className="notes-dirty__dot" aria-hidden="true" />
                      未保存
                    </span>
                  ) : (
                    <span className="notes-clean">所有更改已保存</span>
                  )}
                </div>
                {draft.id ? (
                  <Button
                    variant="danger"
                    size="sm"
                    icon="trash"
                    disabled={saving}
                    loading={deleting === draft.id}
                    onClick={() => void removeNote()}
                  >
                    删除
                  </Button>
                ) : null}
              </footer>
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );

  return (
    <div className="page notes-page">
      <PageHeader
        eyebrow="NOTES"
        title="笔记"
        subtitle="记录语法、例句和易错点，可与词条关联。"
        actions={
          <Button variant="primary" icon="plus" size="sm" onClick={() => void startCreate()}>
            新建笔记
          </Button>
        }
      />
      {error ? (
        <Notice tone="wrong" title="操作失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}
      {mobile ? (
        <div className="notes-stage">
          <AnimatePresence initial={false} mode="popLayout">
            {view === 'list' ? (
              <motion.div
                key="notes-list-view"
                className="notes-pane"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={reduced ? { duration: 0 } : { duration: du.component, ease: ease.out }}
              >
                {listPane}
              </motion.div>
            ) : (
              <motion.div
                key="notes-detail-view"
                className="notes-pane"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                transition={reduced ? { duration: 0 } : { duration: du.component, ease: ease.out }}
              >
                {detailPane}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="notes-layout">
          <div className="notes-pane notes-pane--list">{listPane}</div>
          <div className="notes-pane notes-pane--detail">{detailPane}</div>
        </div>
      )}
      {confirmNode}
    </div>
  );
}

type CustomEntry = {
  id: string;
  term: string;
  reading: string | null;
  meaning: string | null;
  pos: string | null;
  tags: string[] | null;
  examples: { jp?: string; zh?: string }[] | null;
  created_at: string;
  updated_at: string;
};

type CustomForm = {
  term: string;
  reading: string;
  meaning: string;
  pos: string;
  tags: string;
  example_jp: string;
  example_zh: string;
};

const EMPTY_CUSTOM_FORM: CustomForm = {
  term: '',
  reading: '',
  meaning: '',
  pos: '',
  tags: '',
  example_jp: '',
  example_zh: '',
};

function entryToForm(entry: CustomEntry): CustomForm {
  const example = entry.examples?.[0];
  return {
    term: entry.term,
    reading: entry.reading ?? '',
    meaning: entry.meaning ?? '',
    pos: entry.pos ?? '',
    tags: (entry.tags ?? []).join(', '),
    example_jp: example?.jp ?? '',
    example_zh: example?.zh ?? '',
  };
}

export function CustomPage() {
  const toast = useToast();
  const { confirm, confirmNode } = useConfirm();
  const { reduced } = useMotionPrefs();
  const [entries, setEntries] = useState<CustomEntry[]>([]);
  const [form, setForm] = useState<CustomForm>(EMPTY_CUSTOM_FORM);
  const [editing, setEditing] = useState<CustomEntry | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchEntries = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('custom_entries')
      .select('*')
      .order('created_at', { ascending: false });
    if (queryError) throw queryError;
    return (data ?? []) as CustomEntry[];
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchEntries();
        if (active) setEntries(list);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchEntries]);

  function startCreate() {
    setEditing(null);
    setForm(EMPTY_CUSTOM_FORM);
    setShowForm(true);
    setError('');
  }

  function startEdit(entry: CustomEntry) {
    setEditing(entry);
    setForm(entryToForm(entry));
    setShowForm(true);
    setError('');
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setForm(EMPTY_CUSTOM_FORM);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const term = form.term.trim();
    if (!term) {
      setError('词条名称不能为空。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const exampleJp = form.example_jp.trim();
      const payload = {
        term,
        reading: form.reading.trim() || null,
        meaning: form.meaning.trim() || null,
        pos: form.pos.trim() || null,
        tags: parseTags(form.tags),
        examples: exampleJp ? [{ jp: exampleJp, zh: form.example_zh.trim() }] : [],
        updated_at: new Date().toISOString(),
      };
      if (editing) {
        const { error: updateError } = await supabase.from('custom_entries').update(payload).eq('id', editing.id);
        if (updateError) throw updateError;
      } else {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error('未登录');
        const { error: insertError } = await supabase
          .from('custom_entries')
          .insert({ ...payload, user_id: userData.user.id });
        if (insertError) throw insertError;
      }
      const list = await fetchEntries();
      setEntries(list);
      closeForm();
      toast.push('已保存', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: CustomEntry) {
    const ok = await confirm(`删除自定义词「${entry.term}」？`, '删除后无法恢复，学习队列中的记录不受影响。');
    if (!ok) return;
    setDeleting(entry.id);
    setError('');
    try {
      const { error: deleteError } = await supabase.from('custom_entries').delete().eq('id', entry.id);
      if (deleteError) throw deleteError;
      setEntries((prev) => prev.filter((item) => item.id !== entry.id));
      if (editing?.id === entry.id) closeForm();
      toast.push('自定义词已删除', 'info');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="page page--narrow notes-subpage">
      <PageHeader
        eyebrow="CUSTOM WORDS"
        title="自定义词"
        subtitle="补充辞书里没有的词，创建后可以加入学习。"
        actions={
          <Button variant="primary" icon="plus" size="sm" onClick={startCreate}>
            新增词条
          </Button>
        }
      />
      {error ? (
        <Notice tone="wrong" title="操作失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}

      <AnimatePresence initial={false}>
        {showForm ? (
          <motion.div
            key="custom-form"
            className="ds-panel notes-form"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={reduced ? { duration: 0 } : { duration: du.component, ease: ease.out }}
          >
            <form className="notes-form__body" onSubmit={(event) => void save(event)}>
              <header className="notes-form__head">
                <div>
                  <p className="notes-kicker">{editing ? 'EDIT' : 'NEW'}</p>
                  <h2 className="notes-form__title">{editing ? '编辑自定义词' : '新增自定义词'}</h2>
                </div>
                <IconButton icon="close" label="关闭表单" onClick={closeForm} />
              </header>

              <div className="grid-2">
                <Field label="词条" htmlFor="custom-term" hint="必填">
                  <Input
                    id="custom-term"
                    placeholder="例如：手が空く"
                    value={form.term}
                    onChange={(event) => setForm({ ...form, term: event.target.value })}
                  />
                </Field>
                <Field label="读音" htmlFor="custom-reading">
                  <Input
                    id="custom-reading"
                    placeholder="例如：てがすく"
                    value={form.reading}
                    onChange={(event) => setForm({ ...form, reading: event.target.value })}
                  />
                </Field>
              </div>

              <Field label="释义" htmlFor="custom-meaning">
                <Input
                  id="custom-meaning"
                  placeholder="例如：有空、腾出手来"
                  value={form.meaning}
                  onChange={(event) => setForm({ ...form, meaning: event.target.value })}
                />
              </Field>

              <div className="grid-2">
                <Field label="词性" htmlFor="custom-pos">
                  <Input
                    id="custom-pos"
                    placeholder="名词 / 动词 / 形容词"
                    value={form.pos}
                    onChange={(event) => setForm({ ...form, pos: event.target.value })}
                  />
                </Field>
                <Field label="标签" htmlFor="custom-tags" hint="用逗号分隔">
                  <Input
                    id="custom-tags"
                    placeholder="口语, 惯用语"
                    value={form.tags}
                    onChange={(event) => setForm({ ...form, tags: event.target.value })}
                  />
                </Field>
              </div>

              <div className="grid-2">
                <Field label="例句（日文）" htmlFor="custom-example-jp">
                  <Input
                    id="custom-example-jp"
                    placeholder="今日は手が空いています。"
                    value={form.example_jp}
                    onChange={(event) => setForm({ ...form, example_jp: event.target.value })}
                  />
                </Field>
                <Field label="例句（中文）" htmlFor="custom-example-zh">
                  <Input
                    id="custom-example-zh"
                    placeholder="今天有空。"
                    value={form.example_zh}
                    onChange={(event) => setForm({ ...form, example_zh: event.target.value })}
                  />
                </Field>
              </div>

              <footer className="notes-form__foot">
                <Button type="submit" variant="primary" loading={busy} disabled={!form.term.trim()}>
                  {busy ? '保存中…' : editing ? '保存修改' : '创建词条'}
                </Button>
                <Button variant="ghost" onClick={closeForm}>
                  取消
                </Button>
              </footer>
            </form>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {loading ? (
        <Panel className="notes-library">
          <div className="notes-loading">
            <Spinner />
          </div>
        </Panel>
      ) : entries.length === 0 ? (
        <Empty
          icon="book"
          title="还没有自定义词"
          action={
            <Button size="sm" variant="primary" icon="plus" onClick={startCreate}>
              新增第一条
            </Button>
          }
        >
          把辞书里没有的词补充进来。
        </Empty>
      ) : (
        <Panel className="notes-library">
          <header className="notes-library__head">
            <h2 className="section-title">我的词库</h2>
            <span className="notes-library__count num">{entries.length} 条</span>
          </header>
          <ul className="notes-entries">
            <AnimatePresence initial={false}>
              {entries.map((entry) => (
                <motion.li
                  key={entry.id}
                  layout={!reduced}
                  className="notes-entry-item"
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                  transition={reduced ? { duration: 0 } : spring.soft}
                >
                  <div className="notes-entry">
                    <div className="notes-entry__main">
                      <Link className="notes-entry__term" to={`/extras/${entry.id}`}>
                        {entry.term}
                        {entry.reading ? <span className="notes-entry__reading">{entry.reading}</span> : null}
                      </Link>
                      <p className="notes-entry__meaning">{entry.meaning || '暂无释义'}</p>
                      <div className="notes-tags">
                        {entry.pos ? <Badge tone="info">{posLabel(entry.pos)}</Badge> : null}
                        {(entry.tags ?? []).map((tag) => (
                          <span key={tag} className="notes-tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="notes-entry__actions">
                      <Button size="sm" onClick={() => startEdit(entry)}>
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={deleting === entry.id}
                        onClick={() => void remove(entry)}
                      >
                        删除
                      </Button>
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </Panel>
      )}
      {confirmNode}
    </div>
  );
}

export function CustomDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [entry, setEntry] = useState<CustomEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setEntry(null);
    setError('');
    if (!id) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setLoading(true);
    (async () => {
      const { data, error: queryError } = await supabase.from('custom_entries').select('*').eq('id', id).maybeSingle();
      if (!active) return;
      if (queryError) setError(errorMessage(queryError));
      else setEntry((data as CustomEntry | null) ?? null);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [id]);

  async function addToStudy() {
    if (!entry || busy) return;
    setBusy(true);
    setError('');
    try {
      const pseudo: DictEntry = {
        id: entry.id,
        term: entry.term,
        reading: entry.reading ?? '',
        romaji: '',
        pos: entry.pos ?? '',
        level: 'custom',
        meanings: entry.meaning ? [entry.meaning] : ['自定义词'],
        examples: (entry.examples ?? []).flatMap((example) =>
          example.jp ? [{ jp: example.jp, zh: example.zh ?? '' }] : [],
        ),
      };
      await ensureReviewItem(pseudo);
      toast.push('已加入学习队列', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page--narrow notes-subpage">
      <PageHeader
        eyebrow="CUSTOM WORD"
        title="自定义词详情"
        actions={
          <Button variant="ghost" size="sm" icon="arrow-left" onClick={() => navigate('/custom')}>
            返回自定义词
          </Button>
        }
      />
      {error ? (
        <Notice tone="wrong" title="操作失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}
      {loading ? (
        <div className="notes-loading notes-loading--page">
          <Spinner />
        </div>
      ) : !entry ? (
        <Empty
          icon="book"
          title="未找到自定义词"
          action={
            <Button variant="primary" onClick={() => navigate('/custom')}>
              查看全部
            </Button>
          }
        >
          它可能已被删除。
        </Empty>
      ) : (
        <Panel className="notes-hero">
          <div className="notes-hero__head">
            <div>
              <h2 className="notes-hero__term">{entry.term}</h2>
              {entry.reading ? <p className="notes-hero__reading">{entry.reading}</p> : null}
            </div>
            <div className="notes-hero__badges">
              <Badge tone="brand">自定义</Badge>
              {entry.pos ? <Badge tone="info">{posLabel(entry.pos)}</Badge> : null}
              <span className="small muted">创建于 {formatDate(entry.created_at)}</span>
            </div>
          </div>

          <p className="notes-hero__meaning">{entry.meaning || '暂无释义'}</p>

          {(entry.examples ?? []).length > 0 ? (
            <div className="notes-hero__examples">
              {(entry.examples ?? []).map((example, index) =>
                example.jp ? (
                  <div key={`${example.jp}-${index}`} className="notes-example">
                    <p className="notes-example__jp">{example.jp}</p>
                    {example.zh ? <p className="notes-example__zh">{example.zh}</p> : null}
                  </div>
                ) : null,
              )}
            </div>
          ) : null}

          {(entry.tags ?? []).length > 0 ? (
            <div className="notes-tags">
              {(entry.tags ?? []).map((tag) => (
                <span key={tag} className="notes-tag">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          <div className="notes-hero__actions">
            <Button variant="primary" icon="plus" loading={busy} onClick={() => void addToStudy()}>
              加入学习
            </Button>
            <Button icon="arrow-left" onClick={() => navigate('/custom')}>
              编辑或删除
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

type HiddenRow = {
  entry_key: string;
  created_at: string;
};

export function HiddenPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { reduced } = useMotionPrefs();
  const [rows, setRows] = useState<HiddenRow[]>([]);
  const [dictEntries, setDictEntries] = useState<DictEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [hiddenResult, dict] = await Promise.all([
          supabase
            .from('hidden_entries')
            .select('entry_key,created_at')
            .order('created_at', { ascending: false }),
          loadDictionary(),
        ]);
        if (!active) return;
        if (hiddenResult.error) throw hiddenResult.error;
        setRows((hiddenResult.data ?? []) as HiddenRow[]);
        setDictEntries(dict.entries);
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

  async function restore(entryKey: string) {
    if (restoring) return;
    setRestoring(entryKey);
    setError('');
    try {
      const { error: deleteError } = await supabase.from('hidden_entries').delete().eq('entry_key', entryKey);
      if (deleteError) throw deleteError;
      setRows((prev) => prev.filter((row) => row.entry_key !== entryKey));
      toast.push('已恢复该词条', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRestoring(null);
    }
  }

  return (
    <div className="page page--narrow notes-subpage">
      <PageHeader
        eyebrow="HIDDEN WORDS"
        title="隐藏词条"
        subtitle="被隐藏的词不会出现在辞书浏览中，可以随时恢复。"
        actions={
          <Button variant="ghost" size="sm" icon="book" onClick={() => navigate('/custom')}>
            自定义词
          </Button>
        }
      />
      {error ? (
        <Notice tone="wrong" title="操作失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}
      {loading ? (
        <Panel className="notes-library">
          <div className="notes-loading">
            <Spinner />
          </div>
        </Panel>
      ) : rows.length === 0 ? (
        <Empty
          icon="eye-off"
          title="没有隐藏的词条"
          action={
            <Button variant="primary" size="sm" onClick={() => navigate('/dictionary')}>
              浏览辞书
            </Button>
          }
        >
          在词条详情里可以隐藏不想看到的词。
        </Empty>
      ) : (
        <Panel className="notes-library">
          <header className="notes-library__head">
            <h2 className="section-title">已隐藏</h2>
            <span className="notes-library__count num">{rows.length} 个词条</span>
          </header>
          <ul className="notes-entries">
            <AnimatePresence initial={false}>
              {rows.map((row) => {
                const entry = dictEntries.find((item) => item.id === row.entry_key);
                return (
                  <motion.li
                    key={row.entry_key}
                    layout={!reduced}
                    className="notes-entry-item"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={reduced ? { duration: 0 } : spring.soft}
                  >
                    <div className="notes-entry">
                      <div className="notes-entry__main">
                        <Link className="notes-entry__term" to={`/word/${row.entry_key}`}>
                          {entry?.term ?? row.entry_key}
                          {entry?.reading ? <span className="notes-entry__reading">{entry.reading}</span> : null}
                        </Link>
                        <p className="notes-entry__meaning">
                          {entry ? entry.meanings.slice(0, 2).join('；') : '辞书中已找不到该词条。'}
                        </p>
                      </div>
                      <div className="notes-entry__actions">
                        <span className="small muted">隐藏于 {relativeTime(row.created_at)}</span>
                        <Button
                          size="sm"
                          icon="eye"
                          loading={restoring === row.entry_key}
                          onClick={() => void restore(row.entry_key)}
                        >
                          恢复
                        </Button>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </Panel>
      )}
    </div>
  );
}
