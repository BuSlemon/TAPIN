import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

type NavItem = { to: string; label: string; icon: IconName; match: (path: string) => boolean };
type NavGroup = { label: string; items: NavItem[] };

const starts = (prefix: string) => (path: string) => path === prefix || path.startsWith(`${prefix}/`);

const groups: NavGroup[] = [
  {
    label: '学习',
    items: [
      { to: '/home', label: '首页', icon: 'home', match: starts('/home') },
      { to: '/study', label: '开始学习', icon: 'play', match: (p) => starts('/study')(p) || starts('/result')(p) },
      { to: '/review', label: '复习', icon: 'refresh', match: starts('/review') },
      { to: '/plan', label: '学习计划', icon: 'calendar', match: starts('/plan') },
      { to: '/stats', label: '学习统计', icon: 'chart', match: starts('/stats') },
    ],
  },
  {
    label: '词库',
    items: [
      { to: '/dictionary', label: '辞书', icon: 'book', match: (p) => starts('/dictionary')(p) || starts('/word')(p) },
      { to: '/notes', label: '笔记', icon: 'note', match: (p) => starts('/notes')(p) || starts('/extras')(p) },
      { to: '/custom', label: '自定义词', icon: 'plus', match: starts('/custom') },
      { to: '/hidden', label: '隐藏词', icon: 'eyeOff', match: starts('/hidden') },
    ],
  },
  {
    label: '交流',
    items: [
      { to: '/ai', label: 'AI 助手', icon: 'sparkles', match: starts('/ai') },
      { to: '/community', label: '学习社区', icon: 'users', match: starts('/community') },
      { to: '/notifications', label: '通知', icon: 'bell', match: starts('/notifications') },
    ],
  },
  {
    label: '账户',
    items: [
      { to: '/profile', label: '我的', icon: 'user', match: starts('/profile') },
      { to: '/settings', label: '设置', icon: 'settings', match: starts('/settings') },
      { to: '/overview', label: '总览', icon: 'compass', match: starts('/overview') },
      { to: '/status', label: '系统状态', icon: 'shield', match: starts('/status') },
    ],
  },
];

const dockItems: NavItem[] = [
  { to: '/home', label: '首页', icon: 'home', match: starts('/home') },
  {
    to: '/dictionary',
    label: '辞书',
    icon: 'book',
    match: (p) => starts('/dictionary')(p) || starts('/word')(p) || starts('/notes')(p),
  },
  {
    to: '/study',
    label: '学习',
    icon: 'play',
    match: (p) => starts('/study')(p) || starts('/review')(p) || starts('/plan')(p) || starts('/stats')(p),
  },
  {
    to: '/community',
    label: '社区',
    icon: 'users',
    match: (p) => starts('/community')(p) || starts('/ai')(p),
  },
  {
    to: '/profile',
    label: '我的',
    icon: 'user',
    match: (p) =>
      starts('/profile')(p) ||
      starts('/settings')(p) ||
      starts('/notifications')(p) ||
      starts('/overview')(p) ||
      starts('/status')(p),
  },
];

const pageTitles: { prefix: string; section: string; title: string }[] = [
  { prefix: '/dictionary/', section: '词库', title: '词书详情' },
  { prefix: '/word/', section: '词库', title: '词条详情' },
  { prefix: '/extras/', section: '词库', title: '自定义词详情' },
  { prefix: '/community/', section: '交流', title: '学习房间' },
  { prefix: '/result/', section: '学习', title: '学习结果' },
  { prefix: '/home', section: '学习', title: '首页' },
  { prefix: '/study', section: '学习', title: '开始学习' },
  { prefix: '/review', section: '学习', title: '复习' },
  { prefix: '/plan', section: '学习', title: '学习计划' },
  { prefix: '/stats', section: '学习', title: '学习统计' },
  { prefix: '/dictionary', section: '词库', title: '辞书' },
  { prefix: '/notes', section: '词库', title: '笔记' },
  { prefix: '/custom', section: '词库', title: '自定义词' },
  { prefix: '/hidden', section: '词库', title: '隐藏词' },
  { prefix: '/ai', section: '交流', title: 'AI 助手' },
  { prefix: '/community', section: '交流', title: '学习社区' },
  { prefix: '/notifications', section: '交流', title: '通知' },
  { prefix: '/profile', section: '账户', title: '我的' },
  { prefix: '/settings', section: '账户', title: '设置' },
  { prefix: '/overview', section: '账户', title: '总览' },
  { prefix: '/status', section: '账户', title: '系统状态' },
];

function resolveTitle(pathname: string) {
  const hit = pageTitles.find((item) =>
    item.prefix.endsWith('/') ? pathname.startsWith(item.prefix) : pathname === item.prefix,
  );
  return hit ?? { section: 'TAPIN', title: '页面不存在' };
}

function tabOf(pathname: string) {
  if (pathname.startsWith('/word') || pathname.startsWith('/dictionary')) return 'dict';
  if (pathname.startsWith('/study')) return 'study';
  if (pathname.startsWith('/review')) return 'review';
  if (pathname.startsWith('/result')) return 'result';
  if (pathname.startsWith('/plan')) return 'plan';
  if (pathname.startsWith('/stats')) return 'stats';
  if (pathname.startsWith('/ai')) return 'ai';
  if (pathname.startsWith('/community')) return 'community';
  if (pathname.startsWith('/notes') || pathname.startsWith('/custom') || pathname.startsWith('/hidden') || pathname.startsWith('/extras'))
    return 'extra';
  if (pathname.startsWith('/settings')) return 'settings';
  if (pathname.startsWith('/profile') || pathname.startsWith('/notifications') || pathname.startsWith('/overview'))
    return 'profile';
  return 'home';
}

function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('tapin-theme', theme);
    } catch {
      /* 隐私模式下忽略 */
    }
  }, [theme]);
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      className={`tp-theme${compact ? ' tp-theme--compact' : ''}`}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? '切换到浅色模式' : '切换到深色模式'}
      title={dark ? '浅色模式' : '深色模式'}
    >
      <Icon name={dark ? 'star' : 'eye'} size={16} />
      {compact ? null : <span>{dark ? '深色模式' : '浅色模式'}</span>}
      <span className="tp-theme__track" aria-hidden="true">
        <span className="tp-theme__dot" />
      </span>
    </button>
  );
}

export function AppFrame() {
  const location = useLocation();
  const { section, title } = useMemo(() => resolveTitle(location.pathname), [location.pathname]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.dataset.tab = tabOf(location.pathname);
    return () => {
      delete document.body.dataset.tab;
    };
  }, [location.pathname]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="tp-app">
      <a className="tp-skip" href="#tp-main">
        跳到主要内容
      </a>

      <aside className="tp-rail" aria-label="主导航">
        <Link to="/home" className="tp-brand" aria-label="TAPIN 首页">
          <span className="tp-brand__mark">T</span>
          <span className="tp-brand__text">
            <span className="tp-brand__word">TAPIN</span>
            <span className="tp-brand__sub">日语学习台账</span>
          </span>
        </Link>

        <nav className="tp-nav">
          {groups.map((group) => (
            <div className="tp-nav__group" key={group.label}>
              <div className="tp-nav__label">{group.label}</div>
              {group.items.map((item, index) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={() => `tp-nav__link${item.match(location.pathname) ? ' is-active' : ''}`}
                >
                  <span className="tp-nav__index">{String(index + 1).padStart(2, '0')}</span>
                  <Icon name={item.icon} size={18} />
                  <span className="tp-nav__text">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="tp-rail__foot">
          <ThemeToggle />
          <Link to="/status" className="tp-rail__status">
            <span className="tp-pulse" aria-hidden="true" />
            TAPIN v1 · 运行中
          </Link>
        </div>
      </aside>

      <div className="tp-workspace">
        <header className="tp-topbar">
          <div className="tp-topbar__left">
            <button type="button" className="tp-iconbtn tp-topbar__menu" onClick={() => setOpen(true)} aria-label="打开全部导航">
              <Icon name="menu" />
            </button>
            <Link to="/home" className="tp-topbar__logo" aria-label="TAPIN 首页">
              T
            </Link>
            <div className="tp-crumb">
              <span className="tp-crumb__section">{section}</span>
              <span className="tp-crumb__sep">/</span>
              <span className="tp-crumb__page">{title}</span>
            </div>
          </div>
          <div className="tp-topbar__actions">
            <Link to="/dictionary" className="tp-iconbtn" aria-label="搜索辞书" title="搜索辞书">
              <Icon name="search" />
            </Link>
            <Link to="/notifications" className="tp-iconbtn" aria-label="通知" title="通知">
              <Icon name="bell" />
            </Link>
            <Link to="/settings" className="tp-iconbtn tp-topbar__settings" aria-label="设置" title="设置">
              <Icon name="settings" />
            </Link>
          </div>
        </header>

        <div id="tp-main" className="tp-main">
          <Outlet />
        </div>

        <footer className="tp-foot">
          <span>TAPIN · 每天都比昨天多懂一句日语</span>
          <span className="tp-foot__links">
            <Link to="/overview">总览</Link>
            <Link to="/status">状态</Link>
          </span>
        </footer>
      </div>

      <nav className="tp-dock" aria-label="底部导航">
        {dockItems.map((item) => {
          const active = item.match(location.pathname);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`tp-dock__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={item.icon} size={22} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {open ? (
        <div className="tp-sheet-layer" role="presentation">
          <button type="button" className="tp-sheet-scrim" aria-label="关闭导航" onClick={() => setOpen(false)} />
          <div className="tp-sheet" role="dialog" aria-modal="true" aria-label="全部导航">
            <div className="tp-sheet__head">
              <div className="tp-brand">
                <span className="tp-brand__mark">T</span>
                <span className="tp-brand__text">
                  <span className="tp-brand__word">TAPIN</span>
                  <span className="tp-brand__sub">日语学习台账</span>
                </span>
              </div>
              <button type="button" className="tp-iconbtn" onClick={() => setOpen(false)} aria-label="关闭导航">
                <Icon name="close" />
              </button>
            </div>
            <div className="tp-sheet__body">
              {groups.map((group) => (
                <div className="tp-sheet__group" key={group.label}>
                  <div className="tp-nav__label">{group.label}</div>
                  {group.items.map((item) => {
                    const active = item.match(location.pathname);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        className={`tp-sheet__link${active ? ' is-active' : ''}`}
                      >
                        <Icon name={item.icon} size={18} />
                        <span>{item.label}</span>
                        <Icon name="arrow" size={16} />
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="tp-sheet__foot">
              <ThemeToggle />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
