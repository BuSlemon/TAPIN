import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installNativeShell, isNative } from './infrastructure/native/shell';
import { ThemeProvider } from './presentation/theme/ThemeProvider';
import './presentation/styles/site.css';
import './presentation/styles/pages-library.css';
import './presentation/styles/pages-study.css';
import './presentation/styles/pages-account.css';
import './presentation/styles/pages-community.css';
import './presentation/styles/study-session.css';
import './presentation/styles/theme-dark.css';

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 挂载节点');

/* 仅用于系统通知点击回传；SW 不缓存页面，也不承担后台定时。
 * 原生壳由 Capacitor 本地服务器提供资源，注册 SW 只会导致更新后资源滞留，故跳过。 */
if ('serviceWorker' in navigator && !isNative()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

void installNativeShell();

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
);
