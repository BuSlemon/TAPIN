/**
 * W0 Mock 数据种子。
 * 仅用于前端演示与验收，不连接任何远程服务。
 */

export const MOCK_USER_ID = '00000000-0000-4000-8000-000000000001';
export const MOCK_PLAN_ID = '00000000-0000-4000-8000-000000000010';
export const MOCK_THREAD_ID = '00000000-0000-4000-8000-000000000020';
export const MOCK_ROOM_ID = '00000000-0000-4000-8000-000000000030';

const now = () => new Date().toISOString();
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
};
const dateKey = (offset = 0) => {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return date.toISOString().slice(0, 10);
};

const entry = (id: string, term: string, reading: string, romaji: string, meaning: string, level: string) => ({
  id,
  term,
  reading,
  romaji,
  pos: '名',
  level,
  meanings: [meaning],
  examples: [],
});

const reviewSeed = [
  entry('ja-0001', '私', 'わたし', 'watashi', '我', 'N5'),
  entry('ja-0003', '人', 'ひと', 'hito', '人', 'N5'),
  entry('ja-0007', '学生', 'がくせい', 'gakusei', '学生', 'N5'),
  entry('ja-0010', '先生', 'せんせい', 'sensei', '老师', 'N5'),
  entry('ja-0015', '日本', 'にほん', 'nihon', '日本', 'N5'),
  entry('ja-0021', '水', 'みず', 'mizu', '水', 'N5'),
  entry('ja-0032', '食べる', 'たべる', 'taberu', '吃', 'N5'),
  entry('ja-0045', '行く', 'いく', 'iku', '去', 'N5'),
];

export function buildSeed(): Record<string, Record<string, unknown>[]> {
  return {
    profiles: [
      {
        id: MOCK_USER_ID,
        display_name: 'TAPIN 学习者',
        avatar_url: null,
        locale: 'zh-CN',
        timezone: 'Asia/Shanghai',
        created_at: daysAgo(30),
        updated_at: now(),
      },
    ],
    study_plans: [
      {
        id: MOCK_PLAN_ID,
        user_id: MOCK_USER_ID,
        name: '我的学习计划',
        daily_new: 10,
        daily_review: 30,
        active: true,
        version: 1,
        created_at: daysAgo(14),
        updated_at: now(),
      },
    ],
    study_plan_days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      id: `plan-day-${weekday}`,
      plan_id: MOCK_PLAN_ID,
      weekday,
      created_at: daysAgo(14),
    })),
    review_items: reviewSeed.map((item, index) => ({
      id: `review-${index + 1}`,
      user_id: MOCK_USER_ID,
      entry_key: item.id,
      entry: item,
      direction: 'jp2zh',
      state: 'review',
      due_at: daysAgo(index === 0 ? 0 : 1),
      stability: 2,
      difficulty: 0.3,
      reps: 1,
      lapses: 0,
      last_grade: 2,
      version: 1,
      created_at: daysAgo(10),
      updated_at: daysAgo(1),
    })),
    study_sessions: [
      {
        id: 'session-history-1',
        user_id: MOCK_USER_ID,
        plan_id: MOCK_PLAN_ID,
        mode: 'mixed',
        status: 'completed',
        new_count: 10,
        review_count: 24,
        correct_count: 31,
        wrong_count: 3,
        duration_ms: 300000,
        started_at: daysAgo(1),
        ended_at: daysAgo(1),
        created_at: daysAgo(1),
      },
    ],
    study_answers: [],
    daily_stats: [6, 5, 4, 3, 2, 1, 0].map((offset, index) => ({
      user_id: MOCK_USER_ID,
      stat_date: dateKey(offset),
      timezone: 'Asia/Shanghai',
      new_learned: [3, 8, 10, 6, 10, 9, 12][index],
      reviewed: [8, 20, 24, 18, 30, 22, 28][index],
      correct: [9, 24, 28, 20, 34, 27, 34][index],
      wrong: [2, 4, 6, 4, 6, 4, 6][index],
      study_ms: [90000, 300000, 360000, 240000, 480000, 330000, 420000][index],
      streak: 6,
      updated_at: daysAgo(offset),
    })),
    notes: [
      {
        id: 'note-1',
        user_id: MOCK_USER_ID,
        entry_key: 'ja-0001',
        title: '私 / わたし',
        body: { type: 'doc', content: [] },
        body_text: '第一人称代词。正式场合也常用「わたくし」。',
        tags: ['代词', 'N5'],
        pinned: true,
        version: 1,
        created_at: daysAgo(5),
        updated_at: daysAgo(5),
      },
      {
        id: 'note-2',
        user_id: MOCK_USER_ID,
        entry_key: null,
        title: 'て形复习',
        body: { type: 'doc', content: [] },
        body_text: '动词て形：五段动词うつる→って，く→いて，ぐ→いで。',
        tags: ['语法', '动词'],
        pinned: false,
        version: 1,
        created_at: daysAgo(3),
        updated_at: daysAgo(2),
      },
    ],
    custom_entries: [
      {
        id: 'custom-1',
        user_id: MOCK_USER_ID,
        term: '推し',
        reading: 'おし',
        meaning: '支持的偶像或角色',
        pos: '名',
        tags: ['网络用语'],
        examples: [{ jp: '彼は私の推しです。', zh: '他是我推的偶像。' }],
        version: 1,
        created_at: daysAgo(4),
        updated_at: daysAgo(4),
      },
    ],
    hidden_entries: [],
    ai_threads: [
      {
        id: MOCK_THREAD_ID,
        user_id: MOCK_USER_ID,
        title: '日语学习对话',
        archived: false,
        last_message_at: daysAgo(1),
        created_at: daysAgo(1),
        updated_at: daysAgo(1),
      },
    ],
    ai_messages: [
      {
        id: 'ai-msg-1',
        thread_id: MOCK_THREAD_ID,
        user_id: MOCK_USER_ID,
        role: 'user',
        content: { text: '「食べる」是什么意思？' },
        tokens: 0,
        created_at: daysAgo(1),
      },
      {
        id: 'ai-msg-2',
        thread_id: MOCK_THREAD_ID,
        user_id: MOCK_USER_ID,
        role: 'assistant',
        content: { text: '「食べる（たべる）」是“吃”的意思，五段动词。例：ご飯を食べる。' },
        tokens: 0,
        created_at: daysAgo(1),
      },
    ],
    ai_usage_daily: [
      { user_id: MOCK_USER_ID, usage_date: dateKey(), requests: 3, input_tokens: 120, output_tokens: 240 },
    ],
    rooms: [
      {
        id: MOCK_ROOM_ID,
        slug: 'n5-study-room',
        name: 'N5 学习室',
        topic: '每天十分钟，一起背单词',
        visibility: 'public',
        owner_id: MOCK_USER_ID,
        ai_enabled: true,
        ai_config: { provider: 'official', model: 'tapin-coach', persona: '耐心的日语助教' },
        member_count: 2,
        created_at: daysAgo(8),
        updated_at: daysAgo(1),
      },
      {
        id: '00000000-0000-4000-8000-000000000031',
        slug: 'reading-club',
        name: '日语阅读角',
        topic: '短篇阅读与语法讨论',
        visibility: 'public',
        owner_id: '00000000-0000-4000-8000-000000000002',
        ai_enabled: true,
        ai_config: { provider: 'official', model: 'tapin-coach', persona: '阅读课助教' },
        member_count: 1,
        created_at: daysAgo(6),
        updated_at: daysAgo(2),
      },
    ],
    room_members: [
      { room_id: MOCK_ROOM_ID, user_id: MOCK_USER_ID, role: 'owner', joined_at: daysAgo(8) },
      { room_id: MOCK_ROOM_ID, user_id: '00000000-0000-4000-8000-000000000002', role: 'member', joined_at: daysAgo(7) },
      { room_id: '00000000-0000-4000-8000-000000000031', user_id: '00000000-0000-4000-8000-000000000002', role: 'owner', joined_at: daysAgo(6) },
    ],
    room_messages: [
      {
        id: 'room-msg-1',
        room_id: MOCK_ROOM_ID,
        user_id: '00000000-0000-4000-8000-000000000002',
        kind: 'text',
        body: { text: '今天复习了 20 个 N5 单词。' },
        seq: 1,
        created_at: daysAgo(1),
      },
      {
        id: 'room-msg-2',
        room_id: MOCK_ROOM_ID,
        user_id: MOCK_USER_ID,
        kind: 'text',
        body: { text: '一起加油！' },
        seq: 2,
        created_at: daysAgo(1),
      },
    ],
    room_read_state: [],
    notifications: [
      {
        id: 'notification-1',
        user_id: MOCK_USER_ID,
        kind: 'study',
        title: '今日复习到期',
        body: '你有 8 个单词等待复习。',
        link: '/review',
        read_at: null,
        created_at: daysAgo(0),
      },
      {
        id: 'notification-2',
        user_id: MOCK_USER_ID,
        kind: 'system',
        title: 'W0 前端演示模式',
        body: '当前使用本地 Mock 数据，不会连接远程服务。',
        link: null,
        read_at: null,
        created_at: daysAgo(1),
      },
    ],
    user_devices: [],
    notification_preferences: [
      {
        user_id: MOCK_USER_ID,
        android_enabled: false,
        web_push_enabled: false,
        review_reminder: true,
        updated_at: now(),
      },
    ],
    content_datasets: [
      {
        id: 'tapin-core-ja-zh',
        kind: 'dictionary',
        title: 'TAPIN 核心日汉辞书',
        description: 'W0 本地演示辞书',
        version: '1.0.0',
        checksum: null,
        entry_count: 200,
        status: 'published',
        published_at: daysAgo(10),
        created_at: daysAgo(10),
        updated_at: daysAgo(10),
      },
    ],
    content_versions: [
      {
        id: 'version-1',
        dataset_id: 'tapin-core-ja-zh',
        version: '1.0.0',
        entry_count: 200,
        status: 'published',
        released_at: daysAgo(10),
        created_at: daysAgo(10),
      },
    ],
  };
}
