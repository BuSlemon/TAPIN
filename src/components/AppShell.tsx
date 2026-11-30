import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookIcon, ChatIcon, HomeIcon, StudyIcon, UserIcon } from './icons';

const nav = [
  { to: '/home', label: '首页', icon: HomeIcon, tab: 'home' },
  { to: '/dictionary', label: '辞书', icon: BookIcon, tab: 'dict' },
  { to: '/study', label: '学习', icon: StudyIcon, tab: 'study' },
  { to: '/community', label: '社区', icon: ChatIcon, tab: 'community' },
  { to: '/profile', label: '我的', icon: UserIcon, tab: 'profile' },
];

const titles: Record<string, string> = {
  '/home': '首页',
  '/study': '学习',
  '/review': '复习',
  '/plan': '学习计划',
  '/stats': '学习统计',
  '/dictionary': '辞书',
  '/ai': 'AI 助手',
  '/community': '社区',
  '/notifications': '通知',
  '/profile': '我的',
  '/settings': '设置',
  '/notes': '笔记',
  '/custom': '自定义词',
  '/overview': '总览',
  '/status': '运行状态',
  '/hidden': '隐藏',
};

function tabOf(path: string): string {
  if (path.startsWith('/dictionary') || path.startsWith('/word')) return 'dict';
  if (path.startsWith('/study') || path.startsWith('/review') || path.startsWith('/plan') || path.startsWith('/stats'))
    return 'study';
  if (path.startsWith('/ai')) return 'ai';
  if (path.startsWith('/community')) return 'community';
  if (path.startsWith('/profile') || path.startsWith('/settings') || path.startsWith('/notifications')) return 'profile';
  if (path.startsWith('/notes') || path.startsWith('/custom')) return 'extra';
  return 'home';
}

export function AppShell() {
  const location = useLocation();
  const tab = tabOf(location.pathname);
  const isDetail = /^\/(word|dictionary|chat|extra|result)\//.test(location.pathname);

  useEffect(() => {
    document.body.dataset.tab = tab;
    return () => {
      delete document.body.dataset.tab;
    };
  }, [tab]);

  return (
    <div className="shell">
      <aside className="rail" aria-label="主导航">
        <NavLink to="/home" className="rail-logo" aria-label="TAPIN 首页">
          T
        </NavLink>
        {nav.map((item) => {
          const Icon = item.icon;
          const active = item.to === '/home' ? location.pathname === '/home' : location.pathname.startsWith(item.to);
          return (
            <NavLink key={item.to} to={item.to} className={`rail-item${active ? ' active' : ''}`}>
              <Icon />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <div className="topbar-title">{isDetail ? '详情' : titles[location.pathname] ?? 'TAPIN'}</div>
            <div className="topbar-sub">TAPIN</div>
          </div>
          <div className="topbar-actions">
            <NavLink to="/notifications" className="btn btn-ghost btn-sm" aria-label="通知">
              通知
            </NavLink>
            <NavLink to="/settings" className="btn btn-ghost btn-sm" aria-label="设置">
              设置
            </NavLink>
          </div>
        </header>
        <Outlet />
      </div>

      <nav className="tabbar" aria-label="底部导航">
        {nav.map((item) => {
          const Icon = item.icon;
          const active = item.to === '/home' ? location.pathname === '/home' : location.pathname.startsWith(item.to);
          return (
            <NavLink key={item.to} to={item.to} className={`tab${active ? ' active' : ''}`}>
              <Icon />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

export function Page({
  children,
  narrow,
  className = '',
}: {
  children: ReactNode;
  narrow?: boolean;
  className?: string;
}) {
  return <main className={`page${narrow ? ' page-narrow' : ''} ${className}`}>{children}</main>;
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">·</div>
      <div className="card-title">{title}</div>
      {hint ? <div className="small">{hint}</div> : null}
      {action}
    </div>
  );
}

export function Loading() {
  return (
    <div className="center-screen">
      <div className="spinner" aria-label="加载中" />
    </div>
  );
}
