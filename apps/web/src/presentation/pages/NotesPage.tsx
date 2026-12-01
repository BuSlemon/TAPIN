/* 个人笔记页（P2）：真实读取本地笔记，支持检索、标签、编辑与复习队列闭环。 */

import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import type {
  NoteDetail,
  NoteKind,
  NoteLinkView,
  NoteSummary,
  StudyQueueItem
} from '../../application/contracts/notes';
import type { ApiResponse } from '../../shared/api';
import { unwrap } from '../../shared/api';
import { useAsync } from '../hooks/useAsync';
import { PageState } from '../components/PageState';
import { PageShell } from '../components/shell/AppShell';
import {
  Button,
  ChipGroup,
  EmptyState,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';

const KIND_LABELS: Record<NoteKind, string> = {
  manual: '手动',
  word: '单词',
  grammar: '语法',
  example: '例句',
  question: '题目',
  summary: '总结'
};

const SOURCE_LABELS: Record<string, string> = {
  manual: '手写',
  ai_card: 'AI 卡片',
  ai_chat: 'AI 对话',
  dictionary: '辞书'
};

const LINK_LABELS: Record<string, string> = {
  entry: '词条',
  kbItem: '知识库',
  aiMessage: 'AI 消息',
  aiCard: 'AI 卡片',
  conversation: 'AI 对话'
};

const LANG_LABELS: Record<string, string> = {
  ja: '日语',
  en: '英语'
};

interface QueueGroup {
  lang: string;
  label: string;
  items: StudyQueueItem[];
}

function groupQueue(items: StudyQueueItem[]): QueueGroup[] {
  const groups = new Map<string, StudyQueueItem[]>();
  for (const item of items) {
    const lang = item.lang || 'ja';
    const existing = groups.get(lang);
    if (existing) existing.push(item);
    else groups.set(lang, [item]);
  }
  const order = ['ja', 'en'];
  return [...groups.entries()]
    .sort(([left], [right]) => {
      const leftIndex = order.indexOf(left);
      const rightIndex = order.indexOf(right);
      return (
        (leftIndex === -1 ? order.length : leftIndex) -
          (rightIndex === -1 ? order.length : rightIndex) || left.localeCompare(right)
      );
    })
    .map(([lang, groupItems]) => ({
      lang,
      label: LANG_LABELS[lang] || lang,
      items: groupItems
    }));
}

interface EditorState {
  id: string | null;
  title: string;
  content: string;
  tags: string;
}

type Feedback = { tone: 'ok' | 'error'; text: string } | null;

function kindLabel(kind: NoteKind): string {
  return KIND_LABELS[kind] || '笔记';
}

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] || source;
}

function formatTime(value: number): string {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function parseTags(value: string): string[] {
  return value
    .split(/[,，、\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function errorText(response: ApiResponse<unknown>): string {
  if (response.success) return '';
  return `${response.error.code}：${response.error.message}`;
}

function entryLinks(links: NoteLinkView[]): NoteLinkView[] {
  return links.filter((link) => link.kind === 'entry');
}

function LinkChips({ links }: { links: NoteLinkView[] }) {
  if (links.length === 0) return null;
  return (
    <div className="notes-links">
      {links.map((link) =>
        link.href ? (
          <Link className="notes-link" key={`${link.kind}:${link.refId}`} to={link.href}>
            {link.label}
            <span>{link.kind === 'entry' ? '打开词条' : link.href}</span>
          </Link>
        ) : (
          <span className="notes-link notes-link--muted" key={`${link.kind}:${link.refId}`}>
            {link.label}
            <span>{LINK_LABELS[link.kind] || link.kind}</span>
          </span>
        )
      )}
    </div>
  );
}

export function NotesPage({ embedded = false }: { embedded?: boolean }) {
  const { services } = useServices();
  const notes = services.notes;
  const navigate = useNavigate();

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [detail, setDetail] = useState<NoteDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteArm, setDeleteArm] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [queueFeedback, setQueueFeedback] = useState<Feedback>(null);
  const [queueBusy, setQueueBusy] = useState(false);

  const listState = useAsync<NoteSummary[]>(async () =>
    unwrap(await notes.list({ query: query || undefined, tag: tag ?? undefined }))
  );
  const tagState = useAsync<string[]>(async () => unwrap(await notes.tags()));
  const queueState = useAsync<StudyQueueItem[]>(async () => unwrap(await notes.queue()));

  const list = listState.state.status === 'ready' ? listState.state.data : [];
  const tags = tagState.state.status === 'ready' ? tagState.state.data : [];
  const queue = queueState.state.status === 'ready' ? queueState.state.data : [];

  function refreshLists() {
    listState.reload();
    tagState.reload();
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(queryInput.trim());
    listState.reload();
  }

  function chooseTag(id: string) {
    setTag(id || null);
    listState.reload();
  }

  async function openNote(id: string) {
    setDetailLoading(true);
    setFeedback(null);
    setDeleteArm(false);
    const response = await notes.get(id);
    if (response.success) {
      setDetail(response.data);
    } else {
      setDetail(null);
      setFeedback({ tone: 'error', text: errorText(response) });
    }
    setDetailLoading(false);
  }

  function backToList() {
    setDetail(null);
    setEditor(null);
    setDeleteArm(false);
    setFeedback(null);
  }

  function startCreate() {
    setEditor({ id: null, title: '', content: '', tags: '' });
    setDetail(null);
    setDeleteArm(false);
    setFeedback(null);
  }

  function startEdit(note: NoteDetail) {
    setEditor({
      id: note.id,
      title: note.title,
      content: note.content,
      tags: note.tags.join(', ')
    });
    setFeedback(null);
  }

  async function saveEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const content = editor.content.trim();
    if (!content) {
      setFeedback({ tone: 'error', text: '笔记内容不能为空' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const payload = {
      title: editor.title.trim(),
      content,
      tags: parseTags(editor.tags)
    };
    const response = editor.id
      ? await notes.update(editor.id, payload)
      : await notes.create(payload);
    if (response.success) {
      setDetail(response.data);
      setEditor(null);
      setFeedback({ tone: 'ok', text: '已保存' });
      refreshLists();
    } else {
      setFeedback({ tone: 'error', text: errorText(response) });
    }
    setSaving(false);
  }

  async function removeNote() {
    if (!detail) return;
    if (!deleteArm) {
      setDeleteArm(true);
      return;
    }
    setSaving(true);
    const response = await notes.remove(detail.id);
    if (response.success) {
      setDetail(null);
      setDeleteArm(false);
      setFeedback({ tone: 'ok', text: '笔记已删除' });
      refreshLists();
      queueState.reload();
    } else {
      setFeedback({ tone: 'error', text: errorText(response) });
    }
    setSaving(false);
  }

  async function addToQueue(link: NoteLinkView) {
    if (!detail) return;
    setQueueBusy(true);
    setQueueFeedback(null);
    const response = await notes.enqueue(link.refId, detail.lang, detail.id);
    if (response.success) {
      setQueueFeedback({
        tone: 'ok',
        text: `已加入复习队列：${response.data.spelling || link.label}`
      });
      queueState.reload();
    } else {
      setQueueFeedback({ tone: 'error', text: `加入失败：${errorText(response)}` });
    }
    setQueueBusy(false);
  }

  async function addListedToQueue() {
    if (list.length === 0) {
      setQueueFeedback({ tone: 'error', text: '当前列表没有可加入的词条笔记' });
      return;
    }
    setQueueBusy(true);
    setQueueFeedback(null);
    let added = 0;
    let candidates = 0;
    const failures: string[] = [];
    for (const summary of list) {
      const response = await notes.get(summary.id);
      if (!response.success) {
        failures.push(`${summary.title}：${errorText(response)}`);
        continue;
      }
      for (const link of entryLinks(response.data.links)) {
        candidates += 1;
        const queued = await notes.enqueue(link.refId, response.data.lang, response.data.id);
        if (queued.success) added += 1;
        else failures.push(`${link.label}：${errorText(queued)}`);
      }
    }
    if (candidates === 0) {
      setQueueFeedback({ tone: 'error', text: '当前列表没有可加入的词条笔记' });
    } else if (failures.length === 0) {
      setQueueFeedback({ tone: 'ok', text: `已加入 ${added} 个词条` });
    } else {
      const shown = failures.slice(0, 3).join('；');
      const rest = failures.length > 3 ? `；等共 ${failures.length} 个失败` : '';
      setQueueFeedback({
        tone: 'error',
        text: `已加入 ${added} 个，失败 ${failures.length} 个：${shown}${rest}`
      });
    }
    setQueueBusy(false);
    queueState.reload();
  }

  async function removeQueued(item: StudyQueueItem) {
    setQueueBusy(true);
    const response = await notes.dequeue(item.wordId);
    if (response.success) {
      setQueueFeedback({
        tone: 'ok',
        text: response.data.removed ? `已移除：${item.spelling}` : '该词条已不在队列中'
      });
      queueState.reload();
    } else {
      setQueueFeedback({ tone: 'error', text: `移除失败：${errorText(response)}` });
    }
    setQueueBusy(false);
  }

  async function clearQueue() {
    setQueueBusy(true);
    const response = await notes.clearQueue();
    if (response.success) {
      setQueueFeedback({ tone: 'ok', text: `已清空 ${response.data.removed} 个词条` });
      queueState.reload();
    } else {
      setQueueFeedback({ tone: 'error', text: `清空失败：${errorText(response)}` });
    }
    setQueueBusy(false);
  }

  function startReview(lang: string) {
    navigate('/review', { state: { mode: 'queue', lang } });
  }

  const tagOptions = [
    { id: '', label: '全部' },
    ...tags.map((value) => ({ id: value, label: value }))
  ];
  const queueGroups = groupQueue(queue);

  return (
    <PageShell
      skeleton="S1"
      head={
        embedded ? undefined : (
          <PageHead
            title="笔记"
            action={
              <Button variant="primary" size="sm" onClick={startCreate}>
                新建笔记
              </Button>
            }
          />
        )
      }
    >
      <section className="panel notes-toolbar">
        <form className="notes-search" onSubmit={submitSearch}>
          <input
            aria-label="搜索笔记"
            value={queryInput}
            placeholder="搜索标题、正文或标签"
            onChange={(event) => setQueryInput(event.target.value)}
          />
          <Button type="submit" size="sm">
            搜索
          </Button>
        </form>
        <ChipGroup
          ariaLabel="按标签筛选"
          value={tag ?? ''}
          onChange={chooseTag}
          options={tagOptions}
          className="notes-tags"
        />
        <div className="notes-toolbar__meta">
          <span>{query ? `搜索「${query}」` : '全部笔记'}</span>
          {embedded ? (
            <Button variant="primary" size="sm" onClick={startCreate}>
              新建笔记
            </Button>
          ) : null}
          <button
            type="button"
            className="notes-linkbtn"
            onClick={() => void addListedToQueue()}
            disabled={queueBusy}
          >
            列表词条加入队列
          </button>
        </div>
        {feedback ? (
          <p className="notes-feedback" data-tone={feedback.tone} role="status">
            {feedback.text}
          </p>
        ) : null}
      </section>

      {editor ? (
        <form className="panel notes-editor" onSubmit={saveEditor} aria-label="笔记编辑器">
          <label>
            <span>标题</span>
            <input
              aria-label="笔记标题"
              value={editor.title}
              placeholder="留空则取正文首行"
              onChange={(event) => setEditor({ ...editor, title: event.target.value })}
            />
          </label>
          <label>
            <span>正文</span>
            <textarea
              aria-label="笔记内容"
              rows={7}
              value={editor.content}
              onChange={(event) => setEditor({ ...editor, content: event.target.value })}
            />
          </label>
          <label>
            <span>标签</span>
            <input
              aria-label="笔记标签"
              value={editor.tags}
              placeholder="用逗号分隔，最多 8 个"
              onChange={(event) => setEditor({ ...editor, tags: event.target.value })}
            />
          </label>
          {feedback ? (
            <p className="notes-feedback" data-tone={feedback.tone} role="status">
              {feedback.text}
            </p>
          ) : null}
          <div className="notes-editor__actions">
            <Button type="submit" variant="primary" loading={saving}>
              保存
            </Button>
            <Button variant="ghost" onClick={() => setEditor(null)} disabled={saving}>
              取消
            </Button>
          </div>
        </form>
      ) : detail ? (
        <article className="panel notes-detail">
          <div className="notes-detail__head">
            <div>
              <h2>{detail.title}</h2>
              <p className="notes-detail__meta">
                <span>{kindLabel(detail.kind)}</span>
                <span>来源：{sourceLabel(detail.source)}</span>
                <span>更新：{formatTime(detail.updatedAt)}</span>
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={backToList}>
              返回列表
            </Button>
          </div>
          {detail.tags.length > 0 ? (
            <div className="notes-detail__tags">
              {detail.tags.map((value) => (
                <span className="chip" key={value}>
                  {value}
                </span>
              ))}
            </div>
          ) : null}
          <p className="notes-detail__body">{detail.content}</p>
          <LinkChips links={detail.links} />
          {entryLinks(detail.links).length > 0 ? (
            <div className="notes-detail__queue">
              <SectionTitle>加入复习队列</SectionTitle>
              <div className="notes-detail__actions">
                {entryLinks(detail.links).map((link) => (
                  <Button
                    key={`${link.kind}:${link.refId}`}
                    size="sm"
                    onClick={() => void addToQueue(link)}
                    disabled={queueBusy}
                  >
                    加入队列：{link.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="notes-detail__actions">
            <Button size="sm" onClick={() => startEdit(detail)}>
              编辑
            </Button>
            <Button size="sm" variant="danger" onClick={() => void removeNote()} disabled={saving}>
              {deleteArm ? '确认删除' : '删除'}
            </Button>
            {deleteArm ? (
              <Button size="sm" variant="ghost" onClick={() => setDeleteArm(false)}>
                取消删除
              </Button>
            ) : null}
          </div>
        </article>
      ) : (
        <section className="notes-list" aria-label="笔记列表">
          {detailLoading ? <p className="state-line">正在读取笔记…</p> : null}
          <PageState
            state={listState.state}
            onRetry={listState.reload}
            loadingText="正在读取笔记…"
          >
            {(items) =>
              items.length === 0 ? (
                <EmptyState
                  title={query || tag ? '没有匹配的笔记' : '还没有笔记'}
                  hint={
                    query || tag
                      ? '换一个关键词或标签试试。'
                      : '新建一条笔记，或在 AI 对话与辞书中把内容存为笔记。'
                  }
                  action={
                    <Button variant="primary" size="sm" onClick={startCreate}>
                      新建笔记
                    </Button>
                  }
                />
              ) : (
                items.map((item) => (
                  <button
                    type="button"
                    className="notes-card"
                    key={item.id}
                    onClick={() => void openNote(item.id)}
                  >
                    <span className="notes-card__head">
                      <span className="notes-card__title">{item.title}</span>
                      <span className="notes-card__kind">{kindLabel(item.kind)}</span>
                    </span>
                    <span className="notes-card__excerpt">{item.excerpt || '（空笔记）'}</span>
                    <span className="notes-card__meta">
                      <span>{sourceLabel(item.source)}</span>
                      <span>{formatTime(item.updatedAt)}</span>
                      <span>{item.linkCount} 个关联</span>
                    </span>
                    {item.tags.length > 0 ? (
                      <span className="notes-card__tags">
                        {item.tags.map((value) => (
                          <span className="chip" key={value}>
                            {value}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </button>
                ))
              )
            }
          </PageState>
        </section>
      )}

      <section className="panel notes-queue" aria-label="复习队列">
        <SectionTitle
          action={
            <span className="notes-queue__count">共 {queue.length} 个词条</span>
          }
        >
          复习队列
        </SectionTitle>
        {queueState.state.status === 'error' ? (
          <p className="notes-feedback" data-tone="error" role="status">
            队列读取失败：{queueState.state.message}
          </p>
        ) : null}
        {queue.length === 0 ? (
          <p className="notes-queue__empty">
            队列为空。打开词条笔记并「加入复习队列」后即可开始复习。
          </p>
        ) : (
          <div className="notes-queue__groups">
            {queueGroups.map((group) => (
              <section
                className="notes-queue__group"
                key={group.lang}
                aria-label={`${group.label}复习队列`}
              >
                <div className="notes-queue__group-head">
                  <span className="notes-queue__lang">{group.label}</span>
                  <span className="notes-queue__group-count">{group.items.length} 个词条</span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => startReview(group.lang)}
                    disabled={queueBusy}
                  >
                    开始复习（{group.label}）
                  </Button>
                </div>
                <ul className="notes-queue__list">
                  {group.items.map((item) => (
                    <li key={item.wordId}>
                      <Link to={`/word/${item.wordId}`} className="notes-queue__word">
                        <span>{item.spelling}</span>
                        {item.kana ? <span>{item.kana}</span> : null}
                        {item.primaryZh ? <span>{item.primaryZh}</span> : null}
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void removeQueued(item)}
                        disabled={queueBusy}
                      >
                        移除
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {queueFeedback ? (
          <p className="notes-feedback" data-tone={queueFeedback.tone} role="status">
            {queueFeedback.text}
          </p>
        ) : null}
        <div className="notes-queue__actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void clearQueue()}
            disabled={queueBusy || queue.length === 0}
          >
            清空队列
          </Button>
        </div>
      </section>
    </PageShell>
  );
}
