/**
 * 启动门控（轻量外部 store，不依赖 React 上下文）。
 *
 * 启动页只有在以下三件事都成立后才允许播放：
 *  1. ServicesProvider bootstrap 成功（servicesReady）；
 *  2. 首页首屏 useAsync（library.home / notes.stats）全部成功（homeReady）；
 *  3. 布局稳定（由 SplashIntro 在 READY 后自行等待 document.fonts.ready + 双 rAF）。
 *
 * 首页由 OverviewPage 上报 homeReady；非首页路由由 Shell 在 services 就绪后双 rAF 上报。
 * 首屏任一请求失败时上报 homeFailed：启动页必须立即让出屏幕，错误页与重试要可见。
 * bootstrap 失败时立即上报 services=error：同样立即让出屏幕，不播放动画。
 *
 * 模块级快照 + 订阅：订阅晚于事件也不会丢状态。
 * 冷启动只播一次：模块状态随页面生命周期存在，不做持久化。
 */

export type ServicesPhase = 'pending' | 'ready' | 'error';

export interface GateSnapshot {
  /** 服务层初始化状态：pending 初始化中 / ready 可用 / error 失败 */
  services: ServicesPhase;
  /** services 失败时的提示文案 */
  errorMessage: string;
  /** 首屏数据是否全部成功且布局稳定 */
  homeReady: boolean;
  /** 首屏任一请求失败：启动页立即让出屏幕，由页面错误态接管 */
  homeFailed: boolean;
}

let snapshot: GateSnapshot = {
  services: 'pending',
  errorMessage: '',
  homeReady: false,
  homeFailed: false
};

const listeners = new Set<() => void>();

const emit = (patch: Partial<GateSnapshot>) => {
  const next: GateSnapshot = { ...snapshot, ...patch };
  if (
    next.services === snapshot.services &&
    next.errorMessage === snapshot.errorMessage &&
    next.homeReady === snapshot.homeReady &&
    next.homeFailed === snapshot.homeFailed
  ) {
    return;
  }
  snapshot = next;
  listeners.forEach((listener) => listener());
};

/** bootstrap 成功：Shell 已可渲染。 */
export const markServicesReady = (): void => {
  emit({ services: 'ready' });
};

/** bootstrap 失败：启动页立即退场，不播放动画。 */
export const markServicesError = (message: string): void => {
  emit({ services: 'error', errorMessage: message });
};

/** 首屏内容全部成功且布局稳定后上报；重复调用幂等。 */
export const markHomeReady = (): void => {
  emit({ homeReady: true });
};

/** 首屏任一请求失败：启动页立即退场（不播放动画），露出页面错误态与重试。 */
export const markHomeFailed = (): void => {
  emit({ homeFailed: true });
};

export const getGateSnapshot = (): GateSnapshot => snapshot;

export const subscribeGate = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** 仅供单测重置模块状态，业务代码不要调用。 */
export const resetSplashGate = (): void => {
  snapshot = { services: 'pending', errorMessage: '', homeReady: false, homeFailed: false };
  listeners.clear();
};
