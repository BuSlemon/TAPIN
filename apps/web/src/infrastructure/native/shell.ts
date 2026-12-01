/* Capacitor 原生壳适配：平台判断、返回键与前后台恢复。
 * Web 浏览器中 isNative() 恒为 false，所有逻辑不生效。
 */

type ResumeHandler = () => void;

const resumeHandlers = new Set<ResumeHandler>();

/** 是否运行在 Capacitor 原生壳内（jsdom / 浏览器恒为 false）。 */
export function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform() === true;
}

/** 注册原生壳回到前台的恢复回调。 */
export function onNativeResume(handler: ResumeHandler): () => void {
  resumeHandlers.add(handler);
  return () => {
    resumeHandlers.delete(handler);
  };
}

function notifyResume(): void {
  resumeHandlers.forEach((handler) => {
    try {
      handler();
    } catch {
      /* 单个恢复回调失败不影响其他任务 */
    }
  });
}

/** 安装原生壳行为：安全区标记、返回键、前后台监听。失败不阻断应用。 */
export async function installNativeShell(): Promise<void> {
  if (!isNative()) return;
  document.documentElement.classList.add('cap-native');
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) notifyResume();
    });
    await App.addListener('backButton', () => {
      const hash = window.location.hash;
      if (hash && hash !== '#/home' && window.history.length > 1) {
        window.history.back();
        return;
      }
      void App.minimizeApp();
    });
  } catch {
    /* 插件未注册时保持系统默认行为 */
  }
}
