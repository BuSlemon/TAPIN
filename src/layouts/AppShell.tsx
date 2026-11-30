import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Logo, NavIcon, Ribbons, Icon, cx } from '../ds';
import type { IconName, NavIconName } from '../ds';
import { useMotionPrefs } from '../motion';
import { du, ease, spring } from '../motion/tokens';
import { useAuth } from '../lib/auth';
import { Splash } from './Splash';

type NavItem = {
  to: string;
  label: string;
  icon?: NavIconName;
  lineIcon?: IconName;
  size: number;
  isActive: (pathname: string, search: string) => boolean;
};

const NAV_ITEMS: NavItem[] = [
  { to: '/home', label: '首页', icon: 'home', size: 40, isActive: (p) => p === '/home' || p === '/' },
  {
    to: '/dictionary',
    label: '词典',
    icon: 'dictionary',
    size: 34,
    isActive: (p) => p.startsWith('/dictionary') || p.startsWith('/word/'),
  },
  {
    to: '/study',
    label: '学习',
    lineIcon: 'book',
    size: 34,
    isActive: (p) => p.startsWith('/study') || p.startsWith('/result'),
  },
  {
    to: '/review',
    label: '复习',
    lineIcon: 'refresh',
    size: 34,
    isActive: (p) => p.startsWith('/review'),
  },
  {
    to: '/plan',
    label: '计划',
    lineIcon: 'calendar',
    size: 32,
    isActive: (p) => p.startsWith('/plan'),
  },
  {
    to: '/notes',
    label: '笔记',
    lineIcon: 'note',
    size: 32,
    isActive: (p) => p.startsWith('/notes'),
  },
  {
    to: '/ai',
    label: 'AI/CHAT',
    icon: 'ai',
    size: 34,
    isActive: (p) => p.startsWith('/ai') || p.startsWith('/community'),
  },
  {
    to: '/profile',
    label: '个人中心',
    lineIcon: 'user',
    size: 32,
    isActive: (p) => p.startsWith('/profile'),
  },
];

/** 设置按 Sketch 固定在导航底部（y=960），不属于中段图标组。 */
const SETTINGS_ITEM: NavItem = {
  to: '/settings',
  label: '设置',
  icon: 'settings',
  size: 32,
  isActive: (p) => p.startsWith('/settings') || p.startsWith('/notifications'),
};

function useNavOpen() {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);

  const enter = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setOpen(true);
  }, []);

  const leave = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), 90);
  }, []);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  return { open, enter, leave };
}

function DesktopNav() {
  const { open, enter, leave } = useNavOpen();
  const { pathname, search } = useLocation();
  const { reduced } = useMotionPrefs();

  return (
    <motion.aside
      className={cx('t-nav', open && 'is-open')}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
      initial={false}
      animate={{ width: open ? 210 : 120 }}
      transition={reduced ? { duration: 0 } : spring.nav}
    >
      <Link to="/home" className="t-nav__logo" aria-label="TAPIN 首页">
        <motion.span
          className="t-nav__logo-mark"
          animate={{ x: open ? 2 : 0 }}
          transition={reduced ? { duration: 0 } : spring.elastic}
        >
          <Logo size={80} />
        </motion.span>
      </Link>

      <nav className="t-nav__items" aria-label="主导航">
        {NAV_ITEMS.map((item, index) => {
          const active = item.isActive(pathname, search);
          return (
            <motion.div key={item.to} className="t-nav__cell" layout transition={reduced ? { duration: 0 } : spring.nav}>
              <NavLink
                to={item.to}
                className={cx('t-nav__link', active && 'is-active')}
                aria-current={active ? 'page' : undefined}
              >
                <span className="t-nav__marker" aria-hidden="true" />
                <span className="t-nav__icon">
                  {item.icon ? (
                    <NavIcon name={item.icon} size={item.size} />
                  ) : (
                    <Icon name={item.lineIcon ?? 'book'} size={item.size} strokeWidth={1.6} />
                  )}
                </span>
                <motion.span
                  className="t-nav__label"
                  initial={false}
                  animate={{ opacity: open ? 1 : 0, x: open ? 0 : -6 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { duration: 0.24, ease: ease.out, delay: open ? 0.08 + index * 0.012 : 0 }
                  }
                >
                  {item.label}
                </motion.span>
              </NavLink>
            </motion.div>
          );
        })}
      </nav>

      <div className="t-nav__foot">
        <motion.div className="t-nav__cell" layout transition={reduced ? { duration: 0 } : spring.nav}>
          <NavLink
            to={SETTINGS_ITEM.to}
            className={cx('t-nav__link', SETTINGS_ITEM.isActive(pathname, search) && 'is-active')}
            aria-label="设置"
          >
            <span className="t-nav__marker" aria-hidden="true" />
            <span className="t-nav__icon">
              <NavIcon name="settings" size={SETTINGS_ITEM.size} />
            </span>
            <motion.span
              className="t-nav__label"
              initial={false}
              animate={{ opacity: open ? 1 : 0, x: open ? 0 : -6 }}
              transition={reduced ? { duration: 0 } : { duration: 0.24, ease: ease.out, delay: open ? 0.12 : 0 }}
            >
              设置
            </motion.span>
          </NavLink>
        </motion.div>
      </div>
    </motion.aside>
  );
}

function MobileNav() {
  const { pathname, search } = useLocation();
  return (
    <nav className="t-dock" aria-label="主导航">
      {[...NAV_ITEMS, SETTINGS_ITEM].map((item) => {
        const active = item.isActive(pathname, search);
        return (
          <NavLink key={item.to} to={item.to} className={cx('t-dock__item', active && 'is-active')}>
            {item.icon ? (
              <NavIcon name={item.icon} size={24} />
            ) : (
              <Icon name={item.lineIcon ?? 'book'} size={22} strokeWidth={1.7} />
            )}
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

function ShellUser() {
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const name = profile?.display_name || user?.email?.split('@')[0] || '学习者';
  const initial = name.slice(0, 1).toUpperCase();

  return (
    <div className="t-shelluser" onMouseLeave={() => setMenu(false)}>
      <button type="button" className="t-shelluser__btn" onClick={() => setMenu((v) => !v)} aria-expanded={menu}>
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="t-shelluser__avatar" />
        ) : (
          <span className="t-shelluser__avatar">{initial}</span>
        )}
        <span className="t-shelluser__name">{name}</span>
      </button>
      <AnimatePresence>
        {menu ? (
          <motion.div
            className="t-shelluser__menu"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: ease.out }}
          >
            <button type="button" onClick={() => { setMenu(false); navigate('/profile'); }}>
              <Icon name="user" size={16} /> 个人中心
            </button>
            <button type="button" onClick={() => { setMenu(false); navigate('/notifications'); }}>
              <Icon name="bell" size={16} /> 通知
            </button>
            <button
              type="button"
              className="is-danger"
              onClick={() => {
                setMenu(false);
                void signOut().then(() => navigate('/welcome'));
              }}
            >
              <Icon name="logout" size={16} /> 退出登录
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const { reduced, scale } = useMotionPrefs();
  const [splashDone, setSplashDone] = useState(() => {
    try {
      return window.sessionStorage.getItem('tapin-splash') === 'done';
    } catch {
      return true;
    }
  });

  // 桌面与移动端都保留同一棵页面树；路由变化只切换页面内容，不重挂导航。
  const routeKey = useMemo(() => location.pathname, [location.pathname]);

  return (
    <div className="t-shell">
      <Ribbons />
      <DesktopNav />
      <MobileNav />
      <ShellUser />
      <main className={cx('t-main', location.pathname === '/home' && 't-main--home')}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={routeKey}
            className="t-route"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: reduced ? 0 : du.page * 0.68 * (scale || 1), ease: ease.emph },
            }}
            exit={{
              opacity: 0,
              y: -6,
              transition: { duration: reduced ? 0 : du.page * 0.32 * (scale || 1), ease: ease.out },
            }}
          >
            {children ?? <Outlet />}
          </motion.div>
        </AnimatePresence>
      </main>
      {!splashDone ? (
        <Splash
          onDone={() => {
            setSplashDone(true);
            try {
              window.sessionStorage.setItem('tapin-splash', 'done');
            } catch {
              /* 忽略存储异常 */
            }
          }}
        />
      ) : null}
    </div>
  );
}
