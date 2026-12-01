/* 应用外壳：桌面舞台 + 页面骨架 + 覆盖层。页面切换不重建服务上下文。 */

import { useCallback, useEffect, useRef } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { ServicesProvider, useServices } from './ServicesProvider';
import { OverviewPage } from '../presentation/pages/OverviewPage';
import { WebPageDetailPage } from '../presentation/pages/WebPageDetailPage';
import { DictWordsPage } from '../presentation/pages/DictWordsPage';
import { WordDetailPage } from '../presentation/pages/WordDetailPage';
import { HiddenWordsPage } from '../presentation/pages/HiddenWordsPage';
import { CustomWordsPage } from '../presentation/pages/CustomWordsPage';
import { ReviewPage } from '../presentation/pages/ReviewPage';
import { StudyPage } from '../presentation/pages/StudyPage';
import { ResultPage } from '../presentation/pages/ResultPage';
import { ExtraPage } from '../presentation/pages/ExtraPage';
import { StatusPage } from '../presentation/pages/StatusPage';
import { StatsPage } from '../presentation/pages/StatsPage';
import { PlanPage } from '../presentation/pages/PlanPage';
import { NotesPage } from '../presentation/pages/NotesPage';
import { NotificationCenterPage } from '../presentation/pages/NotificationCenterPage';
import { PageTransition } from '../presentation/components/shell/AppShell';
import { DesktopStage } from '../presentation/components/shell/DesktopStage';
import { DictionaryWorkspaceProvider } from '../presentation/components/dictionary/workspace/DictionaryWorkspaceProvider';
import { ChatWindowProvider } from '../presentation/components/chat/ChatWindowProvider';
import {
  NotificationRuntimeProvider,
  useNotificationRuntime
} from '../presentation/components/notifications/NotificationRuntime';
import { OverlayHost, useToast } from '../presentation/components/overlays/OverlayHost';
import { SplashIntro } from '../presentation/components/SplashIntro';
import { markHomeReady } from '../application/boot/splashGate';
import { directionForPath, routeMetaFor } from '../presentation/navigation/routes';
import { setMotionPreference, useMotionAttribute } from '../presentation/motion/runtime';

/* 路由表：统一桌面舞台，location 由调用方固定以配合层级转场。 */
function AppRoutes({ location }: { location: Location }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/home" element={<OverviewPage />} />
      <Route path="/overview" element={<Navigate to="/home" replace />} />
      <Route path="/review" element={<ReviewPage />} />
      <Route path="/dictionary" element={<Navigate to="/home" replace />} />
      <Route path="/dictionary/web" element={<WebPageDetailPage />} />
      <Route path="/dictionary/:dictId" element={<DictWordsPage />} />
      <Route path="/word/:wordId" element={<WordDetailPage />} />
      <Route path="/hidden" element={<HiddenWordsPage />} />
      <Route path="/custom" element={<CustomWordsPage />} />
      <Route path="/status" element={<StatusPage />} />
      <Route path="/study" element={<StudyPage />} />
      <Route path="/result/:id" element={<ResultPage />} />
      <Route path="/extra/:id" element={<ExtraPage />} />
      <Route path="/ai" element={<Navigate to="/home" replace />} />
      <Route path="/notifications" element={<NotificationCenterPage />} />
      <Route path="/stats" element={<StatsPage />} />
      <Route path="/plan" element={<PlanPage />} />
      <Route path="/notes" element={<NotesPage />} />
      {/* 社区 / 设置：桌面端由 DesktopStage 打开同款半屏抽出面板，路由仅作入口重定向。 */}
      <Route path="/community" element={<Navigate to="/home" replace />} />
      <Route path="/profile" element={<Navigate to="/home" replace />} />
      <Route path="/settings" element={<Navigate to="/home" replace />} />
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}

function Shell() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const meta = routeMetaFor(location.pathname);
  const { services } = useServices();
  const notification = useNotificationRuntime();
  const toast = useToast();

  /* 系统通知被点按后直接进入正式通知中心（不再打开模拟通知抽屉）。 */
  const openCenter = useCallback(() => {
    navigate('/notifications');
  }, [navigate]);

  const openCenterRef = useRef(openCenter);
  openCenterRef.current = openCenter;
  const lastDrawerRequest = useRef(notification.drawerRequest);
  useEffect(() => {
    if (notification.drawerRequest === lastDrawerRequest.current) return;
    lastDrawerRequest.current = notification.drawerRequest;
    openCenterRef.current();
  }, [notification.drawerRequest]);

  /* 通知运行时只产出提示消息，由外壳在 OverlayHost 内转成 Toast。 */
  const lastFlash = useRef(0);
  useEffect(() => {
    const flash = notification.flash;
    if (!flash || flash.id === lastFlash.current) return;
    lastFlash.current = flash.id;
    toast(flash.message, flash.tone);
  }, [notification.flash, toast]);

  useMotionAttribute();

  /* 非首页路由：Shell 只在服务就绪后渲染，双 rAF 上报 homeReady 即可开始启动动画；
     首页（含重定向）由 OverviewPage 在首屏数据 settle 后自行上报，避免只等到骨架屏。 */
  const isHomePath =
    location.pathname === '/' || location.pathname === '/home' || location.pathname === '/overview';
  useEffect(() => {
    if (isHomePath) return undefined;
    let first = 0;
    let second = 0;
    first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => markHomeReady());
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [isHomePath, location.key]);

  useEffect(() => {
    document.body.dataset.tab = meta.accent;
  }, [meta.accent]);

  /* 全局点击音：答题选项等自行播放正误音的控件用 data-sfx="none" 退出。 */
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const hit = target.closest('button, a[href], [role="switch"], [role="button"]');
      if (!hit) return;
      if (hit.closest('[data-sfx="none"]')) return;
      if (hit instanceof HTMLButtonElement && hit.disabled) return;
      services.audio.play('tap');
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [services]);

  /* 读取本地设置并应用动效强度与背景动效；设置页保存后会再次调用。 */
  useEffect(() => {
    let active = true;
    services.storage
      .settings()
      .then((result) => {
        if (!active || !result.success) return;
        setMotionPreference(result.data.animation === 'reduced' ? 'reduced' : 'full');
        document.documentElement.dataset.bgFx = result.data.backgroundFx ? 'on' : 'off';
        services.audio.configure(result.data.sfx);
        services.speech.configure(result.data.speech);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [services]);

  /* 桌面舞台：1920×1080 缩放画布 + 左侧 Rail；手机端不再提供独立 UI。 */
  return (
    <DictionaryWorkspaceProvider>
      <ChatWindowProvider>
        <div className="t-app t-app--desktop">
          <DesktopStage>
            <PageTransition direction={directionForPath(location.pathname, navigationType)}>
              <AppRoutes location={location} />
            </PageTransition>
          </DesktopStage>
        </div>
      </ChatWindowProvider>
    </DictionaryWorkspaceProvider>
  );
}

export function App() {
  return (
    <>
      {/* 启动页覆盖层挂在 ServicesProvider 之外：与数据加载无关，且位于 boot-screen 之上 */}
      <SplashIntro />
      <ServicesProvider>
        <HashRouter>
          <NotificationRuntimeProvider>
            <OverlayHost>
              <Shell />
            </OverlayHost>
          </NotificationRuntimeProvider>
        </HashRouter>
      </ServicesProvider>
    </>
  );
}
