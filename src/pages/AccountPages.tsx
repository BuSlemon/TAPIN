import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  Divider,
  EmptyState,
  Field,
  Grid,
  Inline,
  List,
  ListRow,
  Notice,
  Page,
  PageHeader,
  Section,
  Segmented,
  Select,
  Spinner,
  Stack,
  StatTile,
  Switch,
  TextInput,
} from '../ui';
import { useAuth } from '../lib/auth';
import { loadDictionary, verifyChecksum } from '../lib/dict';
import { supabase } from '../lib/supabase';
import { getDailyStats, type DailyStat } from '../lib/study';
import { errorMessage, formatDate, formatDuration, relativeTime } from '../lib/utils';

/* ============================================================
 * 通知
 * ============================================================ */

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

const KIND_LABEL: Record<string, string> = {
  system: '系统',
  study: '学习',
  review: '复习',
  community: '社区',
  ai: 'AI',
  account: '账号',
};

export function NotificationsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('notifications')
      .select('id,kind,title,body,link,read_at,created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (loadError) setError(errorMessage(loadError));
    else {
      setRows((data ?? []) as NotificationRow[]);
      setError('');
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  const unread = useMemo(() => rows.filter((row) => !row.read_at).length, [rows]);

  async function markAll() {
    if (busy || unread === 0) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc('mark_notifications_read');
    setBusy(false);
    if (rpcError) {
      setError(errorMessage(rpcError));
      return;
    }
    setRows((list) => list.map((row) => (row.read_at ? row : { ...row, read_at: new Date().toISOString() })));
  }

  async function open(row: NotificationRow) {
    if (!row.read_at) {
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', row.id);
      setRows((list) => list.map((item) => (item.id === row.id ? { ...item, read_at: new Date().toISOString() } : item)));
    }
    if (row.link) navigate(row.link);
  }

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          eyebrow="INBOX"
          title="通知"
          description={unread > 0 ? `${unread} 条未读` : '全部已读'}
          actions={
            <Inline gap="sm">
              <ButtonLink to="/settings#notifications" size="sm">
                通知偏好
              </ButtonLink>
              <Button size="sm" onClick={() => void markAll()} disabled={busy || unread === 0}>
                全部已读
              </Button>
            </Inline>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Card padded={false}>
          {loading ? (
            <div style={{ display: 'grid', placeItems: 'center', padding: 48 }}>
              <Spinner label="加载通知" />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="暂无通知"
              hint="学习提醒、社区动态与系统消息会出现在这里。"
              icon="bell"
            />
          ) : (
            <ul className="tp-list">
              {rows.map((row) => (
                <li key={row.id} className={`tp-list-row${row.read_at ? '' : ' is-unread'}`}>
                  <button type="button" className="tp-list-row__hit" onClick={() => void open(row)}>
                    <span className="tp-list-row__lead">
                      <span
                        className="tp-status-dot"
                        style={row.read_at ? { background: 'var(--t-line-strong)', boxShadow: 'none' } : undefined}
                      />
                    </span>
                    <span className="tp-list-row__body">
                      <span className="tp-list-row__title">{row.title}</span>
                      {row.body ? <span className="tp-list-row__meta">{row.body}</span> : null}
                    </span>
                    <span className="tp-list-row__trail">
                      <Badge>{KIND_LABEL[row.kind] ?? '消息'}</Badge>
                      <span className="tp-caption">{relativeTime(row.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Stack>
    </Page>
  );
}

/* ============================================================
 * 我的
 * ============================================================ */

const profileMenu = [
  { to: '/stats', label: '学习统计', desc: '30 天曲线、正确率与会话记录' },
  { to: '/plan', label: '学习计划', desc: '每日新词与复习额度' },
  { to: '/notes', label: '我的笔记', desc: '语法点、例句与标签' },
  { to: '/custom', label: '自定义词', desc: '补充辞书之外的词条' },
  { to: '/hidden', label: '隐藏词条', desc: '管理不参与学习的词' },
  { to: '/overview', label: '账号总览', desc: '数据规模与设备' },
  { to: '/notifications', label: '通知', desc: '学习提醒与系统消息' },
  { to: '/settings', label: '设置', desc: '主题、偏好与安全' },
  { to: '/status', label: '运行状态', desc: '连接、辞书与版本信息' },
];

export function ProfilePage() {
  const { user, profile, isGuest, signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = profile?.display_name ?? '学习者';

  async function leave() {
    if (busy) return;
    if (!window.confirm('确定退出登录？本地缓存的学习状态会保留，但需要重新登录才能同步。')) return;
    setBusy(true);
    try {
      await signOut();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function upgrade() {
    if (busy) return;
    if (!window.confirm('访客账号无法直接升级。退出后使用邮箱注册，即可获得可跨设备同步的正式账号。是否退出？')) return;
    setBusy(true);
    try {
      await signOut();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader eyebrow="PROFILE" title="我的" description="账号、学习入口与应用设置。" />

        <Card>
          <div className="tp-profile-head">
            <Avatar name={name} size={56} />
            <div style={{ minWidth: 0 }}>
              <Inline gap="sm">
                <span className="tp-profile-head__name">{name}</span>
                {isGuest ? <Badge tone="warning">访客</Badge> : <Badge tone="brand">正式账号</Badge>}
              </Inline>
              <div className="tp-profile-head__meta">
                {isGuest ? '访客数据仅保存在当前浏览器会话' : user?.email ?? '—'}
              </div>
              <div className="tp-profile-head__meta">加入于 {formatDate(profile?.created_at ?? user?.created_at)}</div>
            </div>
          </div>
        </Card>

        {error ? <Notice tone="error">{error}</Notice> : null}

        {isGuest ? (
          <Notice tone="warning" title="当前为访客账号">
            <p>退出后使用邮箱注册即可升级为正式账号；访客期间的学习记录不会自动迁移。</p>
            <div style={{ marginTop: 10 }}>
              <Button size="sm" onClick={() => void upgrade()} disabled={busy}>
                退出并注册
              </Button>
            </div>
          </Notice>
        ) : null}

        <Card padded={false}>
          <List>
            {profileMenu.map((item) => (
              <ListRow key={item.to} to={item.to} title={item.label} meta={item.desc} trail="›" />
            ))}
          </List>
        </Card>

        <Button block onClick={() => void leave()} disabled={busy}>
          {busy ? '正在退出…' : '退出登录'}
        </Button>
      </Stack>
    </Page>
  );
}

/* ============================================================
 * 设置
 * ============================================================ */

type ThemeMode = 'light' | 'dark' | 'system';
type Prefs = {
  daily_reminder: boolean;
  daily_reminder_at: string;
  weekly_summary: boolean;
  weekly_day: number;
  weekly_hour: number;
  dnd_start: number;
  dnd_end: number;
  timezone: string;
};

const DEFAULT_PREFS: Prefs = {
  daily_reminder: false,
  daily_reminder_at: '20:00',
  weekly_summary: true,
  weekly_day: 0,
  weekly_hour: 9,
  dnd_start: 22,
  dnd_end: 8,
  timezone: 'Asia/Shanghai',
};

const TIMEZONES = ['Asia/Shanghai', 'Asia/Tokyo', 'Asia/Hong_Kong', 'Asia/Taipei', 'UTC'];

function applyTheme(mode: ThemeMode) {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#1a1a1a' : '#ffffff');
}

function readTheme(): ThemeMode {
  const saved = window.localStorage.getItem('tapin-theme');
  return saved === 'dark' || saved === 'system' ? saved : 'light';
}

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: `${String(hour).padStart(2, '0')}:00` }));
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function SettingsPage() {
  const { user, profile, isGuest, signOut, updateProfile, updatePassword, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeMode>(readTheme);
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'Asia/Shanghai');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState('');
  const [prefsError, setPrefsError] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [deleteWord, setDeleteWord] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
    setTimezone(profile?.timezone ?? 'Asia/Shanghai');
  }, [profile?.display_name, profile?.timezone]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      const { data } = await supabase
        .from('notification_preferences')
        .select('daily_reminder,daily_reminder_at,weekly_summary,weekly_day,weekly_hour,dnd_start,dnd_end,timezone')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!active || !data) return;
      const row = data as Record<string, unknown>;
      setPrefs({
        daily_reminder: Boolean(row.daily_reminder),
        daily_reminder_at: String(row.daily_reminder_at ?? '20:00').slice(0, 5),
        weekly_summary: Boolean(row.weekly_summary),
        weekly_day: Number(row.weekly_day ?? 0),
        weekly_hour: Number(row.weekly_hour ?? 9),
        dnd_start: Number(row.dnd_start ?? 22),
        dnd_end: Number(row.dnd_end ?? 8),
        timezone: String(row.timezone ?? 'Asia/Shanghai'),
      });
    })();
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (readTheme() === 'system') applyTheme('system');
    };
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);

  function chooseTheme(next: string) {
    const mode = next as ThemeMode;
    setTheme(mode);
    window.localStorage.setItem('tapin-theme', mode);
    applyTheme(mode);
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    const name = displayName.trim();
    if (name.length < 1 || name.length > 60) {
      setProfileError('昵称需要 1–60 个字符');
      return;
    }
    setProfileBusy(true);
    setProfileError('');
    setProfileMsg('');
    try {
      await updateProfile({ display_name: name, timezone });
      await refreshProfile();
      setProfileMsg('资料已保存');
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setProfileBusy(false);
    }
  }

  async function savePrefs(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setPrefsBusy(true);
    setPrefsError('');
    setPrefsMsg('');
    const { error } = await supabase.from('notification_preferences').upsert({
      user_id: user.id,
      ...prefs,
      daily_reminder_at: prefs.daily_reminder_at.length === 5 ? `${prefs.daily_reminder_at}:00` : prefs.daily_reminder_at,
      updated_at: new Date().toISOString(),
    });
    setPrefsBusy(false);
    if (error) setPrefsError(errorMessage(error));
    else setPrefsMsg('通知偏好已保存');
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError('');
    setPasswordMsg('');
    if (password.length < 6) {
      setPasswordError('密码至少需要 6 个字符');
      return;
    }
    if (password !== password2) {
      setPasswordError('两次输入的密码不一致');
      return;
    }
    setPasswordBusy(true);
    try {
      await updatePassword(password);
      setPassword('');
      setPassword2('');
      setPasswordMsg('密码已更新');
    } catch (err) {
      setPasswordError(errorMessage(err));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function deleteAccount() {
    if (deleteBusy) return;
    setDeleteError('');
    setDeleteBusy(true);
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      setDeleteError(errorMessage(error));
      setDeleteBusy(false);
      return;
    }
    try {
      await signOut();
    } catch {
      /* 账号已删除，忽略本地登出错误 */
    }
    navigate('/welcome', { replace: true });
  }

  async function leave() {
    if (!window.confirm('确定退出登录？')) return;
    try {
      await signOut();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setProfileError(errorMessage(err));
    }
  }

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader eyebrow="SETTINGS" title="设置" description="外观、通知与账号安全。" />

        <Section title="个人资料" meta="显示在首页问候语中">
          <form onSubmit={saveProfile}>
            <Stack gap="md">
              <Field label="昵称" htmlFor="settings-name" hint="1–60 个字符">
                <TextInput
                  id="settings-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  maxLength={60}
                />
              </Field>
              <Field label="时区" htmlFor="settings-timezone">
                <Select id="settings-timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                  {TIMEZONES.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </Select>
              </Field>
              {profileError ? <Notice tone="error">{profileError}</Notice> : null}
              {profileMsg ? <Notice tone="success">{profileMsg}</Notice> : null}
              <Button type="submit" variant="primary" disabled={profileBusy}>
                {profileBusy ? '保存中…' : '保存资料'}
              </Button>
            </Stack>
          </form>
        </Section>

        <Section title="外观" meta="主题保存在本机，不随账号同步">
          <Stack gap="sm">
            <Segmented
              label="主题模式"
              value={theme}
              onChange={chooseTheme}
              options={[
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' },
                { value: 'system', label: '跟随系统' },
              ]}
            />
            <p className="tp-small tp-muted">深色主题同样使用黄色品牌色，适合夜间复习。</p>
          </Stack>
        </Section>

        <Section title="通知偏好" meta="学习提醒与每周摘要">
          <form onSubmit={savePrefs} id="notifications">
            <Stack gap="md">
              <Switch
                checked={prefs.daily_reminder}
                onChange={(checked) => setPrefs({ ...prefs, daily_reminder: checked })}
                label="每日学习提醒"
                description="在设定时间提醒完成当天复习"
              />
              <Field label="提醒时间" htmlFor="prefs-time" hint="仅在开启每日提醒时生效">
                <TextInput
                  id="prefs-time"
                  type="time"
                  value={prefs.daily_reminder_at}
                  onChange={(event) => setPrefs({ ...prefs, daily_reminder_at: event.target.value })}
                  disabled={!prefs.daily_reminder}
                />
              </Field>
              <Switch
                checked={prefs.weekly_summary}
                onChange={(checked) => setPrefs({ ...prefs, weekly_summary: checked })}
                label="每周学习摘要"
                description="汇总本周新学、复习与正确率"
              />
              <Grid cols={2}>
                <Field label="摘要发送日" htmlFor="prefs-weekday">
                  <Select
                    id="prefs-weekday"
                    value={prefs.weekly_day}
                    onChange={(event) => setPrefs({ ...prefs, weekly_day: Number(event.target.value) })}
                  >
                    {WEEKDAYS.map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="发送小时" htmlFor="prefs-hour">
                  <Select
                    id="prefs-hour"
                    value={prefs.weekly_hour}
                    onChange={(event) => setPrefs({ ...prefs, weekly_hour: Number(event.target.value) })}
                  >
                    {HOURS.map((hour) => (
                      <option key={hour.value} value={hour.value}>
                        {hour.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid cols={2}>
                <Field label="免打扰开始" htmlFor="prefs-dnd-start">
                  <Select
                    id="prefs-dnd-start"
                    value={prefs.dnd_start}
                    onChange={(event) => setPrefs({ ...prefs, dnd_start: Number(event.target.value) })}
                  >
                    {HOURS.map((hour) => (
                      <option key={hour.value} value={hour.value}>
                        {hour.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="免打扰结束" htmlFor="prefs-dnd-end">
                  <Select
                    id="prefs-dnd-end"
                    value={prefs.dnd_end}
                    onChange={(event) => setPrefs({ ...prefs, dnd_end: Number(event.target.value) })}
                  >
                    {HOURS.map((hour) => (
                      <option key={hour.value} value={hour.value}>
                        {hour.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Field label="通知时区" htmlFor="prefs-timezone">
                <Select
                  id="prefs-timezone"
                  value={prefs.timezone}
                  onChange={(event) => setPrefs({ ...prefs, timezone: event.target.value })}
                >
                  {TIMEZONES.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </Select>
              </Field>
              {prefsError ? <Notice tone="error">{prefsError}</Notice> : null}
              {prefsMsg ? <Notice tone="success">{prefsMsg}</Notice> : null}
              <Button type="submit" variant="primary" disabled={prefsBusy}>
                {prefsBusy ? '保存中…' : '保存通知偏好'}
              </Button>
            </Stack>
          </form>
        </Section>

        <Section title="登录与安全">
          <Stack gap="md">
            <div className="tp-meta-list">
              <div className="tp-meta-list__row">
                <span className="tp-meta-list__label">登录方式</span>
                <span className="tp-meta-list__value">{isGuest ? '匿名访客' : '邮箱 + 密码'}</span>
              </div>
              <div className="tp-meta-list__row">
                <span className="tp-meta-list__label">邮箱</span>
                <span className="tp-meta-list__value">{user?.email ?? '未绑定'}</span>
              </div>
            </div>
            {isGuest ? (
              <Notice tone="warning">访客账号不支持设置密码。退出后使用邮箱注册即可升级。</Notice>
            ) : (
              <form onSubmit={savePassword}>
                <Stack gap="md">
                  <Field label="新密码" htmlFor="settings-password" hint="至少 6 个字符">
                    <TextInput
                      id="settings-password"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </Field>
                  <Field label="确认新密码" htmlFor="settings-password2">
                    <TextInput
                      id="settings-password2"
                      type="password"
                      autoComplete="new-password"
                      value={password2}
                      onChange={(event) => setPassword2(event.target.value)}
                    />
                  </Field>
                  {passwordError ? <Notice tone="error">{passwordError}</Notice> : null}
                  {passwordMsg ? <Notice tone="success">{passwordMsg}</Notice> : null}
                  <Button type="submit" disabled={passwordBusy}>
                    {passwordBusy ? '更新中…' : '更新密码'}
                  </Button>
                </Stack>
              </form>
            )}
            <Button block variant="ghost" onClick={() => void leave()}>
              退出登录
            </Button>
          </Stack>
        </Section>

        <div className="tp-danger-zone" id="danger">
          <h2 className="tp-card-title">注销账号</h2>
          <p className="tp-small tp-muted" style={{ marginTop: 8 }}>
            注销会永久删除账号、学习记录、笔记、AI 对话与社区消息，无法恢复。请输入「注销」以确认。
          </p>
          <div style={{ marginTop: 12 }}>
            <TextInput
              aria-label="输入注销以确认"
              placeholder="输入 注销"
              value={deleteWord}
              onChange={(event) => setDeleteWord(event.target.value)}
            />
          </div>
          {deleteError ? (
            <div style={{ marginTop: 12 }}>
              <Notice tone="error">{deleteError}</Notice>
            </div>
          ) : null}
          <div style={{ marginTop: 12 }}>
            <Button variant="danger" disabled={deleteWord.trim() !== '注销' || deleteBusy} onClick={() => void deleteAccount()}>
              {deleteBusy ? '正在注销…' : '永久注销账号'}
            </Button>
          </div>
        </div>
      </Stack>
    </Page>
  );
}

/* ============================================================
 * 账号总览
 * ============================================================ */

type DeviceRow = {
  id: string;
  device_id: string;
  platform: string;
  app_version: string | null;
  last_seen_at: string;
};

const OVERVIEW_TABLES = [
  ['notes', '笔记'],
  ['custom_entries', '自定义词'],
  ['hidden_entries', '隐藏词'],
  ['review_items', '学习卡'],
  ['study_sessions', '学习会话'],
  ['study_answers', '答题'],
  ['ai_threads', 'AI 对话'],
  ['room_members', '社区房间'],
  ['notifications', '通知'],
] as const;

export function OverviewPage() {
  const { user, profile, isGuest } = useAuth();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [stats, setStats] = useState<DailyStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      try {
        const results = await Promise.all(
          OVERVIEW_TABLES.map(([table]) => supabase.from(table).select('*', { count: 'exact', head: true })),
        );
        if (!active) return;
        const next: Record<string, number> = {};
        OVERVIEW_TABLES.forEach(([, label], index) => {
          next[label] = results[index].count ?? 0;
        });
        setCounts(next);
        const [{ data: deviceRows }, daily] = await Promise.all([
          supabase
            .from('user_devices')
            .select('id,device_id,platform,app_version,last_seen_at')
            .order('last_seen_at', { ascending: false }),
          getDailyStats(7),
        ]);
        if (!active) return;
        setDevices((deviceRows ?? []) as DeviceRow[]);
        setStats(daily);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const totals = useMemo(() => {
    const newLearned = stats.reduce((sum, row) => sum + row.new_learned, 0);
    const reviewed = stats.reduce((sum, row) => sum + row.reviewed, 0);
    const ms = stats.reduce((sum, row) => sum + row.study_ms, 0);
    const correct = stats.reduce((sum, row) => sum + row.correct, 0);
    const wrong = stats.reduce((sum, row) => sum + row.wrong, 0);
    return { newLearned, reviewed, ms, correct, wrong };
  }, [stats]);

  const name = profile?.display_name ?? '学习者';
  const accuracy =
    totals.correct + totals.wrong > 0 ? `${Math.round((totals.correct / (totals.correct + totals.wrong)) * 100)}%` : '—';
  const lastActive = stats.length ? stats[stats.length - 1].stat_date : '—';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          eyebrow="OVERVIEW"
          title="账号总览"
          description={isGuest ? '访客账号的数据规模' : `${name} 的数据档案`}
          actions={
            <ButtonLink to="/status" size="sm">
              运行状态
            </ButtonLink>
          }
        />

        {error ? <Notice tone="error">{error}</Notice> : null}

        <Card>
          <div className="tp-profile-head">
            <Avatar name={name} size={52} />
            <div style={{ minWidth: 0 }}>
              <Inline gap="sm">
                <span className="tp-profile-head__name">{name}</span>
                {isGuest ? <Badge tone="warning">访客</Badge> : <Badge tone="brand">正式账号</Badge>}
              </Inline>
              <div className="tp-profile-head__meta">
                {isGuest ? '匿名访客' : user?.email ?? '—'} · 创建于 {formatDate(user?.created_at)}
              </div>
            </div>
          </div>
        </Card>

        <Grid cols={3}>
          {OVERVIEW_TABLES.map(([table, label]) => (
            <StatTile key={table} label={label} value={loading ? '…' : counts[label] ?? 0} hint={table} />
          ))}
        </Grid>

        <div className="tp-home-split">
          <Section title="最近 7 天" meta="学习节奏">
            <Stack gap="md">
              <Grid cols={3}>
                <StatTile label="新学" value={totals.newLearned} tone="mint" />
                <StatTile label="复习" value={totals.reviewed} tone="violet" />
                <StatTile label="时长" value={formatDuration(totals.ms)} tone="ink" />
              </Grid>
              <Divider />
              <dl className="tp-kv">
                <dt>答题正确率</dt>
                <dd>{accuracy}</dd>
                <dt>最近活跃</dt>
                <dd>{lastActive}</dd>
              </dl>
            </Stack>
          </Section>

          <Section title="设备" meta={`${devices.length} 台`}>
            {loading ? (
              <div style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
                <Spinner label="加载设备" />
              </div>
            ) : devices.length === 0 ? (
              <p className="tp-small tp-muted">尚无设备记录。学习或复习后会自动登记。</p>
            ) : (
              <ul className="tp-list">
                {devices.map((device) => (
                  <li key={device.id} className="tp-list-row">
                    <div className="tp-list-row__hit">
                      <span className="tp-list-row__body">
                        <span className="tp-list-row__title">
                          {device.platform === 'android' ? 'Android' : 'Web'}
                        </span>
                        <span className="tp-list-row__meta">
                          {device.device_id.slice(0, 18)}…
                          {device.app_version ? ` · v${device.app_version}` : ''}
                        </span>
                      </span>
                      <span className="tp-list-row__trail">{relativeTime(device.last_seen_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </Stack>
    </Page>
  );
}

/* ============================================================
 * 运行状态
 * ============================================================ */

type CheckState = 'ok' | 'warn' | 'fail' | 'run';

function dotClass(state: CheckState): string {
  if (state === 'fail') return 'tp-status-dot is-error';
  if (state === 'warn' || state === 'run') return 'tp-status-dot is-warn';
  return 'tp-status-dot';
}

export function StatusPage() {
  const { user, session, isGuest, loading: authLoading } = useAuth();
  const [dictState, setDictState] = useState<CheckState>('run');
  const [dictDetail, setDictDetail] = useState('正在加载本地辞书…');
  const [datasetState, setDatasetState] = useState<CheckState>('run');
  const [datasetDetail, setDatasetDetail] = useState('正在读取内容数据集…');
  const [online, setOnline] = useState(navigator.onLine);

  const url = import.meta.env.VITE_SUPABASE_URL ?? '';
  const projectRef = (() => {
    try {
      return new URL(url).hostname.split('.')[0];
    } catch {
      return '未知';
    }
  })();

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const dict = await loadDictionary();
        const checksum = await verifyChecksum();
        if (!active) return;
        if (checksum.match) {
          setDictState('ok');
          setDictDetail(`${dict.entries.length} 词 · v${dict.version} · SHA-256 校验通过`);
        } else {
          setDictState('warn');
          setDictDetail(`${dict.entries.length} 词 · v${dict.version} · 校验和不一致（本地文件可能被修改）`);
        }
      } catch (err) {
        if (!active) return;
        setDictState('fail');
        setDictDetail(errorMessage(err));
      }
      try {
        const { data, error } = await supabase
          .from('content_datasets')
          .select('title,version,entry_count,status,published_at')
          .eq('id', 'tapin-core-ja-zh')
          .maybeSingle();
        if (!active) return;
        if (error || !data) {
          setDatasetState('fail');
          setDatasetDetail(error ? errorMessage(error) : '未登记内容数据集');
        } else {
          const row = data as Record<string, unknown>;
          setDatasetState(row.status === 'published' ? 'ok' : 'warn');
          setDatasetDetail(
            `${String(row.title ?? '辞书')} · v${String(row.version ?? '?')} · ${String(row.entry_count ?? '?')} 词 · ${String(row.status ?? '未知')}`,
          );
        }
      } catch (err) {
        if (!active) return;
        setDatasetState('fail');
        setDatasetDetail(errorMessage(err));
      }
    })();
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      active = false;
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const stateLabel: Record<CheckState, string> = { ok: '正常', warn: '注意', fail: '异常', run: '检查中' };

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader
          eyebrow="STATUS"
          title="运行状态"
          description="客户端环境与后端连接自检"
          actions={
            <Inline gap="sm">
              <ButtonLink to="/overview" size="sm">
                返回总览
              </ButtonLink>
              <Button size="sm" onClick={() => window.location.reload()}>
                重新检查
              </Button>
            </Inline>
          }
        />

        <Card padded={false}>
          <div className="tp-status-grid">
            <div className="tp-status-item">
              <span className="tp-status-item__label">Supabase 连接</span>
              <span className="tp-status-item__value">
                {url ? `已配置 · ${projectRef}` : '未配置'}
                <span className={url ? 'tp-status-dot' : 'tp-status-dot is-error'} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">客户端密钥</span>
              <span className="tp-status-item__value">
                {import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? '已注入' : '缺失'}
                <span className={import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? 'tp-status-dot' : 'tp-status-dot is-error'} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">登录状态</span>
              <span className="tp-status-item__value">
                {authLoading ? '读取中…' : user ? (isGuest ? '匿名访客' : user.email ?? '已登录') : '未登录'}
                <span className={user ? 'tp-status-dot' : 'tp-status-dot is-warn'} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">会话有效期</span>
              <span className="tp-status-item__value">
                {session?.expires_at ? formatDate(new Date(session.expires_at * 1000), true) : '—'}
                <span className={session ? 'tp-status-dot' : 'tp-status-dot is-warn'} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">网络</span>
              <span className="tp-status-item__value">
                {online ? '在线' : '离线'}
                <span className={online ? 'tp-status-dot' : 'tp-status-dot is-error'} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">本地辞书</span>
              <span className="tp-status-item__value">
                {dictDetail}
                <span className={dotClass(dictState)} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">内容数据集</span>
              <span className="tp-status-item__value">
                {datasetDetail}
                <span className={dotClass(datasetState)} />
              </span>
            </div>
            <div className="tp-status-item">
              <span className="tp-status-item__label">客户端版本</span>
              <span className="tp-status-item__value">
                TAPIN 0.1.0 · React 19 / Vite 6
                <span className="tp-status-dot" />
              </span>
            </div>
          </div>
        </Card>

        <Notice tone="info">
          状态页只展示配置是否存在，不显示任何密钥内容。若密钥缺失，应用会在启动时直接提示。
        </Notice>

        <p className="tp-caption">
          状态标识：{Object.values(stateLabel).join(' / ')}。绿色正常，黄色注意，红色异常。
        </p>
      </Stack>
    </Page>
  );
}
