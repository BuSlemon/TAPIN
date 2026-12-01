/* 社区动态的本地存储：帖子、点赞与评论全部保存在本机浏览器，
 * 不上传云端，也不伪造其他用户。首次打开时写入三条官方引导帖。 */

export type CommunityTopic = 'talk' | 'checkin' | 'question' | 'share';

export interface CommunityComment {
  id: string;
  author: string;
  body: string;
  createdAt: number;
  mine: boolean;
}

export interface CommunityPost {
  id: string;
  author: string;
  official: boolean;
  /** 本机用户发布的动态：只有自己的动态允许删除。 */
  mine: boolean;
  topic: CommunityTopic;
  body: string;
  createdAt: number;
  liked: boolean;
  likes: number;
  comments: CommunityComment[];
}

export const COMMUNITY_STORAGE_KEY = 'tapin.community.feed.v1';

export const COMMUNITY_TOPIC_LABELS: Record<CommunityTopic, string> = {
  talk: '讨论',
  checkin: '打卡',
  question: '提问',
  share: '分享'
};

const TOPIC_IDS: CommunityTopic[] = ['talk', 'checkin', 'question', 'share'];

export function isCommunityTopic(value: unknown): value is CommunityTopic {
  return typeof value === 'string' && (TOPIC_IDS as string[]).includes(value);
}

export function newCommunityId(prefix = 'post'): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}-${uuid}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formatCommunityTime(createdAt: number, now = Date.now()): string {
  const diff = Math.max(0, now - createdAt);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;

  const date = new Date(createdAt);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const dayOfMonth = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

function seedPosts(now: number): CommunityPost[] {
  return [
    {
      id: 'seed-welcome',
      author: 'TAPIN 社区',
      official: true,
      mine: false,
      topic: 'talk',
      body: '欢迎来到 TAPIN 社区。\n这里可以发学习打卡、提问，或分享你用 TAPIN 的心得。发帖、点赞和评论都保存在本机浏览器里。',
      createdAt: now - 2 * 60 * 60_000,
      liked: false,
      likes: 0,
      comments: [
        {
          id: 'seed-welcome-reply',
          author: 'TAPIN 社区',
          body: '发帖后可以在动态下方继续评论讨论。',
          createdAt: now - 90 * 60_000,
          mine: false
        }
      ]
    },
    {
      id: 'seed-topic',
      author: 'TAPIN 社区',
      official: true,
      mine: false,
      topic: 'talk',
      body: '本周话题：你最近在背哪一组词？\n在评论里留下词书名称和进度，看看有没有同路人。',
      createdAt: now - 26 * 60 * 60_000,
      liked: false,
      likes: 0,
      comments: []
    },
    {
      id: 'seed-tip',
      author: 'TAPIN 社区',
      official: true,
      mine: false,
      topic: 'share',
      body: '小技巧：在辞书里勾选句子中的任意单词，展开的词卡可以看释义、发音和笔记；点卡片外侧或按 Esc 会淡出关闭。',
      createdAt: now - 3 * 24 * 60 * 60_000,
      liked: false,
      likes: 0,
      comments: []
    }
  ];
}

function normalizeComment(value: unknown): CommunityComment | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.body !== 'string' || !raw.body.trim()) return null;
  if (typeof raw.author !== 'string' || !raw.author.trim()) return null;
  return {
    id: raw.id,
    author: raw.author,
    body: raw.body,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    mine: raw.mine === true
  };
}

function normalizePost(value: unknown): CommunityPost | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.body !== 'string' || !raw.body.trim()) return null;
  if (typeof raw.author !== 'string' || !raw.author.trim()) return null;

  const comments = Array.isArray(raw.comments)
    ? raw.comments.map(normalizeComment).filter((item): item is CommunityComment => item !== null)
    : [];

  return {
    id: raw.id,
    author: raw.author,
    official: raw.official === true,
    mine: raw.mine === true,
    topic: isCommunityTopic(raw.topic) ? raw.topic : 'talk',
    body: raw.body,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    liked: raw.liked === true,
    likes: typeof raw.likes === 'number' && raw.likes > 0 ? Math.floor(raw.likes) : 0,
    comments
  };
}

/** 读取社区动态；没有存档时写入官方引导帖。 */
export function loadCommunityPosts(now = Date.now()): CommunityPost[] {
  try {
    const raw = globalThis.localStorage?.getItem(COMMUNITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { posts?: unknown };
      if (Array.isArray(parsed?.posts)) {
        return parsed.posts
          .map(normalizePost)
          .filter((item): item is CommunityPost => item !== null);
      }
    }
  } catch {
    /* 存档损坏或浏览器禁用存储时，回退到引导帖。 */
  }

  const seeded = seedPosts(now);
  saveCommunityPosts(seeded);
  return seeded;
}

export function saveCommunityPosts(posts: CommunityPost[]): void {
  try {
    globalThis.localStorage?.setItem(COMMUNITY_STORAGE_KEY, JSON.stringify({ posts }));
  } catch {
    /* 存储不可用时保持当前内存状态，不阻断界面。 */
  }
}
