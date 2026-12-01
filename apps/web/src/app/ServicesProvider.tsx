/* 服务上下文：启动阶段独占 loading / error / ready 三态。
 * 页面通过 useServices 获取契约，不感知底层是本地还是远端实现。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode
} from 'react';
import type { Services } from '../application/contracts';
import { markServicesError, markServicesReady } from '../application/boot/splashGate';
import { bootstrap, type BootstrapInfo } from './bootstrap';

export interface ServicesContextValue {
  services: Services;
  info: BootstrapInfo;
}

type BootPhase =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: ServicesContextValue };

const ServicesContext = createContext<ServicesContextValue | null>(null);

export function ServicesProvider({
  children,
  value
}: {
  children: ReactNode;
  /** 测试注入：提供后跳过真实启动流程。 */
  value?: ServicesContextValue;
}) {
  const [phase, setPhase] = useState<BootPhase>(() =>
    value ? { status: 'ready', value } : { status: 'loading' }
  );

  useEffect(() => {
    if (value) {
      setPhase({ status: 'ready', value });
      markServicesReady();
      return;
    }
    let active = true;
    setPhase({ status: 'loading' });
    bootstrap().then(
      (result) => {
        if (!active) return;
        setPhase({ status: 'ready', value: result });
        // 通知启动页：服务可用，可以进入 READY（首页数据仍由 OverviewPage 上报）
        markServicesReady();
      },
      (err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        setPhase({ status: 'error', message });
        // 失败必须让启动页立即让出屏幕，否则错误页会被 LOGO 永久盖住
        markServicesError(message);
      }
    );
    return () => {
      active = false;
    };
  }, [value]);

  const retry = useCallback(() => {
    window.location.reload();
  }, []);

  if (phase.status === 'loading') {
    /* 载入配置屏已移除：等待期间只保留开屏 LOGO（SplashIntro / 静态首帧），
     * 这里输出白底占位，避免出现文字与进度条。 */
    return <div className="boot-screen boot-screen--wait" aria-hidden="true" />;
  }

  if (phase.status === 'error') {
    return (
      <div className="boot-screen boot-screen--error">
        <div className="boot-screen__mark">TAPIN</div>
        <p className="boot-screen__text">启动失败</p>
        <p className="boot-screen__detail">{phase.message}</p>
        <p className="boot-screen__hint">
          请确认已执行 <code>npm run sync:legacy</code>（或直接使用 <code>npm run dev</code>）。
        </p>
        <button type="button" className="t-btn" data-variant="primary" onClick={retry}>重新加载</button>
      </div>
    );
  }

  return <ServicesContext.Provider value={phase.value}>{children}</ServicesContext.Provider>;
}

export function useServices(): ServicesContextValue {
  const value = useContext(ServicesContext);
  if (!value) throw new Error('useServices 必须在 ServicesProvider 内使用');
  return value;
}

/** 可选读取：供音效等“没有服务也要能渲染”的表现层组件使用。 */
export function useOptionalServices(): ServicesContextValue | null {
  return useContext(ServicesContext);
}
