import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import type { Variants } from 'framer-motion';
import {
  Badge,
  Button,
  Empty,
  Field,
  Icon,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  Spinner,
  useConfirm,
  useToast,
  cx,
} from '../ds';
import type { IconName } from '../ds';
import { useMotionPrefs } from '../motion';
import { ease, spring } from '../motion/tokens';
import { useAuth } from '../lib/auth';
import { loadDictionary, verifyChecksum } from '../lib/dict';
import { supabase } from '../lib/supabase';
import {
  WEEKDAY_LABELS,
  ensurePlan,
  getDailyStats,
  getPlanDays,
  getTodayStat,
  savePlan,
  type DailyStat,
  type StudyPlan,
} from '../lib/study';
import {
  errorMessage,
  formatDate,
  formatDuration,
  initials,
  localDateKey,
  percent,
  relativeTime,
} from '../lib/utils';
import '../styles/account.css';

/* ============================================================
 * 通用小件
 * ============================================================ */

function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const { reduced } = useMotionPrefs();
  const motionValue = useMotionValue(0);
  const [display, setDisplay] = useState(reduced ? value : 0);

  useEffect(() => {
    const unsubscribe = motionValue.on('change', (latest) => setDisplay(latest));
    const controls = animate(motionValue, value, {
      duration: reduced ? 0 : 0.55,
      ease: ease.out,
    });
    return () => {
      unsubscribe();
      controls.stop();
    };
  }, [motionValue, value, reduced]);

  return (
    <span className="num">
      {Math.round(display)}
      {suffix}
    </span>
  );
}

function SettingsPanel({
  title,
  meta,
  children,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Panel className={cx('acct-section', className)}>
      <div className="section-title">
        <span>{title}</span>
        {meta ? <span className="small muted">{meta}</span> : null}
      </div>
      {children}
    </Panel>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
}) {
  const { reduced } = useMotionPrefs();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cx('acct-switch-row', checked && 'is-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="acct-switch-row__text">
        <span className="acct-switch-row__label">{label}</span>
        {description ? <span className="acct-switch-row__desc">{description}</span> : null}
      </span>
      <span className={cx('acct-switch-row__track', checked && 'is-on')} aria-hidden="true">
        <motion.span
          className="acct-switch-row__knob"
          animate={{ x: checked ? 18 : 0 }}
          transition={reduced ? { duration: 0 } : spring.soft}
        />
      </span>
    </button>
  );
}

function readStorage(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 存储被禁用时仅保留内存状态 */
  }
}

function readSwitch(key: string): boolean {
  return readStorage(key, '1') !== '0';
}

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

const KIND_ICON: Record<string, IconName> = {
  system: 'info',
  study: 'book',
  review: 'refresh',
  community: 'users',
  ai: 'sparkle',
  account: 'user',
};

export function NotificationsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: loadError } = await supabase
        .from('notifications')
        .select('id,kind,title,body,link,read_at,created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!active) return;
      if (loadError) setError(errorMessage(loadError));
      else setRows((data ?? []) as NotificationRow[]);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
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
    <div className="page page--narrow">
      <div className="page-stack">
        <PageHeader
          eyebrow="INBOX"
          title="通知"
          subtitle={unread > 0 ? `${unread} 条未读` : '全部已读'}
          actions={
            <>
              <Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/settings?tab=notify">
                <Icon name="bell" size={16} />
                通知偏好
              </Link>
              <Button size="sm" onClick={() => void markAll()} disabled={busy || unread === 0} loading={busy}>
                全部已读
              </Button>
            </>
          }
        />

        {error ? <Notice tone="wrong">{error}</Notice> : null}

        <Panel className="acct-list-panel">
          {loading ? (
            <div className="acct-center">
              <Spinner />
            </div>
          ) : rows.length === 0 ? (
            <Empty icon="bell" title="暂无通知" action={<Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/settings?tab=notify">调整通知偏好</Link>}>
              学习提醒、社区动态与系统消息会出现在这里。
            </Empty>
          ) : (
            <ul className="acct-notify">
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={cx('acct-notify__row', !row.read_at && 'is-unread')}
                    onClick={() => void open(row)}
                  >
                    <span className="acct-notify__icon">
                      <Icon name={KIND_ICON[row.kind] ?? 'bell'} size={18} />
                    </span>
                    <span className="acct-notify__body">
                      <span className="acct-notify__title">{row.title}</span>
                      {row.body ? <span className="acct-notify__text">{row.body}</span> : null}
                      <span className="acct-notify__meta">
                        {KIND_LABEL[row.kind] ?? '消息'} · {relativeTime(row.created_at)}
                      </span>
                    </span>
                    {!row.read_at ? <span className="acct-notify__dot" role="img" aria-label="未读" /> : null}
                    {row.link ? <Icon name="chevron-right" size={16} /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <p className="small muted">通知读取自 notifications 表；点击条目会标记已读并跳转关联页面。</p>
      </div>
    </div>
  );
}

/* ============================================================
 * 我的 / 学习统计
 * ============================================================ */

const PROFILE_LINKS: { to: string; label: string; desc: string; icon: IconName }[] = [
  { to: '/plan', label: '学习计划', desc: '每日新词与复习额度', icon: 'calendar' },
  { to: '/notes', label: '我的笔记', desc: '语法点、例句与标签', icon: 'note' },
  { to: '/custom', label: '自定义词', desc: '补充辞书之外的词条', icon: 'plus' },
  { to: '/hidden', label: '隐藏词条', desc: '管理不参与学习的词', icon: 'eye-off' },
  { to: '/overview', label: '账号总览', desc: '数据规模与设备', icon: 'chart' },
  { to: '/notifications', label: '通知', desc: '学习提醒与系统消息', icon: 'bell' },
  { to: '/settings?tab=account', label: '个人设置', desc: '账号、资料、学习系统与体验', icon: 'edit' },
  { to: '/status', label: '运行状态', desc: '连接、辞书与版本信息', icon: 'info' },
];

function ActivityChart({ stats }: { stats: DailyStat[] }) {
  const { reduced } = useMotionPrefs();
  const days = useMemo(() => {
    const map = new Map(stats.map((row) => [row.stat_date, row]));
    return Array.from({ length: 30 }, (_, index) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - (29 - index));
      const key = localDateKey(date);
      const row = map.get(key);
      const fresh = row?.new_learned ?? 0;
      const reviewed = row?.reviewed ?? 0;
      return { key, label: key.slice(5), fresh, reviewed, total: fresh + reviewed };
    });
  }, [stats]);
  const max = Math.max(1, ...days.map((day) => day.total));

  return (
    <div className="acct-chart">
      <div className="acct-chart__plot" role="img" aria-label="近 30 天每日学习量柱状图">
        {days.map((day, index) => {
          const height = day.total === 0 ? 0 : Math.max(4, (day.total / max) * 100);
          return (
            <div
              key={day.key}
              className={cx('acct-chart__col', day.total === 0 && 'is-empty', day.total > 0 && day.total === max && 'is-peak')}
              title={`${day.key}：新学 ${day.fresh}，复习 ${day.reviewed}`}
            >
              <motion.span
                className="acct-chart__bar"
                initial={reduced ? false : { height: 0, opacity: 0 }}
                animate={{ height: `${height}%`, opacity: 1 }}
                transition={reduced ? { duration: 0 } : { duration: 0.45, ease: ease.out, delay: index * 0.018 }}
              />
            </div>
          );
        })}
      </div>
      <div className="acct-chart__axis">
        <span>{days[0].label}</span>
        <span>{days[14].label}</span>
        <span>今天</span>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, profile, isGuest, signOut } = useAuth();
  const navigate = useNavigate();
  const { confirm, confirmNode } = useConfirm();
  const [today, setToday] = useState<DailyStat | null>(null);
  const [stats, setStats] = useState<DailyStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const [todayResult, dailyResult] = await Promise.allSettled([getTodayStat(), getDailyStats(30)]);
      if (!active) return;
      if (todayResult.status === 'fulfilled') {
        setToday(todayResult.value);
      } else {
        setError(errorMessage(todayResult.reason));
      }
      if (dailyResult.status === 'fulfilled') {
        setStats(dailyResult.value);
        if (todayResult.status === 'rejected') {
          setToday(dailyResult.value.find((row) => row.stat_date === localDateKey()) ?? null);
        }
      } else if (todayResult.status === 'fulfilled') {
        setError(errorMessage(dailyResult.reason));
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const totals = useMemo(() => {
    const newLearned = stats.reduce((sum, row) => sum + row.new_learned, 0);
    const reviewed = stats.reduce((sum, row) => sum + row.reviewed, 0);
    const ms = stats.reduce((sum, row) => sum + row.study_ms, 0);
    const correct = stats.reduce((sum, row) => sum + row.correct, 0);
    const wrong = stats.reduce((sum, row) => sum + row.wrong, 0);
    const bestStreak = stats.reduce((best, row) => Math.max(best, row.streak), today?.streak ?? 0);
    return { newLearned, reviewed, ms, correct, wrong, bestStreak };
  }, [stats, today?.streak]);

  const name = profile?.display_name || '学习者';
  const todayAccuracy = today && today.correct + today.wrong > 0
    ? percent(today.correct, today.correct + today.wrong)
    : null;
  const historyAccuracy = totals.correct + totals.wrong > 0
    ? percent(totals.correct, totals.correct + totals.wrong)
    : null;

  async function leave() {
    const ok = await confirm('确定退出登录？', '本地缓存的学习状态会保留，但需要重新登录才能同步。');
    if (!ok) return;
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
    const ok = await confirm('访客账号无法直接升级', '退出后使用邮箱注册即可获得可跨设备同步的正式账号；访客期间的学习记录不会自动迁移。');
    if (!ok) return;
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
    <div className="page page--wide">
      <div className="page-stack">
        <PageHeader
          eyebrow="PROFILE"
          title="个人中心"
          subtitle="账号资料、今日学习与近 30 天统计。"
          actions={
            <Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/settings?tab=account">
              <Icon name="edit" size={16} />
              个人设置
            </Link>
          }
        />

        {error ? <Notice tone="wrong">{error}</Notice> : null}
        {isGuest ? (
          <Notice tone="warning" title="当前为访客账号">
            <p>访客数据仅保存在当前浏览器会话。退出后使用邮箱注册即可升级为正式账号；访客期间的学习记录不会自动迁移。</p>
            <div className="acct-notice-action">
              <Button size="sm" onClick={() => void upgrade()} loading={busy}>
                退出并注册
              </Button>
            </div>
          </Notice>
        ) : null}

        <Panel className="acct-profile">
          <span className="acct-avatar" aria-hidden="true">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials(name)}
          </span>
          <div className="acct-profile__main">
            <div className="row row--wrap">
              <h2 className="acct-profile__name">{name}</h2>
              {isGuest ? <Badge>访客</Badge> : <Badge tone="brand">正式账号</Badge>}
            </div>
            <p className="acct-profile__meta">{isGuest ? '匿名访客 · 仅当前浏览器' : user?.email ?? '未绑定邮箱'}</p>
            <p className="acct-profile__meta">加入于 {formatDate(profile?.created_at ?? user?.created_at)}</p>
          </div>
          <div className="acct-profile__actions">
            <Link className="ds-btn ds-btn--primary ds-btn--sm" to="/study">
              <Icon name="play" size={15} />
              开始学习
            </Link>
            <button type="button" className="ds-btn ds-btn--quiet ds-btn--sm" onClick={() => void leave()} disabled={busy}>
              <Icon name="logout" size={15} />
              退出登录
            </button>
          </div>
        </Panel>

        <Panel className="acct-section">
          <div className="section-title">
            <span>今日学习</span>
            <span className="small muted">{localDateKey()}</span>
          </div>
          {loading ? (
            <div className="acct-center acct-center--inline">
              <Spinner />
            </div>
          ) : (
            <div className="acct-metrics">
              <div className="acct-metric">
                <span className="acct-metric__label">今日新学</span>
                <span className="acct-metric__value"><CountUp value={today?.new_learned ?? 0} /></span>
                <span className="acct-metric__hint">词</span>
              </div>
              <div className="acct-metric">
                <span className="acct-metric__label">今日复习</span>
                <span className="acct-metric__value"><CountUp value={today?.reviewed ?? 0} /></span>
                <span className="acct-metric__hint">词</span>
              </div>
              <div className="acct-metric">
                <span className="acct-metric__label">正确率</span>
                <span className="acct-metric__value">
                  {todayAccuracy === null ? '—' : <CountUp value={todayAccuracy} suffix="%" />}
                </span>
                <span className="acct-metric__hint">
                  正确 {today?.correct ?? 0} · 错误 {today?.wrong ?? 0}
                </span>
              </div>
              <div className="acct-metric">
                <span className="acct-metric__label">连续天数</span>
                <span className="acct-metric__value"><CountUp value={today?.streak ?? 0} /></span>
                <span className="acct-metric__hint">天</span>
              </div>
            </div>
          )}
        </Panel>

        <Panel className="acct-section">
          <div className="section-title">
            <span>近 30 天</span>
            <span className="small muted">按 daily_stats 汇总 · 单位：词</span>
          </div>
          {loading ? (
            <div className="acct-center acct-center--inline">
              <Spinner />
            </div>
          ) : (
            <>
              {stats.length === 0 ? (
                <Empty
                  icon="chart"
                  title="还没有学习记录"
                  action={<Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/study">开始第一组学习</Link>}
                >
                  完成一次学习或复习后，这里会生成每日柱状统计。
                </Empty>
              ) : (
                <ActivityChart stats={stats} />
              )}
              <div className="acct-summary">
                <div className="acct-metric">
                  <span className="acct-metric__label">总学习量</span>
                  <span className="acct-metric__value"><CountUp value={totals.newLearned + totals.reviewed} /></span>
                  <span className="acct-metric__hint">新学 {totals.newLearned} · 复习 {totals.reviewed}</span>
                </div>
                <div className="acct-metric">
                  <span className="acct-metric__label">正确率</span>
                  <span className="acct-metric__value">
                    {historyAccuracy === null ? '—' : <CountUp value={historyAccuracy} suffix="%" />}
                  </span>
                  <span className="acct-metric__hint">正确 {totals.correct} · 错误 {totals.wrong}</span>
                </div>
                <div className="acct-metric">
                  <span className="acct-metric__label">学习时长</span>
                  <span className="acct-metric__value acct-metric__value--text">{formatDuration(totals.ms)}</span>
                  <span className="acct-metric__hint">累计 study_ms</span>
                </div>
                <div className="acct-metric">
                  <span className="acct-metric__label">最佳连续</span>
                  <span className="acct-metric__value"><CountUp value={totals.bestStreak} /></span>
                  <span className="acct-metric__hint">累计 streak 峰值</span>
                </div>
              </div>
            </>
          )}
        </Panel>

        <Panel className="acct-links">
          {PROFILE_LINKS.map((item) => (
            <Link key={item.to} to={item.to} className="acct-link">
              <span className="acct-link__icon"><Icon name={item.icon} size={17} /></span>
              <span className="acct-link__body">
                <span className="acct-link__title">{item.label}</span>
                <span className="acct-link__desc">{item.desc}</span>
              </span>
              <Icon name="chevron-right" size={16} />
            </Link>
          ))}
        </Panel>

        <button type="button" className="ds-btn ds-btn--quiet ds-btn--sm acct-logout" onClick={() => void leave()} disabled={busy}>
          <Icon name="logout" size={15} />
          退出登录
        </button>
        {confirmNode}
      </div>
    </div>
  );
}

/* ============================================================
 * 设置：二级菜单
 * ============================================================ */

type SettingsTab = 'account' | 'profile' | 'learning' | 'motion' | 'sound' | 'notify';

const SETTINGS_TABS: { key: SettingsTab; label: string; desc: string; icon: IconName }[] = [
  { key: 'account', label: '账号', desc: '邮箱、密码与登录', icon: 'lock' },
  { key: 'profile', label: '个人资料', desc: '昵称、头像与地区', icon: 'user' },
  { key: 'learning', label: '学习系统', desc: '每日额度与星期', icon: 'book' },
  { key: 'motion', label: '视觉与动效', desc: '三档体验等级', icon: 'sparkle' },
  { key: 'sound', label: '声音', desc: '音效开关与音量', icon: 'volume' },
  { key: 'notify', label: '通知', desc: '列表入口与本地开关', icon: 'bell' },
];

function parseSettingsTab(value: string | null): SettingsTab {
  const found = SETTINGS_TABS.find((item) => item.key === value);
  return found ? found.key : 'account';
}

const settingsPanelVariants: Variants = {
  initial: (direction: number) => ({ opacity: 0, x: direction * 20 }),
  animate: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -20 }),
};

const TIMEZONES = ['Asia/Shanghai', 'Asia/Tokyo', 'Asia/Taipei', 'Asia/Seoul', 'UTC', 'Europe/London', 'America/New_York'];

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = parseSettingsTab(params.get('tab'));
  const { reduced } = useMotionPrefs();
  const [direction, setDirection] = useState<1 | -1>(1);
  const [mobileDetail, setMobileDetail] = useState(() => SETTINGS_TABS.some((item) => item.key === params.get('tab')));

  useEffect(() => {
    setMobileDetail(SETTINGS_TABS.some((item) => item.key === params.get('tab')));
  }, [params]);

  function selectTab(next: SettingsTab) {
    if (next !== tab) {
      const currentIndex = SETTINGS_TABS.findIndex((item) => item.key === tab);
      const nextIndex = SETTINGS_TABS.findIndex((item) => item.key === next);
      setDirection(nextIndex > currentIndex ? 1 : -1);
      setParams({ tab: next }, { replace: true });
    }
    setMobileDetail(true);
  }

  return (
    <div className="page page--wide">
      <PageHeader eyebrow="SETTINGS" title="设置" subtitle="账号、资料、学习系统与体验偏好。" />

      <div className="acct-settings" data-mobile={mobileDetail ? 'detail' : 'list'}>
        <nav className="acct-settings__nav" aria-label="设置分类">
          {SETTINGS_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={cx('acct-settings__navbtn', tab === item.key && 'is-active')}
              aria-current={tab === item.key ? 'page' : undefined}
              onClick={() => selectTab(item.key)}
            >
              <span className="acct-settings__navicon"><Icon name={item.icon} size={18} /></span>
              <span className="acct-settings__navtext">
                <span>{item.label}</span>
                <span className="acct-settings__navdesc">{item.desc}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="acct-settings__content">
          <button type="button" className="acct-back" onClick={() => setMobileDetail(false)}>
            <Icon name="arrow-left" size={16} />
            返回设置分类
          </button>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={tab}
              custom={direction}
              variants={settingsPanelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: reduced ? 0 : 0.26, ease: ease.out }}
            >
              {tab === 'account' ? <AccountSection /> : null}
              {tab === 'profile' ? <ProfileSection /> : null}
              {tab === 'learning' ? <LearningSection /> : null}
              {tab === 'motion' ? <MotionSection /> : null}
              {tab === 'sound' ? <SoundSection /> : null}
              {tab === 'notify' ? <NotifySection /> : null}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function AccountSection() {
  const { user, isGuest, signOut, updatePassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm, confirmNode } = useConfirm();
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteWord, setDeleteWord] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('密码至少需要 6 个字符');
      return;
    }
    if (password !== password2) {
      setError('两次输入的密码不一致');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      setPassword('');
      setPassword2('');
      toast.push('密码已更新', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    const ok = await confirm('确定退出登录？', '本地缓存的学习状态会保留，但需要重新登录才能同步。');
    if (!ok) return;
    try {
      await signOut();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function upgrade() {
    const ok = await confirm('访客账号无法直接升级', '退出后使用邮箱注册即可获得可跨设备同步的正式账号；访客期间的学习记录不会自动迁移。');
    if (!ok) return;
    try {
      await signOut();
      navigate('/welcome', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function removeAccount() {
    if (deleteBusy || deleteWord.trim() !== '注销') return;
    setDeleteError('');
    setDeleteBusy(true);
    const { error: rpcError } = await supabase.rpc('delete_my_account');
    if (rpcError) {
      setDeleteError(errorMessage(rpcError));
      setDeleteBusy(false);
      return;
    }
    try {
      await signOut();
    } catch {
      /* 账号已删除，会话失效可忽略 */
    }
    navigate('/welcome', { replace: true });
  }

  return (
    <div className="stack">
      <SettingsPanel title="登录方式" meta={isGuest ? '访客' : '邮箱账号'}>
        <div className="acct-kv">
          <div className="acct-kv__row">
            <span className="acct-kv__label">登录方式</span>
            <span className="acct-kv__value">{isGuest ? '匿名访客（仅本机）' : '邮箱 + 密码'}</span>
          </div>
          <div className="acct-kv__row">
            <span className="acct-kv__label">邮箱</span>
            <span className="acct-kv__value">{user?.email ?? '未绑定邮箱'}</span>
          </div>
        </div>
        {isGuest ? (
          <Notice tone="warning" title="访客账号">
            <p>访客无法设置密码或跨设备同步。退出后使用邮箱注册即可升级；访客期间的学习记录不会自动迁移。</p>
            <div className="acct-notice-action">
              <Button size="sm" onClick={() => void upgrade()}>退出并注册</Button>
            </div>
          </Notice>
        ) : null}
      </SettingsPanel>

      <SettingsPanel title="重置密码" meta="至少 6 个字符">
        {isGuest ? (
          <p className="small muted">访客账号没有邮箱密码，需先退出并注册正式账号。</p>
        ) : (
          <form className="acct-form" onSubmit={(event) => void savePassword(event)}>
            <Field label="新密码" htmlFor="acct-password" hint="建议使用 8 位以上的混合字符。">
              <Input
                id="acct-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="输入新密码"
              />
            </Field>
            <Field label="确认新密码" htmlFor="acct-password2">
              <Input
                id="acct-password2"
                type="password"
                autoComplete="new-password"
                value={password2}
                onChange={(event) => setPassword2(event.target.value)}
                placeholder="再次输入"
              />
            </Field>
            {error ? <Notice tone="wrong">{error}</Notice> : null}
            <div className="row">
              <Button type="submit" loading={busy} disabled={!password || !password2}>更新密码</Button>
            </div>
          </form>
        )}
      </SettingsPanel>

      <SettingsPanel title="会话" meta="当前设备">
        <p className="small muted">退出会结束当前浏览器会话；云端学习数据与复习进度不会丢失。</p>
        <div className="row">
          <Button variant="ghost" onClick={() => void leave()}>
            <Icon name="logout" size={16} />
            退出登录
          </Button>
        </div>
      </SettingsPanel>

      {!isGuest ? (
        <SettingsPanel title="注销账号" meta="不可恢复" className="acct-danger">
          <p className="small muted">注销会删除账号与云端数据，且无法恢复。请输入「注销」以确认。</p>
          <div className="acct-danger__row">
            <Input
              value={deleteWord}
              onChange={(event) => setDeleteWord(event.target.value)}
              placeholder="输入「注销」"
              aria-label="输入注销以确认"
            />
            <Button
              variant="danger"
              loading={deleteBusy}
              disabled={deleteWord.trim() !== '注销'}
              onClick={() => void removeAccount()}
            >
              注销账号
            </Button>
          </div>
          {deleteError ? <Notice tone="wrong">{deleteError}</Notice> : null}
        </SettingsPanel>
      ) : null}

      {confirmNode}
    </div>
  );
}

function ProfileSection() {
  const { profile, updateProfile } = useAuth();
  const toast = useToast();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? '');
  const [locale, setLocale] = useState(profile?.locale ?? 'zh-CN');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'Asia/Shanghai');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
    setAvatarUrl(profile?.avatar_url ?? '');
    setLocale(profile?.locale ?? 'zh-CN');
    setTimezone(profile?.timezone ?? 'Asia/Shanghai');
  }, [profile?.display_name, profile?.avatar_url, profile?.locale, profile?.timezone]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    const name = displayName.trim();
    if (name.length < 1 || name.length > 60) {
      setError('昵称需要 1–60 个字符');
      return;
    }
    const avatar = avatarUrl.trim();
    if (avatar && !/^https?:\/\//i.test(avatar)) {
      setError('头像地址需要以 http:// 或 https:// 开头');
      return;
    }
    setBusy(true);
    try {
      await updateProfile({
        display_name: name,
        avatar_url: avatar || null,
        locale,
        timezone,
      });
      toast.push('资料已保存', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <SettingsPanel title="个人资料" meta="显示在个人中心">
        <form className="acct-form" onSubmit={(event) => void save(event)}>
          <Field label="昵称" htmlFor="acct-name" hint="1–60 个字符。">
            <Input
              id="acct-name"
              value={displayName}
              maxLength={60}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="你的昵称"
            />
          </Field>
          <Field label="头像地址" htmlFor="acct-avatar" hint="图片 URL；留空时显示昵称首字。">
            <Input
              id="acct-avatar"
              type="url"
              value={avatarUrl}
              onChange={(event) => setAvatarUrl(event.target.value)}
              placeholder="https://example.com/avatar.png"
            />
          </Field>
          <div className="grid-2">
            <Field label="界面语言" htmlFor="acct-locale">
              <Select id="acct-locale" value={locale} onChange={(event) => setLocale(event.target.value)}>
                <option value="zh-CN">简体中文</option>
                <option value="zh-TW">繁體中文</option>
                <option value="ja-JP">日本語</option>
                <option value="en-US">English</option>
              </Select>
            </Field>
            <Field label="时区" htmlFor="acct-timezone" hint="影响每日统计与复习到期。">
              <Select id="acct-timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                {TIMEZONES.map((zone) => (
                  <option key={zone} value={zone}>{zone}</option>
                ))}
              </Select>
            </Field>
          </div>
          {error ? <Notice tone="wrong">{error}</Notice> : null}
          <div className="row">
            <Button type="submit" loading={busy} disabled={!displayName.trim()}>保存资料</Button>
          </div>
        </form>
      </SettingsPanel>
    </div>
  );
}

function LearningSection() {
  const toast = useToast();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [name, setName] = useState('');
  const [dailyNew, setDailyNew] = useState('10');
  const [dailyReview, setDailyReview] = useState('30');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const current = await ensurePlan();
        const days = await getPlanDays(current.id);
        if (!active) return;
        setPlan(current);
        setName(current.name);
        setDailyNew(String(current.daily_new));
        setDailyReview(String(current.daily_review));
        setWeekdays(days);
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

  function toggleWeekday(day: number) {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day].sort((a, b) => a - b)));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!plan) return;
    const nextName = name.trim();
    const nextNew = Number(dailyNew);
    const nextReview = Number(dailyReview);
    if (nextName.length < 1 || nextName.length > 40) {
      setError('计划名称需要 1–40 个字符');
      return;
    }
    if (!Number.isInteger(nextNew) || nextNew < 0 || nextNew > 200) {
      setError('每日新学需要是 0–200 的整数');
      return;
    }
    if (!Number.isInteger(nextReview) || nextReview < 0 || nextReview > 500) {
      setError('每日复习需要是 0–500 的整数');
      return;
    }
    if (weekdays.length === 0) {
      setError('至少选择一天学习日');
      return;
    }
    setBusy(true);
    try {
      await savePlan(plan, { name: nextName, daily_new: nextNew, daily_review: nextReview }, weekdays);
      toast.push('学习计划已保存', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Panel className="acct-section">
        <div className="acct-center acct-center--inline"><Spinner /></div>
      </Panel>
    );
  }

  return (
    <div className="stack">
      <SettingsPanel title="学习计划" meta={plan ? `版本 ${plan.version}` : undefined}>
        {error && !plan ? <Notice tone="wrong">{error}</Notice> : null}
        {plan ? (
          <form className="acct-form" onSubmit={(event) => void save(event)}>
            <Field label="计划名称" htmlFor="acct-plan-name" hint="用于计划页与首页展示。">
              <Input
                id="acct-plan-name"
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
                placeholder="我的学习计划"
              />
            </Field>
            <div className="grid-2">
              <Field label="每日新学" htmlFor="acct-daily-new" hint="0–200 词。">
                <Input
                  id="acct-daily-new"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={200}
                  value={dailyNew}
                  onChange={(event) => setDailyNew(event.target.value)}
                />
              </Field>
              <Field label="每日复习" htmlFor="acct-daily-review" hint="0–500 词，受到期队列限制。">
                <Input
                  id="acct-daily-review"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={500}
                  value={dailyReview}
                  onChange={(event) => setDailyReview(event.target.value)}
                />
              </Field>
            </div>
            <Field label="学习星期" hint="至少一天；只影响每日任务生成。">
              <div className="acct-weekdays" role="group" aria-label="学习星期">
                {WEEKDAY_LABELS.map((label, index) => {
                  const active = weekdays.includes(index);
                  return (
                    <button
                      key={label}
                      type="button"
                      className={cx('acct-weekday', active && 'is-active')}
                      aria-pressed={active}
                      onClick={() => toggleWeekday(index)}
                    >
                      {active ? <Icon name="check" size={13} /> : null}
                      {label}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Notice tone="info">
              保存只更新计划参数与学习日，已有复习卡、到期时间与计划归属保持不变。
            </Notice>
            {error ? <Notice tone="wrong">{error}</Notice> : null}
            <div className="row row--between">
              <span className="small muted">
                {plan.created_at ? `创建于 ${formatDate(plan.created_at)}` : null}
              </span>
              <Button type="submit" loading={busy}>保存计划</Button>
            </div>
          </form>
        ) : null}
      </SettingsPanel>
    </div>
  );
}

const EXPERIENCE_LEVELS = [
  { value: 'full', title: '完整', desc: '全部转场、弹性反馈与装饰动效；交互音效正常。' },
  { value: 'slim', title: '简洁', desc: '保留必要反馈，缩短动效时长，关闭装饰性动画。' },
  { value: 'off', title: '关闭', desc: '动画即时完成，声音静默，适合专注或晕动敏感。' },
] as const;

function MotionSection() {
  const { level, setLevel, reduced } = useMotionPrefs();
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return (
    <div className="stack">
      <SettingsPanel title="体验等级" meta="保存在本机">
        <p className="small muted">三档体验同时影响页面动效与交互音效；随时可以切换。</p>
        <div className="acct-choice" role="radiogroup" aria-label="体验等级">
          {EXPERIENCE_LEVELS.map((option) => {
            const active = level === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={cx('acct-choice__item', active && 'is-active')}
                onClick={() => setLevel(option.value)}
              >
                <span className="acct-choice__head">
                  <span className="acct-choice__title">{option.title}</span>
                  {active ? <span className="acct-choice__mark"><Icon name="check" size={14} /></span> : null}
                </span>
                <span className="acct-choice__desc">{option.desc}</span>
              </button>
            );
          })}
        </div>
      </SettingsPanel>

      <SettingsPanel title="减少动态效果" meta="只读">
        <Notice tone={reduced ? 'warning' : 'info'} title={reduced ? '当前动效已减弱' : '当前动效正常运行'}>
          <p>
            系统 reduce-motion：{systemReduced ? '已开启' : '未开启'}。该状态由操作系统提供，页面只读取、不修改。
            体验等级为「{level === 'full' ? '完整' : level === 'slim' ? '简洁' : '关闭'}」，
            {reduced ? '所有动效与声音均已停止。' : '动效按照所选等级播放。'}
          </p>
        </Notice>
      </SettingsPanel>
    </div>
  );
}

function SoundSection() {
  const { level, reduced } = useMotionPrefs();
  const [enabled, setEnabled] = useState(() => readSwitch('tapin-sound-enabled'));
  const [volume, setVolume] = useState(() => {
    const raw = Number(readStorage('tapin-sound-volume', '60'));
    return Number.isFinite(raw) ? Math.min(100, Math.max(0, Math.round(raw))) : 60;
  });

  function changeEnabled(next: boolean) {
    setEnabled(next);
    writeStorage('tapin-sound-enabled', next ? '1' : '0');
  }

  function changeVolume(next: number) {
    setVolume(next);
    writeStorage('tapin-sound-volume', String(next));
  }

  return (
    <div className="stack">
      <SettingsPanel title="音效" meta="本地偏好">
        <Toggle
          checked={enabled}
          onChange={changeEnabled}
          label="启用交互音效"
          description="按钮、答题与完成学习时的提示音。"
        />
        <div className="acct-sound">
          <div className="row row--between">
            <span className="small">音量</span>
            <span className="acct-sound__value">{volume}</span>
          </div>
          <input
            type="range"
            className="acct-range"
            min={0}
            max={100}
            step={1}
            value={volume}
            disabled={!enabled}
            aria-label="音效音量"
            onChange={(event) => changeVolume(Number(event.target.value))}
          />
        </div>
        <p className="small muted">
          开关与音量保存在本机 localStorage（tapin-sound-enabled / tapin-sound-volume），不会同步到其他设备。
        </p>
      </SettingsPanel>

      <SettingsPanel title="体验等级对声音的影响" meta="只读说明">
        <ul className="acct-list">
          <li><strong>完整</strong>：交互音效正常播放，音量按上方设置。</li>
          <li><strong>简洁</strong>：音效保留，仅缩短动效时长。</li>
          <li><strong>关闭</strong>：动效与声音一起静默（MotionProvider 统一关闭）。</li>
        </ul>
        <Notice tone={reduced ? 'warning' : 'info'}>
          当前体验为「{level === 'full' ? '完整' : level === 'slim' ? '简洁' : '关闭'}」，
          {reduced ? '声音已静默，即使音效开关为开启也不会播放。' : '声音按音效开关与音量播放。'}
          系统开启 reduce-motion 时同样会静默。
        </Notice>
      </SettingsPanel>
    </div>
  );
}

function NotifySection() {
  const [study, setStudy] = useState(() => readSwitch('tapin-notify-study'));
  const [review, setReview] = useState(() => readSwitch('tapin-notify-review'));
  const [system, setSystem] = useState(() => readSwitch('tapin-notify-system'));

  function change(key: string, next: boolean, set: (value: boolean) => void) {
    set(next);
    writeStorage(key, next ? '1' : '0');
  }

  return (
    <div className="stack">
      <SettingsPanel title="通知中心" meta="notifications 表">
        <div className="acct-entry">
          <span className="acct-entry__icon"><Icon name="bell" size={20} /></span>
          <div className="acct-entry__body">
            <p className="acct-entry__title">查看全部通知</p>
            <p className="small muted">学习提醒、社区动态与系统消息，可逐条标记已读。</p>
          </div>
          <Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/notifications">
            打开通知列表
            <Icon name="arrow-right" size={15} />
          </Link>
        </div>
      </SettingsPanel>

      <SettingsPanel title="本地开关" meta="仅本机">
        <Toggle
          checked={study}
          onChange={(next) => change('tapin-notify-study', next, setStudy)}
          label="学习提醒"
          description="每日学习任务与连续天数提醒的界面偏好。"
        />
        <Toggle
          checked={review}
          onChange={(next) => change('tapin-notify-review', next, setReview)}
          label="复习提醒"
          description="到期复习队列的提醒偏好。"
        />
        <Toggle
          checked={system}
          onChange={(next) => change('tapin-notify-system', next, setSystem)}
          label="系统与账号消息"
          description="版本、登录与账号安全相关消息。"
        />
        <Notice tone="info">
          这些开关保存在本机 localStorage（tapin-notify-*），仅作为界面提醒偏好，不修改服务器的推送或邮件任务。
        </Notice>
      </SettingsPanel>
    </div>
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
  const accuracy = totals.correct + totals.wrong > 0
    ? percent(totals.correct, totals.correct + totals.wrong)
    : null;
  const lastActive = stats.length ? stats[stats.length - 1].stat_date : '—';

  return (
    <div className="page page--wide">
      <div className="page-stack">
        <PageHeader
          eyebrow="OVERVIEW"
          title="账号总览"
          subtitle={isGuest ? '访客账号的数据规模' : `${name} 的数据档案`}
          actions={
            <Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/status">
              <Icon name="info" size={16} />
              运行状态
            </Link>
          }
        />

        {error ? <Notice tone="wrong">{error}</Notice> : null}

        <Panel className="acct-profile acct-profile--compact">
          <span className="acct-avatar acct-avatar--sm" aria-hidden="true">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials(name)}
          </span>
          <div className="acct-profile__main">
            <div className="row row--wrap">
              <span className="acct-profile__name acct-profile__name--sm">{name}</span>
              {isGuest ? <Badge>访客</Badge> : <Badge tone="brand">正式账号</Badge>}
            </div>
            <p className="acct-profile__meta">
              {isGuest ? '匿名访客' : user?.email ?? '—'} · 创建于 {formatDate(user?.created_at)}
            </p>
          </div>
        </Panel>

        <Panel className="acct-section">
          <div className="section-title">
            <span>数据规模</span>
            <span className="small muted">9 张业务表 · 行数</span>
          </div>
          <div className="acct-counts">
            {OVERVIEW_TABLES.map(([table, label]) => (
              <div key={table} className="acct-count">
                <span className="acct-count__value">
                  {loading ? '…' : <CountUp value={counts[label] ?? 0} />}
                </span>
                <span className="acct-count__label">{label}</span>
                <span className="acct-count__table">{table}</span>
              </div>
            ))}
          </div>
        </Panel>

        <div className="acct-split">
          <Panel className="acct-section">
            <div className="section-title">
              <span>最近 7 天</span>
              <span className="small muted">学习节奏</span>
            </div>
            <div className="acct-summary acct-summary--three">
              <div className="acct-metric">
                <span className="acct-metric__label">新学</span>
                <span className="acct-metric__value"><CountUp value={totals.newLearned} /></span>
              </div>
              <div className="acct-metric">
                <span className="acct-metric__label">复习</span>
                <span className="acct-metric__value"><CountUp value={totals.reviewed} /></span>
              </div>
              <div className="acct-metric">
                <span className="acct-metric__label">时长</span>
                <span className="acct-metric__value acct-metric__value--text">{formatDuration(totals.ms)}</span>
              </div>
            </div>
            <div className="acct-kv">
              <div className="acct-kv__row">
                <span className="acct-kv__label">答题正确率</span>
                <span className="acct-kv__value">{accuracy === null ? '—' : `${accuracy}%`}</span>
              </div>
              <div className="acct-kv__row">
                <span className="acct-kv__label">最近活跃</span>
                <span className="acct-kv__value">{lastActive}</span>
              </div>
            </div>
          </Panel>

          <Panel className="acct-section">
            <div className="section-title">
              <span>设备</span>
              <span className="small muted">{devices.length} 台</span>
            </div>
            {loading ? (
              <div className="acct-center acct-center--inline"><Spinner /></div>
            ) : devices.length === 0 ? (
              <p className="small muted">尚无设备记录。学习或复习后会自动登记。</p>
            ) : (
              <ul className="acct-devices">
                {devices.map((device) => (
                  <li key={device.id} className="acct-device">
                    <span className="acct-device__icon">
                      <Icon name={device.platform === 'android' ? 'play' : 'chart'} size={16} />
                    </span>
                    <span className="acct-device__body">
                      <span className="acct-device__title">{device.platform === 'android' ? 'Android' : 'Web'}</span>
                      <span className="acct-device__meta">
                        {device.device_id.slice(0, 18)}…
                        {device.app_version ? ` · v${device.app_version}` : ''}
                      </span>
                    </span>
                    <span className="acct-device__time">{relativeTime(device.last_seen_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * 运行状态
 * ============================================================ */

type CheckState = 'ok' | 'warn' | 'fail' | 'run';

const CHECK_LABEL: Record<CheckState, string> = { ok: '正常', warn: '注意', fail: '异常', run: '检查中' };

function StatusRow({ label, value, state }: { label: string; value: ReactNode; state: CheckState }) {
  return (
    <div className="acct-status__row">
      <span className="acct-status__label">{label}</span>
      <span className="acct-status__value">{value}</span>
      <span className={cx('acct-dot', `acct-dot--${state}`)} role="img" aria-label={CHECK_LABEL[state]} />
    </div>
  );
}

export function StatusPage() {
  const { user, session, isGuest, loading: authLoading } = useAuth();
  const [dictState, setDictState] = useState<CheckState>('run');
  const [dictDetail, setDictDetail] = useState('正在加载本地辞书…');
  const [datasetState, setDatasetState] = useState<CheckState>('run');
  const [datasetDetail, setDatasetDetail] = useState('正在读取内容数据集…');
  const [online, setOnline] = useState(() => navigator.onLine);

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

  return (
    <div className="page page--narrow">
      <div className="page-stack">
        <PageHeader
          eyebrow="STATUS"
          title="运行状态"
          subtitle="客户端环境与后端连接自检。"
          actions={
            <>
              <Link className="ds-btn ds-btn--ghost ds-btn--sm" to="/overview">
                <Icon name="arrow-left" size={15} />
                返回总览
              </Link>
              <Button size="sm" onClick={() => window.location.reload()}>
                <Icon name="refresh" size={15} />
                重新检查
              </Button>
            </>
          }
        />

        {dictState === 'fail' || datasetState === 'fail' ? (
          <Notice tone="wrong" title="部分自检未通过">
            {dictState === 'fail' ? <p>本地辞书：{dictDetail}</p> : null}
            {datasetState === 'fail' ? <p>内容数据集：{datasetDetail}</p> : null}
          </Notice>
        ) : null}

        <div className="acct-status-groups">
          <Panel className="acct-section">
            <div className="section-title"><span>连接与配置</span><span className="small muted">只显示是否存在</span></div>
            <div className="acct-status">
              <StatusRow
                label="Supabase 连接"
                value={url ? `已配置 · ${projectRef}` : '未配置'}
                state={url ? 'ok' : 'fail'}
              />
              <StatusRow
                label="客户端密钥"
                value={import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? '已注入' : '缺失'}
                state={import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? 'ok' : 'fail'}
              />
              <StatusRow label="网络" value={online ? '在线' : '离线'} state={online ? 'ok' : 'fail'} />
            </div>
          </Panel>

          <Panel className="acct-section">
            <div className="section-title"><span>账号会话</span><span className="small muted">当前浏览器</span></div>
            <div className="acct-status">
              <StatusRow
                label="登录状态"
                value={authLoading ? '读取中…' : user ? (isGuest ? '匿名访客' : user.email ?? '已登录') : '未登录'}
                state={authLoading ? 'run' : user ? 'ok' : 'warn'}
              />
              <StatusRow
                label="会话有效期"
                value={session?.expires_at ? formatDate(new Date(session.expires_at * 1000), true) : '—'}
                state={session ? 'ok' : 'warn'}
              />
              <StatusRow label="身份类型" value={isGuest ? '匿名访客' : user ? '正式账号' : '未登录'} state={user ? 'ok' : 'warn'} />
            </div>
          </Panel>

          <Panel className="acct-section">
            <div className="section-title"><span>内容与辞书</span><span className="small muted">本地与云端</span></div>
            <div className="acct-status">
              <StatusRow label="本地辞书" value={dictDetail} state={dictState} />
              <StatusRow label="内容数据集" value={datasetDetail} state={datasetState} />
            </div>
          </Panel>

          <Panel className="acct-section">
            <div className="section-title"><span>客户端</span><span className="small muted">构建信息</span></div>
            <div className="acct-status">
              <StatusRow label="客户端版本" value="TAPIN 0.1.0 · React 19 / Vite 6" state="ok" />
              <StatusRow label="动效系统" value="MotionProvider · 三档体验" state="ok" />
              <StatusRow label="状态标识" value={Object.values(CHECK_LABEL).join(' / ')} state="ok" />
            </div>
          </Panel>
        </div>

        <Notice tone="info" title="隐私说明">
          状态页只展示配置是否存在，不显示任何密钥内容。若连接异常，页面会以红点与错误文案提示，不会中断其他页面。
        </Notice>

        <p className="small muted">状态标识：绿色正常，黄色注意，红色异常。内容读取失败时保留错误说明。</p>
      </div>
    </div>
  );
}
