/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * W0 本地 Mock 适配器。
 *
 * 目标：没有 Supabase 环境变量时，应用仍可完整运行、演示与验收。
 * 只实现页面实际使用的查询子集；真实后端接入时改由官方客户端提供同名能力。
 */
import { buildSeed, MOCK_PLAN_ID, MOCK_USER_ID } from './seed';

type Row = Record<string, any>;
type Db = Record<string, Row[]>;

const DB_KEY = 'tapin.mock.db.v2';
const SESSION_KEY = 'tapin.mock.session.v1';
const ACCESS_TOKEN = 'mock-access-token';

let memoryDb: Db | null = null;

function loadDb(): Db {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Db;
      memoryDb = parsed;
      return parsed;
    }
  } catch {
    // 损坏的本地数据直接重建
  }
  memoryDb = buildSeed();
  saveDb();
  return memoryDb;
}

function saveDb() {
  if (!memoryDb) return;
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(memoryDb));
  } catch (error) {
    console.warn('Mock 数据写入本地存储失败，将仅保存在内存中', error);
  }
}

function tableRows(table: string): Row[] {
  const db = loadDb();
  if (!db[table]) db[table] = [];
  return db[table];
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `mock-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nowIso() {
  return new Date().toISOString();
}

type Filter = { op: string; column: string; value: unknown };
type Order = { column: string; ascending: boolean };
type Mode = 'select' | 'insert' | 'update' | 'delete' | 'upsert';

function comparable(value: unknown): number | string {
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  const text = String(value ?? '');
  const time = Date.parse(text);
  return Number.isNaN(time) ? text : time;
}

function matches(row: Row, filter: Filter): boolean {
  const current = row[filter.column];
  const value = filter.value;
  switch (filter.op) {
    case 'eq':
      return current === value || String(current ?? '') === String(value ?? '');
    case 'neq':
      return !(current === value || String(current ?? '') === String(value ?? ''));
    case 'gt':
      return comparable(current) > comparable(value);
    case 'gte':
      return comparable(current) >= comparable(value);
    case 'lt':
      return comparable(current) < comparable(value);
    case 'lte':
      return comparable(current) <= comparable(value);
    case 'is':
      if (value === null) return current === null || current === undefined;
      return current === value;
    case 'in':
      return Array.isArray(value) && value.some((item) => String(item) === String(current ?? ''));
    case 'like':
    case 'ilike': {
      const pattern = String(value ?? '')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*')
        .replace(/_/g, '.');
      const flags = filter.op === 'ilike' ? 'i' : '';
      return new RegExp(`^${pattern}$`, flags).test(String(current ?? ''));
    }
    default:
      return true;
  }
}

class MockQuery implements PromiseLike<{ data: any; error: any; count: number | null }> {
  private mode: Mode = 'select';
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private limitCount: number | null = null;
  private payload: Row[] = [];
  private conflictKeys: string[] = [];
  private ignoreDuplicates = false;
  private singleMode: 'none' | 'single' | 'maybe' = 'none';
  private head = false;

  constructor(private table: string) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    if (this.mode === 'select') this.mode = 'select';
    if (options?.head) this.head = true;
    return this;
  }

  insert(rows: Row | Row[]) {
    this.mode = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  upsert(rows: Row | Row[], options?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.mode = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.conflictKeys = (options?.onConflict ?? 'id').split(',').map((key) => key.trim());
    this.ignoreDuplicates = Boolean(options?.ignoreDuplicates);
    return this;
  }

  update(patch: Row) {
    this.mode = 'update';
    this.payload = [patch];
    return this;
  }

  delete() {
    this.mode = 'delete';
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ op: 'eq', column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ op: 'neq', column, value });
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push({ op: 'gt', column, value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push({ op: 'gte', column, value });
    return this;
  }

  lt(column: string, value: unknown) {
    this.filters.push({ op: 'lt', column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ op: 'lte', column, value });
    return this;
  }

  is(column: string, value: unknown) {
    this.filters.push({ op: 'is', column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ op: 'in', column, value: values });
    return this;
  }

  like(column: string, pattern: string) {
    this.filters.push({ op: 'like', column, value: pattern });
    return this;
  }

  ilike(column: string, pattern: string) {
    this.filters.push({ op: 'ilike', column, value: pattern });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybe';
    return this;
  }

  private filtered(rows: Row[]) {
    return rows.filter((row) => this.filters.every((filter) => matches(row, filter)));
  }

  private sorted(rows: Row[]) {
    const output = [...rows];
    for (let index = this.orders.length - 1; index >= 0; index -= 1) {
      const { column, ascending } = this.orders[index];
      output.sort((a, b) => {
        const left = comparable(a[column]);
        const right = comparable(b[column]);
        if (left === right) return 0;
        return (left > right ? 1 : -1) * (ascending ? 1 : -1);
      });
    }
    return output;
  }

  private execute(): { data: any; error: any; count: number | null } {
    const rows = tableRows(this.table);
    let result: Row[] = [];
    let count: number | null = null;

    if (this.mode === 'insert') {
      result = this.payload.map((item) => {
        const row: Row = {
          id: item.id ?? uuid(),
          created_at: item.created_at ?? nowIso(),
          ...item,
        };
        if (this.table === 'profiles' && !row.updated_at) row.updated_at = nowIso();
        rows.push(row);
        return row;
      });
      saveDb();
    } else if (this.mode === 'upsert') {
      for (const item of this.payload) {
        const existing = rows.find((row) => this.conflictKeys.every((key) => String(row[key]) === String(item[key])));
        if (existing) {
          if (this.ignoreDuplicates) continue;
          Object.assign(existing, item, { updated_at: nowIso() });
          result.push(existing);
        } else {
          const row: Row = { id: item.id ?? uuid(), created_at: item.created_at ?? nowIso(), ...item };
          rows.push(row);
          result.push(row);
        }
      }
      saveDb();
    } else if (this.mode === 'update') {
      const patch = this.payload[0] ?? {};
      for (const row of this.filtered(rows)) {
        Object.assign(row, patch, { updated_at: nowIso() });
        result.push(row);
      }
      saveDb();
    } else if (this.mode === 'delete') {
      const matched = new Set(this.filtered(rows));
      result = rows.filter((row) => matched.has(row));
      const kept = rows.filter((row) => !matched.has(row));
      rows.length = 0;
      rows.push(...kept);
      saveDb();
    } else {
      const selected = this.sorted(this.filtered(rows));
      count = selected.length;
      result = this.limitCount != null ? selected.slice(0, this.limitCount) : selected;
    }

    if (this.head) return { data: null, error: null, count };

    if (this.singleMode !== 'none') {
      const row = result[0] ?? null;
      if (!row && this.singleMode === 'single') {
        return { data: null, error: { message: `未找到 ${this.table} 记录`, code: 'PGRST116' }, count };
      }
      return { data: row, error: null, count };
    }

    return { data: result, error: null, count };
  }

  then<TResult1 = { data: any; error: any; count: number | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: any; count: number | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    try {
      return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
    } catch (error) {
      return Promise.reject(error).then(onfulfilled, onrejected);
    }
  }
}

type AuthUser = {
  id: string;
  aud: string;
  role: string;
  email: string;
  created_at: string;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
  is_anonymous: boolean;
};

type MockSession = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at: number;
  token_type: string;
  user: AuthUser;
};

type AuthListener = (event: string, session: MockSession | null) => void;

function makeUser(email: string, anonymous = false): AuthUser {
  return {
    id: MOCK_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: anonymous ? 'guest@tapin.local' : email,
    created_at: nowIso(),
    app_metadata: { provider: anonymous ? 'anonymous' : 'email' },
    user_metadata: { display_name: anonymous ? '访客学习者' : email.split('@')[0] },
    is_anonymous: anonymous,
  };
}

function makeSession(user: AuthUser): MockSession {
  return {
    access_token: ACCESS_TOKEN,
    refresh_token: 'mock-refresh-token',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user,
  };
}

class MockAuth {
  private listeners = new Set<AuthListener>();

  private read(): MockSession | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as MockSession) : null;
    } catch {
      return null;
    }
  }

  private write(session: MockSession | null) {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
    for (const listener of this.listeners) listener(session ? 'SIGNED_IN' : 'SIGNED_OUT', session);
  }

  async getSession() {
    return { data: { session: this.read() }, error: null };
  }

  async getUser() {
    return { data: { user: this.read()?.user ?? null }, error: null };
  }

  onAuthStateChange(callback: AuthListener) {
    this.listeners.add(callback);
    setTimeout(() => callback('INITIAL_SESSION', this.read()), 0);
    return { data: { subscription: { unsubscribe: () => this.listeners.delete(callback) } } };
  }

  async signInWithPassword(input: { email: string; password: string }) {
    const session = makeSession(makeUser(input.email));
    this.write(session);
    return { data: { user: session.user, session }, error: null };
  }

  async signInWithOtp(_input: { email: string }) {
    return { data: { user: null, session: null }, error: null };
  }

  async signUp(input: { email: string }) {
    const user = makeUser(input.email);
    const session = makeSession(user);
    const profiles = tableRows('profiles');
    if (!profiles.some((row) => row.id === user.id)) {
      profiles.push({
        id: user.id,
        display_name: input.email.split('@')[0],
        avatar_url: null,
        locale: 'zh-CN',
        timezone: 'Asia/Shanghai',
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      saveDb();
    }
    this.write(session);
    return { data: { user, session }, error: null };
  }

  async signInAnonymously() {
    const session = makeSession(makeUser('', true));
    this.write(session);
    return { data: { user: session.user, session }, error: null };
  }

  async signOut() {
    this.write(null);
    return { error: null };
  }

  async updateUser(patch: Record<string, unknown>) {
    const session = this.read();
    if (!session) return { data: { user: null }, error: { message: '未登录' } };
    session.user = { ...session.user, user_metadata: { ...session.user.user_metadata, ...patch } };
    this.write(session);
    return { data: { user: session.user }, error: null };
  }

  async resetPasswordForEmail() {
    return { data: {}, error: null };
  }
}

function currentUserId(): string {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const session = raw ? (JSON.parse(raw) as MockSession) : null;
    return session?.user.id ?? MOCK_USER_ID;
  } catch {
    return MOCK_USER_ID;
  }
}

const roomListeners = new Map<string, Set<(row: Row) => void>>();

function callRpc(name: string, args: Record<string, any> = {}) {
  const db = loadDb();
  const userId = currentUserId();
  const rows = (table: string) => {
    if (!db[table]) db[table] = [];
    return db[table];
  };

  switch (name) {
    case 'record_device': {
      const devices = rows('user_devices');
      const existing = devices.find((row) => row.device_id === args.p_device_id);
      if (existing) {
        existing.last_seen_at = nowIso();
        existing.platform = args.p_platform;
      } else {
        devices.push({
          id: uuid(),
          user_id: userId,
          device_id: args.p_device_id,
          platform: args.p_platform,
          app_version: args.p_app_version,
          last_seen_at: nowIso(),
          created_at: nowIso(),
        });
      }
      saveDb();
      return { data: null, error: null };
    }
    case 'create_room': {
      const id = uuid();
      const slug = `room-${id.slice(0, 8)}`;
      const room: Row = {
        id,
        slug,
        name: args.p_name,
        topic: args.p_topic ?? '',
        visibility: args.p_visibility ?? 'public',
        owner_id: userId,
        ai_enabled: true,
        ai_config: { provider: 'official', model: 'tapin-coach', persona: '耐心的日语助教' },
        member_count: 1,
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      rows('rooms').push(room);
      rows('room_members').push({ room_id: id, user_id: userId, role: 'owner', joined_at: nowIso() });
      saveDb();
      return { data: room, error: null };
    }
    case 'join_room': {
      const room = rows('rooms').find((row) => row.id === args.p_room_id);
      if (!room) return { data: null, error: { message: '房间不存在' } };
      const members = rows('room_members');
      if (!members.some((row) => row.room_id === room.id && row.user_id === userId)) {
        members.push({ room_id: room.id, user_id: userId, role: 'member', joined_at: nowIso() });
        room.member_count = Number(room.member_count ?? 0) + 1;
        saveDb();
      }
      return { data: null, error: null };
    }
    case 'leave_room': {
      const room = rows('rooms').find((row) => row.id === args.p_room_id);
      const members = rows('room_members');
      const index = members.findIndex((row) => row.room_id === args.p_room_id && row.user_id === userId);
      if (index >= 0) {
        members.splice(index, 1);
        if (room) room.member_count = Math.max(0, Number(room.member_count ?? 1) - 1);
        saveDb();
      }
      return { data: null, error: null };
    }
    case 'send_room_message': {
      const message: Row = {
        id: uuid(),
        room_id: args.p_room_id,
        user_id: userId,
        kind: args.p_kind ?? 'text',
        body: args.p_body ?? {},
        seq: rows('room_messages').length + 1,
        created_at: nowIso(),
      };
      rows('room_messages').push(message);
      saveDb();
      const listeners = roomListeners.get(String(args.p_room_id));
      if (listeners) for (const listener of listeners) listener(message);
      return { data: message, error: null };
    }
    case 'mark_room_read': {
      const state = rows('room_read_state');
      const existing = state.find((row) => row.room_id === args.p_room_id && row.user_id === userId);
      if (existing) existing.last_read_at = nowIso();
      else state.push({ room_id: args.p_room_id, user_id: userId, last_read_at: nowIso() });
      saveDb();
      return { data: null, error: null };
    }
    case 'mark_notifications_read': {
      for (const row of rows('notifications')) {
        if (row.user_id === userId && !row.read_at) row.read_at = nowIso();
      }
      saveDb();
      return { data: null, error: null };
    }
    case 'finish_study_session': {
      const session = rows('study_sessions').find((row) => row.id === args.p_session_id);
      if (session) {
        session.status = 'completed';
        session.ended_at = nowIso();
        session.duration_ms = args.p_duration_ms;
        const answers = rows('study_answers').filter((row) => row.session_id === session.id);
        session.correct_count = answers.filter((row) => row.correct).length;
        session.wrong_count = answers.filter((row) => !row.correct).length;
        const today = new Date().toISOString().slice(0, 10);
        const stats = rows('daily_stats');
        let stat = stats.find((row) => row.user_id === userId && row.stat_date === today);
        if (!stat) {
          stat = {
            user_id: userId,
            stat_date: today,
            timezone: 'Asia/Shanghai',
            new_learned: 0,
            reviewed: 0,
            correct: 0,
            wrong: 0,
            study_ms: 0,
            streak: 1,
            updated_at: nowIso(),
          };
          stats.push(stat);
        }
        stat.new_learned = Number(stat.new_learned ?? 0) + Number(session.new_count ?? 0);
        stat.reviewed = Number(stat.reviewed ?? 0) + Number(session.review_count ?? 0);
        stat.correct = Number(stat.correct ?? 0) + Number(session.correct_count ?? 0);
        stat.wrong = Number(stat.wrong ?? 0) + Number(session.wrong_count ?? 0);
        stat.study_ms = Number(stat.study_ms ?? 0) + Number(args.p_duration_ms ?? 0);
        stat.updated_at = nowIso();
        saveDb();
      }
      return { data: null, error: null };
    }
    case 'delete_my_account': {
      for (const key of Object.keys(db)) {
        if (key === 'content_datasets' || key === 'content_versions') continue;
        db[key] = db[key].filter((row) => row.user_id !== userId && row.owner_id !== userId);
      }
      saveDb();
      return { data: null, error: null };
    }
    default:
      return { data: null, error: null };
  }
}

class MockChannel {
  private handlers: { room: string; callback: (row: Row) => void }[] = [];

  constructor(private room: string) {}

  on(_type: string, filter: { filter?: string } | undefined, callback: (payload: { new: Row }) => void) {
    const match = filter?.filter?.match(/room_id=eq\.(.+)$/);
    const room = match?.[1] ?? this.room;
    this.handlers.push({ room, callback: (row) => callback({ new: row }) });
    return this;
  }

  subscribe() {
    for (const handler of this.handlers) {
      if (!roomListeners.has(handler.room)) roomListeners.set(handler.room, new Set());
      roomListeners.get(handler.room)?.add(handler.callback);
    }
    return this;
  }

  unsubscribe() {
    for (const handler of this.handlers) roomListeners.get(handler.room)?.delete(handler.callback);
  }
}

const mockAuth = new MockAuth();

export function createMockSupabase() {
  return {
    auth: mockAuth,
    from(table: string) {
      return new MockQuery(table);
    },
    rpc(name: string, args?: Record<string, unknown>) {
      return Promise.resolve(callRpc(name, (args ?? {}) as Record<string, any>));
    },
    channel(name: string) {
      return new MockChannel(name.replace(/^room:/, ''));
    },
    removeChannel(channel: MockChannel) {
      channel.unsubscribe();
      return Promise.resolve('ok');
    },
    functions: {
      async invoke(name: string, options?: { body?: Record<string, unknown> }) {
        if (name === 'ai-chat') {
          const message = String(options?.body?.message ?? '');
          const meaningRequest = /什么意思|是什么意思|怎么用|解释/.test(message);
          const reply = meaningRequest
            ? `「${message.replace(/[「」？?]/g, '').slice(0, 12)}」在 TAPIN 词库中可按词性拆解。当前为本地 Mock 演示回复：建议先看单词原型，再通过下方短语理解活用。`
            : `这是本地 Mock 模式的 AI 回复。你刚才说：“${message.slice(0, 80)}”。接入真实 AI 后，这里会返回结合当前词库与笔记上下文的回答。`;
          await new Promise((resolve) => setTimeout(resolve, 500));
          return { data: { reply }, error: null };
        }
        return { data: null, error: null };
      },
    },
    __mock: true,
    mockPlanId: MOCK_PLAN_ID,
  };
}
