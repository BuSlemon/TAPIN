/* 首页（P-01）：桌面 Sketch 画板。
 * 首页为纯静态导航中枢，学习概况由 DesktopHome 之外的页面承载。
 * 仍保留 library.home() 读取，用于启动页门控与失败时的错误重试。
 */

import { useEffect } from 'react';
import { markHomeFailed, markHomeReady } from '../../application/boot/splashGate';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { LibraryHome } from '../../application/contracts/library';
import { PageState } from '../components/PageState';
import { DesktopHome } from '../components/home/DesktopHome';
import { useAsync } from '../hooks/useAsync';

export function OverviewPage() {
  const { services } = useServices();

  const { state, reload } = useAsync<LibraryHome>(async () => {
    const { lang } = unwrap(await services.library.activeLang());
    return unwrap(await services.library.home(lang));
  });

  const failed = state.status === 'error';
  const settled = state.status === 'ready';

  /* 首屏失败：立即让启动页退场，错误态与重试不被覆盖层遮住；
     成功且布局稳定后（两帧）再报告 HOME READY。StrictMode 下标记幂等。 */
  useEffect(() => {
    if (failed) {
      markHomeFailed();
      return undefined;
    }
    if (!settled) return undefined;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => markHomeReady());
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [failed, settled]);

  return (
    <PageState state={state} onRetry={reload} loadingText="正在读取今日学习数据…">
      {() => <DesktopHome />}
    </PageState>
  );
}
