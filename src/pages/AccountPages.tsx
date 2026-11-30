import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle, Stat } from '../components/ui';
import { useAuth } from '../lib/auth';
import { loadDictionary, verifyChecksum } from '../lib/dict';
import { supabase } from '../lib/supabase';
import { getDailyStats, type DailyStat } from '../lib/study';
import { errorMessage, formatDate, formatDuration, initials, relativeTime } from '../lib/utils';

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
      <PageTitle
        title="通知"
        sub={unread > 0 ? `${unread} 条未读` : '全部已读'}
        action={
          <div className="row">
            <Link className="btn btn-sm" to="/settings#notifications">
              通知偏好
            </Link>
            <button className="btn btn-sm" type="button" onClick={markAll} disabled={busy || unread === 0}>
              全部已读
            </button>
          </div>
        }
      />

      {error ? <Notice tone="error">{error}</Notice> : null}

      <section className="card card-flush">
        {loading ? (
          <div className="empty">
            <div className="spinner" />
          </div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <div className="card-title">暂无通知</div>
            <div className="small">学习提醒、社区动态与系统消息会出现在这里。</div>
          </div>
        ) : (
          <ul className="notice-list">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className={`notice-item${row.read_at ? '' : ' unread'}`}
                  onClick={() => void open(row)}
                >
                  <span className={`notice-dot${row.read_at ? ' read' : ''}`} />
                  <span className="notice-main">
                    <span className="row" style={{ gap: 8 }}>
                      <strong>{row.title}</strong>
                      <span className="badge">{KIND_LABEL[row.kind] ?? '消息'}</span>
                      <span className="spacer" />
                      <span className="tiny muted">{relativeTime(row.created_at)}</span>
                    </span>
                    {row.body ? <span className="small muted notice-body">{row.body}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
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
    <Page narrow>
      <section className="card profile-head">
        <div className="avatar profile-avatar">{initials(name)}</div>
        <div className="profile-meta">
          <div className="row" style={{ gap: 8 }}>
            <h1 className="profile-name">{name}</h1>
            {isGuest ? <span className="badge badge-warn">访客</span> : <span className="badge badge-brand">正式账号</span>}
          </div>
          <div className="small muted">{isGuest ? '访客数据仅保存在当前浏览器会话' : user?.email ?? '—'}</div>
          <div className="tiny muted">加入于 {formatDate(profile?.created_at ?? user?.created_at)}</div>
        </div>
      </section>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {isGuest ? (
        <Notice tone="warning">
          当前为访客账号。退出后使用邮箱注册即可升级为正式账号；访客期间的学习记录不会自动迁移。
          <button className="btn btn-sm" type="button" onClick={upgrade} disabled={busy} style={{ marginLeft: 10 }}>
            退出并注册
          </button>
        </Notice>
      ) : null}

      <section className="card card-flush menu-card">
        <ul className="menu-list">
          {profileMenu.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="menu-item">
                <span className="menu-text">
                  <strong>{item.label}</strong>
                  <span className="tiny muted">{item.desc}</span>
                </span>
                <span className="menu-arrow">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <button className="btn btn-block" type="button" onClick={leave} disabled={busy}>
        {busy ? '正在退出…' : '退出登录'}
      </button>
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

  function chooseTheme(next: ThemeMode) {
    setTheme(next);
    window.localStorage.setItem('tapin-theme', next);
    applyTheme(next);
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
    <Page narrow>
      <PageTitle title="设置" sub="外观、通知与账号安全" />

      <section className="card stack" id="profile">
        <h2 className="card-title">个人资料</h2>
        <form className="stack-sm" onSubmit={saveProfile}>
          <label className="label">
            昵称
            <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} />
          </label>
          <label className="label">
            时区
            <select className="input" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
              {TIMEZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          {profileError ? <Notice tone="error">{profileError}</Notice> : null}
          {profileMsg ? <Notice tone="success">{profileMsg}</Notice> : null}
          <button className="btn btn-primary" type="submit" disabled={profileBusy}>
            {profileBusy ? '保存中…' : '保存资料'}
          </button>
        </form>
      </section>

      <section className="card stack" id="theme">
        <h2 className="card-title">外观</h2>
        <div className="theme-picker">
          {(
            [
              ['light', '浅色'],
              ['dark', '深色'],
              ['system', '跟随系统'],
            ] as Array<[ThemeMode, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`theme-option${theme === value ? ' active' : ''}`}
              onClick={() => chooseTheme(value)}
            >
              <span className={`theme-swatch swatch-${value}`} />
              {label}
            </button>
          ))}
        </div>
        <p className="small muted">主题保存在本机，不随账号同步。</p>
      </section>

      <section className="card stack" id="notifications">
        <h2 className="card-title">通知偏好</h2>
        <form className="stack-sm" onSubmit={savePrefs}>
          <label className="check-row">
            <input
              type="checkbox"
              checked={prefs.daily_reminder}
              onChange={(event) => setPrefs({ ...prefs, daily_reminder: event.target.checked })}
            />
            <span>
              <strong>每日学习提醒</strong>
              <span className="tiny muted">在设定时间提醒完成当天复习</span>
            </span>
            <input
              className="input input-time"
              type="time"
              value={prefs.daily_reminder_at}
              onChange={(event) => setPrefs({ ...prefs, daily_reminder_at: event.target.value })}
              disabled={!prefs.daily_reminder}
            />
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={prefs.weekly_summary}
              onChange={(event) => setPrefs({ ...prefs, weekly_summary: event.target.checked })}
            />
            <span>
              <strong>每周学习摘要</strong>
              <span className="tiny muted">汇总本周新学、复习与正确率</span>
            </span>
          </label>
          <div className="grid-2">
            <label className="label">
              摘要发送日
              <select
                className="input"
                value={prefs.weekly_day}
                onChange={(event) => setPrefs({ ...prefs, weekly_day: Number(event.target.value) })}
              >
                {['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map((label, index) => (
                  <option key={label} value={index}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="label">
              发送小时
              <select
                className="input"
                value={prefs.weekly_hour}
                onChange={(event) => setPrefs({ ...prefs, weekly_hour: Number(event.target.value) })}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid-2">
            <label className="label">
              免打扰开始
              <select
                className="input"
                value={prefs.dnd_start}
                onChange={(event) => setPrefs({ ...prefs, dnd_start: Number(event.target.value) })}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="label">
              免打扰结束
              <select
                className="input"
                value={prefs.dnd_end}
                onChange={(event) => setPrefs({ ...prefs, dnd_end: Number(event.target.value) })}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="label">
            通知时区
            <select className="input" value={prefs.timezone} onChange={(event) => setPrefs({ ...prefs, timezone: event.target.value })}>
              {TIMEZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          {prefsError ? <Notice tone="error">{prefsError}</Notice> : null}
          {prefsMsg ? <Notice tone="success">{prefsMsg}</Notice> : null}
          <button className="btn btn-primary" type="submit" disabled={prefsBusy}>
            {prefsBusy ? '保存中…' : '保存通知偏好'}
          </button>
        </form>
      </section>

      <section className="card stack" id="security">
        <h2 className="card-title">登录与安全</h2>
        <div className="kv-list">
          <div className="kv-row">
            <span className="muted">登录方式</span>
            <span>{isGuest ? '匿名访客' : '邮箱 + 密码'}</span>
          </div>
          <div className="kv-row">
            <span className="muted">邮箱</span>
            <span>{user?.email ?? '未绑定'}</span>
          </div>
        </div>
        {isGuest ? (
          <Notice tone="warning">访客账号不支持设置密码。退出后使用邮箱注册即可升级。</Notice>
        ) : (
          <form className="stack-sm" onSubmit={savePassword}>
            <label className="label">
              新密码
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="label">
              确认新密码
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={password2}
                onChange={(event) => setPassword2(event.target.value)}
              />
            </label>
            {passwordError ? <Notice tone="error">{passwordError}</Notice> : null}
            {passwordMsg ? <Notice tone="success">{passwordMsg}</Notice> : null}
            <button className="btn" type="submit" disabled={passwordBusy}>
              {passwordBusy ? '更新中…' : '更新密码'}
            </button>
          </form>
        )}
        <button className="btn btn-block" type="button" onClick={leave}>
          退出登录
        </button>
      </section>

      <section className="card stack danger-zone" id="danger">
        <h2 className="card-title">注销账号</h2>
        <p className="small muted">
          注销会永久删除账号、学习记录、笔记、AI 对话与社区消息，无法恢复。请输入「注销」以确认。
        </p>
        <input
          className="input"
          placeholder="输入 注销"
          value={deleteWord}
          onChange={(event) => setDeleteWord(event.target.value)}
        />
        {deleteError ? <Notice tone="error">{deleteError}</Notice> : null}
        <button
          className="btn btn-danger"
          type="button"
          disabled={deleteWord.trim() !== '注销' || deleteBusy}
          onClick={deleteAccount}
        >
          {deleteBusy ? '正在注销…' : '永久注销账号'}
        </button>
      </section>
    </Page>
  );
}

/* ============================================================
 * 总览
 * ============================================================ */

type DeviceRow = { id: string; device_id: string; platform: string; app_version: string | null; last_seen_at: string };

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
        const tables = [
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
        const results = await Promise.all(
          tables.map(([table]) => supabase.from(table).select('*', { count: 'exact', head: true })),
        );
        if (!active) return;
        const next: Record<string, number> = {};
        tables.forEach(([, label], index) => {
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

  return (
    <Page>
      <PageTitle title="账号总览" sub={isGuest ? '访客账号的数据规模' : `${profile?.display_name ?? '学习者'} 的数据档案`} />

      {error ? <Notice tone="error">{error}</Notice> : null}

      <section className="card">
        <div className="row">
          <div>
            <div className="small muted">账号</div>
            <div className="card-title">{profile?.display_name ?? '学习者'}</div>
            <div className="tiny muted">
              {isGuest ? '匿名访客' : user?.email ?? '—'} · 创建于 {formatDate(user?.created_at)}
            </div>
          </div>
          <span className="spacer" />
          <Link className="btn btn-sm" to="/status">
            运行状态
          </Link>
        </div>
      </section>

      <section className="activity-grid activity-grid-3">
        {Object.entries(counts).map(([label, value]) => (
          <Stat key={label} label={label} value={loading ? '…' : value} />
        ))}
      </section>

      <div className="home-columns">
        <section className="card">
          <h2 className="card-title">最近 7 天</h2>
          <div className="grid-3" style={{ marginTop: 12 }}>
            <Stat label="新学" value={totals.newLearned} accent="cyan" />
            <Stat label="复习" value={totals.reviewed} accent="violet" />
            <Stat label="时长" value={formatDuration(totals.ms)} accent="mint" />
          </div>
          <div className="divider" />
          <div className="kv-list">
            <div className="kv-row">
              <span className="muted">答题正确率</span>
              <span>
                {totals.correct + totals.wrong > 0
                  ? `${Math.round((totals.correct / (totals.correct + totals.wrong)) * 100)}%`
                  : '—'}
              </span>
            </div>
            <div className="kv-row">
              <span className="muted">最近活跃</span>
              <span>{stats.length ? stats[stats.length - 1].stat_date : '—'}</span>
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">设备</h2>
          {devices.length === 0 ? (
            <div className="empty empty-compact">
              <div className="small">尚无设备记录。学习或复习后会自动登记。</div>
            </div>
          ) : (
            <ul className="compact-list">
              {devices.map((device) => (
                <li key={device.id} className="list-row">
                  <div className="stack-sm" style={{ gap: 2 }}>
                    <span>{device.platform === 'android' ? 'Android' : 'Web'}</span>
                    <span className="tiny muted mono">{device.device_id.slice(0, 18)}…</span>
                  </div>
                  <span className="spacer" />
                  <span className="tiny muted">{relativeTime(device.last_seen_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}

/* ============================================================
 * 运行状态
 * ============================================================ */

type CheckState = 'ok' | 'warn' | 'fail' | 'run';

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
          setDatasetDetail(`${String(row.title ?? '辞书')} · v${String(row.version ?? '?')} · ${String(row.entry_count ?? '?')} 词 · ${String(row.status ?? '未知')}`);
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
    <Page narrow>
      <PageTitle title="运行状态" sub="客户端环境与后端连接自检" />
      <section className="card card-flush">
        <div className="status-list">
          <div className="status-row">
            <span className="status-name">Supabase 连接</span>
            <span className="status-value">{url ? `已配置 · ${projectRef}` : '未配置'}</span>
            <span className={`status-dot ${url ? 'dot-ok' : 'dot-fail'}`} title={url ? '已配置' : '未配置'} />
          </div>
          <div className="status-row">
            <span className="status-name">客户端密钥</span>
            <span className="status-value">{import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? '已注入（不在页面展示）' : '缺失'}</span>
            <span className={`status-dot ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? 'dot-ok' : 'dot-fail'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">登录状态</span>
            <span className="status-value">
              {authLoading ? '读取中…' : user ? (isGuest ? '匿名访客' : `已登录 · ${user.email ?? ''}`) : '未登录'}
            </span>
            <span className={`status-dot ${user ? 'dot-ok' : 'dot-warn'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">会话有效期</span>
            <span className="status-value">{session?.expires_at ? formatDate(new Date(session.expires_at * 1000), true) : '—'}</span>
            <span className={`status-dot ${session ? 'dot-ok' : 'dot-warn'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">网络</span>
            <span className="status-value">{online ? '在线' : '离线'}</span>
            <span className={`status-dot ${online ? 'dot-ok' : 'dot-fail'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">本地辞书</span>
            <span className="status-value">{dictDetail}</span>
            <span className={`status-dot dot-${dictState === 'ok' ? 'ok' : dictState === 'fail' ? 'fail' : 'warn'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">内容数据集</span>
            <span className="status-value">{datasetDetail}</span>
            <span className={`status-dot dot-${datasetState === 'ok' ? 'ok' : datasetState === 'fail' ? 'fail' : 'warn'}`} />
          </div>
          <div className="status-row">
            <span className="status-name">客户端版本</span>
            <span className="status-value">TAPIN 0.1.0 · React 19 / Vite 6</span>
            <span className="status-dot dot-ok" />
          </div>
        </div>
      </section>
      <Notice tone="info">
        状态页只展示配置是否存在，不显示任何密钥内容。若密钥缺失，应用会在启动时直接提示。
      </Notice>
      <div className="row">
        <Link className="btn btn-sm" to="/overview">
          返回总览
        </Link>
        <button className="btn btn-sm" type="button" onClick={() => window.location.reload()}>
          重新检查
        </button>
      </div>
      <p className="tiny muted">状态标识：{Object.values(stateLabel).join(' / ')}</p>
    </Page>
  );
}
