/**
 * 路由表现层元数据（B0）。
 * 只登记页面骨架、入场方向、导航显隐与页面色相，不承载业务逻辑。
 * 未登记路由一律回退 S1 / forward / 显示导航。
 */

export type Skeleton = 'S1' | 'S2' | 'S3';
export type PageDirection = 'tab' | 'forward' | 'up' | 'back' | 'swap';

export interface RouteMeta {
  path: string;
  title: string;
  skeleton: Skeleton;
  direction: PageDirection;
  nav: boolean;
  accent: string;
  /** 页面计划批次；B0 阶段用于诚实占位提示。 */
  batch?: string;
  /** B0 阶段该路径是否仍是占位页。 */
  pending?: boolean;
  /** 子页面归属的底部导航项，与旧应用 NAV_OF 对齐。 */
  navTab?: string;
  note?: string;
}

export const ROUTES: RouteMeta[] = [
  { path: '/home', title: '首页', skeleton: 'S1', direction: 'tab', nav: true, accent: 'home' },
  {
    path: '/dictionary/web',
    title: '来源详情',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'dict',
  },
  { path: '/dictionary', title: '词书', skeleton: 'S1', direction: 'tab', nav: true, accent: 'dict' },
  {
    path: '/dictionary/:dictId',
    title: '词表',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'dict',
  },
  {
    path: '/word/:wordId',
    title: '词条',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'dict',
  },
  {
    path: '/hidden',
    title: '隐藏词库',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'dict',
  },
  {
    path: '/custom',
    title: '个人词库',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'dict',
  },
  { path: '/review', title: '复习', skeleton: 'S2', direction: 'up', nav: false, accent: 'review' },
  { path: '/status', title: '服务状态', skeleton: 'S1', direction: 'swap', nav: true, accent: 'settings' },
  {
    path: '/study',
    title: '学习',
    skeleton: 'S2',
    direction: 'up',
    nav: false,
    accent: 'study',
  },
  {
    path: '/result/:id',
    title: '结算',
    skeleton: 'S2',
    direction: 'up',
    nav: false,
    accent: 'result',
  },
  {
    path: '/extra/:id',
    title: 'EXTRA STAGE',
    skeleton: 'S2',
    direction: 'up',
    nav: false,
    accent: 'extra',
  },
  {
    path: '/ai',
    title: 'AI/CHAT',
    skeleton: 'S1',
    direction: 'tab',
    nav: false,
    accent: 'ai',
  },
  {
    path: '/notifications',
    title: '通知中心',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'extra',
  },
  {
    path: '/community',
    title: '社区',
    skeleton: 'S1',
    direction: 'tab',
    nav: false,
    accent: 'profile',
  },
  {
    path: '/profile',
    title: '我的',
    skeleton: 'S1',
    direction: 'tab',
    nav: true,
    accent: 'profile'
  },
  {
    path: '/stats',
    title: '统计',
    skeleton: 'S1',
    direction: 'forward',
    nav: false,
    accent: 'profile',
    navTab: 'profile'
  },
  {
    path: '/plan',
    title: '学习计划',
    skeleton: 'S1',
    direction: 'up',
    nav: true,
    accent: 'home',
    navTab: 'home'
  },
  {
    path: '/notes',
    title: '笔记',
    skeleton: 'S1',
    direction: 'up',
    nav: true,
    accent: 'home',
    navTab: 'home'
  },
  {
    path: '/settings',
    title: '设置',
    skeleton: 'S1',
    direction: 'forward',
    nav: true,
    accent: 'profile',
    navTab: 'profile'
  },
];

const FALLBACK: RouteMeta = {
  path: '/',
  title: 'TAPIN',
  skeleton: 'S1',
  direction: 'forward',
  nav: true,
  accent: 'home',
};

function matches(pathname: string, route: RouteMeta): boolean {
  if (pathname === route.path) return true;
  const pattern = route.path.split('/').filter(Boolean);
  const actual = pathname.split('/').filter(Boolean);
  if (pattern.some((segment) => segment.startsWith(':'))) {
    if (pattern.length !== actual.length) return false;
    return pattern.every((segment, index) =>
      segment.startsWith(':') ? actual[index].length > 0 : segment === actual[index]
    );
  }
  return pathname.startsWith(`${route.path}/`);
}

export function routeMetaFor(pathname: string): RouteMeta {
  const exact = ROUTES.find((route) => route.path === pathname);
  if (exact) return exact;

  let best: RouteMeta | undefined;
  for (const route of ROUTES) {
    if (!matches(pathname, route)) continue;
    if (!best || route.path.length > best.path.length) best = route;
  }
  return best ?? FALLBACK;
}

/** 子页面归属的导航项；未登记 navTab 时返回 null，交给 NavLink 默认判定。 */
export function navTabFor(pathname: string): string | null {
  return routeMetaFor(pathname).navTab ?? null;
}

export type NavigationTypeLike = 'POP' | 'PUSH' | 'REPLACE';

/** 入场方向：返回一律 back，其余按路由登记；未登记路由 forward。 */
export function directionForPath(
  pathname: string,
  navigationType: NavigationTypeLike = 'PUSH',
): PageDirection {
  if (navigationType === 'POP') return 'back';
  const meta = ROUTES.find((route) => matches(pathname, route));
  return meta?.direction ?? 'forward';
}

export const NAV_ITEMS = [
  { id: 'home', label: '首页', route: '/home' },
  { id: 'dict', label: '词书', route: '/dictionary' },
  { id: 'study', label: '学习', route: '/study', emphasis: true },
  { id: 'ai', label: 'AI/CHAT', route: '/ai' },
  { id: 'profile', label: '我的', route: '/profile' },
] as const;

/** 桌面左侧 Rail（Sketch：导航栏收起 120 / 展开 210），项目与底部导航不同。
 * 新稿栏目：首页 / 辞书 / AI/CHAT / 社区 / 设置；社区沿用原「个人」人像图标，
 * 指向独立的社区动态路由。 */
export const RAIL_ITEMS = [
  { id: 'home', label: '首页', route: '/home' },
  { id: 'dict', label: '辞书', route: '/dictionary' },
  { id: 'ai', label: 'AI/CHAT', route: '/ai' },
  { id: 'community', label: '社区', route: '/community' },
  { id: 'settings', label: '设置', route: '/settings' },
] as const;

export type RailItemId = (typeof RAIL_ITEMS)[number]['id'];

/** 当前路径归属的 Rail 项：设置优先判定，其余按页面色相归类。 */
export function railTabFor(pathname: string): RailItemId {
  if (pathname === '/settings' || pathname.startsWith('/settings/')) return 'settings';
  const accent = routeMetaFor(pathname).accent;
  switch (accent) {
    case 'dict':
      return 'dict';
    case 'ai':
      return 'ai';
    case 'profile':
      return 'community';
    case 'settings':
      return 'settings';
    default:
      return 'home';
  }
}
