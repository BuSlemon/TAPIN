/* 社区动态流（P-16）：发帖、话题筛选、全文搜索、最新 / 最热排序、点赞与评论。
 * 发帖卡默认收起，由右上角「发布动态」滑出；搜索支持字词、隔字、拼音、
 * 假名与罗马音。所有内容只保存在本机浏览器（localStorage）。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useServices } from '../../app/ServicesProvider';
import {
  searchCommunityPosts,
  splitCommunityHighlight
} from '../../features/community-search';
import {
  COMMUNITY_TOPIC_LABELS,
  formatCommunityTime,
  isCommunityTopic,
  loadCommunityPosts,
  newCommunityId,
  saveCommunityPosts
} from '../../infrastructure/local/community';
import type {
  CommunityComment,
  CommunityPost,
  CommunityTopic
} from '../../infrastructure/local/community';
import { useOverlay, useToast } from '../components/overlays/OverlayHost';
import {
  Button,
  ChipGroup,
  EmptyState,
  PageHead
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';

const MAX_POST_LENGTH = 500;
const MAX_COMMENT_LENGTH = 200;

const TOPIC_OPTIONS: { id: CommunityTopic; label: string }[] = [
  { id: 'checkin', label: '打卡' },
  { id: 'question', label: '提问' },
  { id: 'share', label: '分享' },
  { id: 'talk', label: '讨论' }
];

const FILTER_OPTIONS: { id: string; label: string }[] = [
  { id: 'all', label: '全部' },
  ...TOPIC_OPTIONS
];

type CommunitySort = 'latest' | 'hot';
type CommunityFilter = 'all' | CommunityTopic;

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path
        d="M10 16.1S3.6 12.2 3.6 8a3.55 3.55 0 0 1 6.4-2.2A3.55 3.55 0 0 1 16.4 8c0 4.2-6.4 8.1-6.4 8.1Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path
        d="M3.5 4.5h13v9h-7.6L5 16.6v-3.1H3.5v-9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path
        d="M4.2 6h11.6M8 6V4.5h4V6M6.2 6l.7 9.5h6.2L13.8 6M8.5 9v4M11.5 9v4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="square"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <circle
        cx="8.7"
        cy="8.7"
        r="5.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="m12.5 12.5 3.8 3.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        d="m4 4 8 8M12 4l-8 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

function initialOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '学';
}

/* embedded：嵌入桌面半屏抽出面板时去掉页头，由面板提供标题与关闭按钮。 */
export function CommunityPage({ embedded = false }: { embedded?: boolean }) {
  const { services } = useServices();
  const toast = useToast();
  const overlay = useOverlay();

  const [authorName, setAuthorName] = useState('学习者');
  const [posts, setPosts] = useState<CommunityPost[]>(() => loadCommunityPosts());
  const [draft, setDraft] = useState('');
  const [topic, setTopic] = useState<CommunityTopic>('checkin');
  const [filter, setFilter] = useState<CommunityFilter>('all');
  const [sort, setSort] = useState<CommunitySort>('latest');
  const [openComments, setOpenComments] = useState<string[]>([]);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [composeOpen, setComposeOpen] = useState(false);
  const [query, setQuery] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    services.auth
      .profile()
      .then((result) => {
        if (!alive || !result.success) return;
        const name = result.data.displayName.trim();
        if (name) setAuthorName(name);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [services]);

  useEffect(() => {
    if (!composeOpen) return;
    const timer = window.setTimeout(() => {
      composerRef.current?.focus({ preventScroll: true });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [composeOpen]);

  function commit(next: CommunityPost[]) {
    setPosts(next);
    saveCommunityPosts(next);
  }

  const searching = query.trim().length > 0;
  const searchHits = useMemo(
    () => searchCommunityPosts(posts, query),
    [posts, query]
  );

  const filterOptions = useMemo(
    () =>
      FILTER_OPTIONS.map((option) => ({
        ...option,
        count:
          option.id === 'all'
            ? searchHits.length
            : searchHits.filter((hit) => hit.post.topic === option.id).length
      })),
    [searchHits]
  );

  const visiblePosts = useMemo(() => {
    const list = searchHits.filter(
      (hit) => filter === 'all' || hit.post.topic === filter
    );
    return list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (sort === 'hot') {
        return (
          b.post.likes - a.post.likes ||
          b.post.comments.length - a.post.comments.length ||
          b.post.createdAt - a.post.createdAt
        );
      }
      return b.post.createdAt - a.post.createdAt;
    });
  }, [searchHits, filter, sort]);

  function updateQuery(value: string) {
    setQuery(value);
    if (value.trim() && filter !== 'all') setFilter('all');
  }

  function publish() {
    const body = draft.trim();
    if (!body) return;
    const post: CommunityPost = {
      id: newCommunityId('post'),
      author: authorName,
      official: false,
      mine: true,
      topic,
      body,
      createdAt: Date.now(),
      liked: false,
      likes: 0,
      comments: []
    };
    commit([post, ...posts]);
    setDraft('');
    setFilter('all');
    setSort('latest');
    setQuery('');
    setComposeOpen(false);
    toast('动态已发布');
  }

  function toggleLike(id: string) {
    commit(
      posts.map((post) =>
        post.id === id
          ? {
              ...post,
              liked: !post.liked,
              likes: post.liked ? Math.max(0, post.likes - 1) : post.likes + 1
            }
          : post
      )
    );
  }

  function toggleComments(id: string) {
    setOpenComments((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  function addComment(postId: string) {
    const body = (commentDrafts[postId] ?? '').trim();
    if (!body) return;
    const comment: CommunityComment = {
      id: newCommunityId('comment'),
      author: authorName,
      body,
      createdAt: Date.now(),
      mine: true
    };
    commit(
      posts.map((post) =>
        post.id === postId ? { ...post, comments: [...post.comments, comment] } : post
      )
    );
    setCommentDrafts((current) => ({ ...current, [postId]: '' }));
  }

  function removeComment(postId: string, commentId: string) {
    commit(
      posts.map((post) =>
        post.id === postId
          ? { ...post, comments: post.comments.filter((comment) => comment.id !== commentId) }
          : post
      )
    );
    toast('评论已删除');
  }

  function confirmDeletePost(post: CommunityPost) {
    const count = post.comments.length;
    overlay.open(
      `community-post-${post.id}`,
      <div className="community-confirm">
        <p>
          这条动态{count ? `和它的 ${count} 条评论` : ''}会从本机移除，且无法恢复。
        </p>
        <div className="community-confirm__actions">
          <Button variant="ghost" onClick={overlay.close}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              overlay.close();
              commit(posts.filter((item) => item.id !== post.id));
              toast('动态已删除');
            }}
          >
            删除
          </Button>
        </div>
      </div>,
      { title: '删除这条动态？' }
    );
  }

  return (
    <PageShell
      skeleton="S1"
      className="community-page"
      head={
        embedded ? undefined : (
          <PageHead title="社区" desc="学习打卡、提问与心得分享。所有内容只保存在本机浏览器。" />
        )
      }
    >
      <section className="community-hero">
        <div className="community-hero__main">
          <p className="community-hero__title">社区动态</p>
          <p className="community-hero__note">
            发帖、点赞和评论只保存在本机浏览器，不会上传云端；清除浏览器数据会一并清除。
          </p>
        </div>
        <Button
          className="community-hero__publish"
          variant={composeOpen ? 'default' : 'primary'}
          size="sm"
          aria-expanded={composeOpen}
          aria-controls="community-compose"
          onClick={() => setComposeOpen((open) => !open)}
        >
          {composeOpen ? '收起' : '发布动态'}
        </Button>
      </section>

      <div
        className={`community-compose-shell${composeOpen ? ' is-open' : ''}`}
        id="community-compose"
        aria-hidden={!composeOpen}
      >
        <div className="community-compose-shell__inner">
          <form
            className="community-compose"
            onSubmit={(event) => {
              event.preventDefault();
              publish();
            }}
          >
            <div className="community-compose__top">
              <span className="community-compose__avatar" aria-hidden="true">
                {initialOf(authorName)}
              </span>
              <span className="community-compose__who">以 {authorName} 的身份发布</span>
            </div>
            <textarea
              ref={composerRef}
              className="community-compose__area"
              value={draft}
              maxLength={MAX_POST_LENGTH}
              placeholder="分享今天的打卡、提一个问题，或写下学习心得…"
              aria-label="动态内容"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault();
                  publish();
                }
              }}
            />
            <div className="community-compose__topics">
              <span className="community-compose__label">话题</span>
              <ChipGroup
                ariaLabel="选择动态话题"
                options={TOPIC_OPTIONS}
                value={topic}
                onChange={(id) => {
                  if (isCommunityTopic(id)) setTopic(id);
                }}
              />
            </div>
            <div className="community-compose__foot">
              <span className="community-compose__count">
                {draft.length} / {MAX_POST_LENGTH}
              </span>
              <Button variant="primary" size="sm" type="submit" disabled={!draft.trim()}>
                发布动态
              </Button>
            </div>
          </form>
        </div>
      </div>

      <div className="community-search" role="search">
        <span className="community-search__icon">
          <SearchIcon />
        </span>
        <input
          type="search"
          className="community-search__input"
          value={query}
          placeholder="搜索全部动态：字、词、拼音、假名或罗马音"
          aria-label="搜索社区动态"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              updateQuery('');
            }
          }}
        />
        {searching ? (
          <span className="community-search__count" aria-live="polite">
            {visiblePosts.length} 条
          </span>
        ) : (
          <span className="community-search__hint">忽略空格 · 字词 / 拼音 / 假名 / 罗马音</span>
        )}
        {query ? (
          <button
            type="button"
            className="community-search__clear"
            aria-label="清空搜索"
            title="清空搜索"
            onClick={() => updateQuery('')}
          >
            <ClearIcon />
          </button>
        ) : null}
      </div>

      <div className="community-toolbar">
        <ChipGroup
          ariaLabel="筛选话题"
          options={filterOptions}
          value={filter}
          onChange={(id) => setFilter(id === 'all' || isCommunityTopic(id) ? id : 'all')}
        />
        <div className="community-sort" role="group" aria-label="排序方式">
          <button
            type="button"
            className="community-sort__btn"
            aria-pressed={sort === 'latest'}
            onClick={() => setSort('latest')}
          >
            最新
          </button>
          <button
            type="button"
            className="community-sort__btn"
            aria-pressed={sort === 'hot'}
            onClick={() => setSort('hot')}
          >
            最热
          </button>
        </div>
      </div>

      {visiblePosts.length ? (
        <div className="community-feed">
          {visiblePosts.map(({ post }) => {
            const commentsOpen = openComments.includes(post.id);
            const commentDraft = commentDrafts[post.id] ?? '';
            return (
              <article
                className="community-post"
                key={post.id}
                data-topic={post.topic}
                data-official={post.official ? 'true' : undefined}
              >
                <header className="community-post__head">
                  <span className="community-post__avatar" aria-hidden="true">
                    {initialOf(post.author)}
                  </span>
                  <div className="community-post__meta">
                    <span className="community-post__author">
                      {post.author}
                      {post.official ? <em className="community-post__badge">官方</em> : null}
                    </span>
                    <span className="community-post__sub">
                      {formatCommunityTime(post.createdAt)} ·{' '}
                      {COMMUNITY_TOPIC_LABELS[post.topic]}
                    </span>
                  </div>
                  {post.mine ? (
                    <button
                      type="button"
                      className="community-post__delete"
                      aria-label="删除我的动态"
                      title="删除动态"
                      onClick={() => confirmDeletePost(post)}
                    >
                      <TrashIcon />
                    </button>
                  ) : null}
                </header>

                <p className="community-post__body">
                  {searching
                    ? splitCommunityHighlight(post.body, query).map((part, index) =>
                        part.hit ? (
                          <mark className="community-post__match" key={index}>
                            {part.text}
                          </mark>
                        ) : (
                          part.text
                        )
                      )
                    : post.body}
                </p>

                <footer className="community-post__actions">
                  <button
                    type="button"
                    className="community-action"
                    aria-pressed={post.liked}
                    aria-label={post.liked ? '取消点赞' : '点赞'}
                    onClick={() => toggleLike(post.id)}
                  >
                    <HeartIcon filled={post.liked} />
                    <span>{post.likes || '点赞'}</span>
                  </button>
                  <button
                    type="button"
                    className="community-action"
                    aria-expanded={commentsOpen}
                    onClick={() => toggleComments(post.id)}
                  >
                    <CommentIcon />
                    <span>{post.comments.length || '评论'}</span>
                  </button>
                </footer>

                {commentsOpen ? (
                  <section className="community-comments" aria-label="评论">
                    {post.comments.length ? (
                      <ul className="community-comment-list">
                        {post.comments.map((comment) => (
                          <li className="community-comment" key={comment.id}>
                            <div className="community-comment__head">
                              <span className="community-comment__author">{comment.author}</span>
                              <span className="community-comment__time">
                                {formatCommunityTime(comment.createdAt)}
                              </span>
                              {comment.mine ? (
                                <button
                                  type="button"
                                  className="community-comment__delete"
                                  onClick={() => removeComment(post.id, comment.id)}
                                >
                                  删除
                                </button>
                              ) : null}
                            </div>
                            <p className="community-comment__body">{comment.body}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="community-comments__empty">还没有评论，来说两句。</p>
                    )}
                    <form
                      className="community-comment-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        addComment(post.id);
                      }}
                    >
                      <input
                        value={commentDraft}
                        maxLength={MAX_COMMENT_LENGTH}
                        placeholder="写下你的评论…"
                        aria-label={`评论 ${post.author} 的动态`}
                        onChange={(event) =>
                          setCommentDrafts((current) => ({
                            ...current,
                            [post.id]: event.target.value
                          }))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        type="submit"
                        disabled={!commentDraft.trim()}
                      >
                        发送
                      </Button>
                    </form>
                  </section>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : searching ? (
        <EmptyState
          title={searchHits.length ? '当前话题下没有匹配' : '没有找到相关动态'}
          hint={
            searchHits.length
              ? `“${query.trim()}”在其它话题里还有 ${searchHits.length} 条动态。`
              : `没有与“${query.trim()}”匹配的内容。试试更短的字词，或换用拼音、假名、罗马音。`
          }
          action={
            searchHits.length ? (
              <Button variant="ghost" size="sm" onClick={() => setFilter('all')}>
                查看全部 {searchHits.length} 条结果
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => updateQuery('')}>
                清空搜索
              </Button>
            )
          }
        />
      ) : (
        <EmptyState
          title="这里还没有动态"
          hint={
            filter === 'all'
              ? '发一条动态，开启社区里的第一次讨论。'
              : '换个话题看看，或发布这个话题的第一条动态。'
          }
          action={
            filter === 'all' ? undefined : (
              <Button variant="ghost" size="sm" onClick={() => setFilter('all')}>
                查看全部动态
              </Button>
            )
          }
        />
      )}
    </PageShell>
  );
}
