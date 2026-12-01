/* 桌面舞台外壳（C-77）：1920×1080 固定画布按 min(vw/1920, vh/1080) 缩放居中，
 * 左侧 Rail 收起 120 / 展开 210。全站仅此一套桌面舞台。
 */

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RAIL_ITEMS, railTabFor } from '../../navigation/routes';
import type { RailItemId } from '../../navigation/routes';
import { prefersReducedMotion } from '../../motion/runtime';
import { DictionaryWorkspace } from '../dictionary/workspace/DictionaryWorkspace';
import { useDictionaryWorkspace } from '../dictionary/workspace/DictionaryWorkspaceProvider';
import { ChatWindow } from '../chat/ChatWindow';
import { useChatWindow } from '../chat/ChatWindowProvider';
import { DeskDrawer, DeskDrawerOpenProvider } from './DeskDrawer';
import type { DeskDrawerKind } from './DeskDrawer';
import { useOverlay } from '../overlays/OverlayHost';
import './desktop.css';

const STAGE_W = 1920;
const STAGE_H = 1080;

/** 悬浮层：聊天窗与辞书工作区可共存，未置顶时按最近点击决定上下顺序。 */
type DesktopLayer = 'chat' | 'dict' | 'page';

/* 舞台尺寸：以 min 缩放保证不裁切，再把不足的一边用 flex 撑满视口（无黑边、无变形）。 */
type StageMetrics = { scale: number; width: number; height: number };

function useStageMetrics(): StageMetrics {
  const compute = (): StageMetrics => {
    const vw = typeof window === 'undefined' ? STAGE_W : window.innerWidth;
    const vh = typeof window === 'undefined' ? STAGE_H : window.innerHeight;
    const scale = Math.min(vw / STAGE_W, vh / STAGE_H) || 1;
    /* 缩放后画布需覆盖整个视口：不足的一边按 1/scale 反向放大，多出的空间由 flex 分配 */
    return {
      scale,
      width: Math.max(STAGE_W, vw / scale),
      height: Math.max(STAGE_H, vh / scale),
    };
  };
  const [metrics, setMetrics] = useState<StageMetrics>(compute);

  useEffect(() => {
    const update = () => setMetrics(compute());
    update();
    window.addEventListener('resize', update);
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    return () => {
      window.removeEventListener('resize', update);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return metrics;
}

/* Rail 图标：按 Sketch「导航栏（收起）」实测坐标（条目 100×100 局部坐标系）精确复刻，
 * 含旋转后的斜杆；主色 / 点缀色由 --dt-rail-fg / --dt-rail-accent 提供，
 * 以覆盖 收起·展开 × 未选中·选中 四态（选中态仅换色，几何完全一致）。 */
function RailIcon({ id }: { id: RailItemId }) {
  switch (id) {
    case 'home': /* Sketch：横杆 60×12 + 竖杆（原 60×12 旋转 -90°） */
      return (
        <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
          <rect x="30" y="20" width="60" height="12" fill="var(--dt-rail-fg)" />
          <rect
            x="30"
            y="50"
            width="60"
            height="12"
            transform="rotate(-90 60 56)"
            fill="var(--dt-rail-fg)"
          />
        </svg>
      );
    case 'dict': /* Sketch：书壳 60×50（旋转 -90°）+ 书页 45×55 + 书脊 5×20 */
      return (
        <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
          <rect
            x="25"
            y="25"
            width="60"
            height="50"
            transform="rotate(-90 55 50)"
            fill="var(--dt-rail-fg)"
          />
          <rect x="30" y="25" width="45" height="55" fill="var(--dt-rail-accent)" />
          <rect x="30" y="60" width="5" height="20" fill="var(--dt-rail-fg)" />
        </svg>
      );
    case 'ai': /* Sketch：气泡 50×35 + 底线 50×2 + 两点 4×10 + 顶杆 12×4 */
      return (
        <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
          <rect x="30" y="35" width="50" height="35" fill="var(--dt-rail-accent)" />
          <rect x="30" y="68" width="50" height="2" fill="var(--dt-rail-fg)" />
          <rect x="62" y="50" width="4" height="10" fill="var(--dt-rail-fg)" />
          <rect x="41" y="50" width="4" height="10" fill="var(--dt-rail-fg)" />
          <rect x="49" y="31" width="12" height="4" fill="var(--dt-rail-fg)" />
        </svg>
      );
    case 'community': /* 社区沿用 Sketch 原「个人」两个人像（浅色在后、深色在前） */
      return (
        <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
          <rect x="55" y="15" width="25" height="20" fill="var(--dt-rail-accent)" />
          <rect
            x="49.5"
            y="30.5"
            width="35"
            height="50"
            transform="rotate(-90 67 55.5)"
            fill="var(--dt-rail-accent)"
          />
          <rect x="42" y="21" width="25" height="20" fill="var(--dt-rail-fg)" />
          <rect
            x="36.5"
            y="36.5"
            width="35"
            height="50"
            transform="rotate(-90 54 61.5)"
            fill="var(--dt-rail-fg)"
          />
        </svg>
      );
    case 'settings': /* Sketch：四向杆（竖/横/-43.98°/-136.02°）+ 中心块 10×10 */
      return (
        <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
          <rect
            x="51.83"
            y="26.17"
            width="10"
            height="47.67"
            transform="rotate(-90 56.83 50)"
            fill="var(--dt-rail-fg)"
          />
          <rect x="51.65" y="27" width="10.36" height="46" fill="var(--dt-rail-fg)" />
          <rect
            x="51.74"
            y="24.54"
            width="10.18"
            height="50.91"
            transform="rotate(-43.98 56.83 50)"
            fill="var(--dt-rail-fg)"
          />
          <rect
            x="51.74"
            y="24.54"
            width="10.18"
            height="50.91"
            transform="rotate(-136.02 56.83 50)"
            fill="var(--dt-rail-fg)"
          />
          <rect
            x="51.83"
            y="44.82"
            width="10"
            height="10.36"
            transform="rotate(-90 56.83 50)"
            fill="var(--dt-rail-accent)"
          />
        </svg>
      );
    default:
      return null;
  }
}

/* Rail：logo 为纯贴图；未选中 #CCCCCC / 选中 #7A7A7A；
 * 当前页标签为单例 10×100 指示条（收起亦可见，切换栏目带加速度平移）；悬停自动展开/收起。 */
function DesktopRail({
  topLayer,
  onFocusLayer,
  drawer,
  onToggleDrawer,
  onCloseDrawer,
}: {
  topLayer: DesktopLayer;
  onFocusLayer: (layer: DesktopLayer) => void;
  drawer: DeskDrawerKind | null;
  onToggleDrawer: (kind: DeskDrawerKind) => void;
  onCloseDrawer: () => void;
}) {
  /* 悬停与键盘焦点分开记录：点击导航项引发的失焦不得在鼠标仍停留时收起导航栏。 */
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const expanded = hovered || focused;
  const location = useLocation();
  const workspace = useDictionaryWorkspace();
  const chat = useChatWindow();
  /* 辞书 / AI 可同时展开：指示条跟随当前焦点与路由；置顶只影响图层，不劫持导航指示。
   * 计划 / 笔记 / 复习从首页卡片抽出，不属于左侧导航栏目，展开时左侧不选中任何功能。 */
  const drawerRailId: RailItemId | null =
    drawer === 'community' || drawer === 'settings' ? drawer : null;
  const activeId: RailItemId | null =
    chat.open && topLayer === 'chat'
      ? 'ai'
      : workspace.open && topLayer === 'dict'
        ? 'dict'
        : drawer && topLayer === 'page'
          ? drawerRailId
          : railTabFor(location.pathname);

  const listRef = useRef<HTMLDivElement>(null);
  const staticRef = useRef<HTMLSpanElement>(null);
  const moveRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<Partial<Record<RailItemId, HTMLElement | null>>>({});
  const placedRef = useRef(false);
  const prevIdRef = useRef<RailItemId | null>(null);
  const activeIdRef = useRef<RailItemId | null>(activeId);
  const timersRef = useRef<number[]>([]);

  /* 读取元素当前纵向位移：过渡中取计算后的矩阵（实时值），否则回退内联值 */
  const readTranslateY = (el: HTMLElement | null): number | null => {
    if (!el) return null;
    const tr = getComputedStyle(el).transform;
    if (tr && tr !== 'none' && tr.startsWith('matrix(')) {
      const parts = tr.slice(7, -1).split(',').map(Number);
      if (parts.length >= 6) return parts[5];
    }
    const inline = /translateY\(([-\d.]+)px\)/.exec(el.style.transform);
    return inline ? Number.parseFloat(inline[1]) : null;
  };

  /* 切页：移动标签从旧位置加速移动到新位置；动画结束后静态标签就位、原移动标签 200ms 淡出。 */
  useEffect(() => {
    activeIdRef.current = activeId;
    const staticEl = staticRef.current;
    const moveEl = moveRef.current;
    /* 抽屉覆盖页面对应的内容不属于左侧栏目：隐藏指示条，关闭后重新静态就位。 */
    if (!activeId) {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
      if (staticEl) {
        staticEl.style.transition = 'none';
        staticEl.style.opacity = '0';
      }
      if (moveEl) {
        moveEl.style.transition = 'none';
        moveEl.style.opacity = '0';
      }
      prevIdRef.current = null;
      placedRef.current = false;
      return;
    }
    const item = itemRefs.current[activeId];
    if (!item || !staticEl || !moveEl) return;

    const to = item.offsetTop;
    const prevId = prevIdRef.current;
    prevIdRef.current = activeId;

    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];

    const settleStatic = () => {
      staticEl.style.transition = 'none';
      staticEl.style.transform = `translateY(${to}px)`;
      staticEl.style.opacity = '1';
      moveEl.style.transition = 'none';
      moveEl.style.transform = `translateY(${to}px)`;
      moveEl.style.opacity = '0';
    };

    /* 首次定位 / 无切换 / 减动效：直接静态就位，不做位移动画 */
    if (!placedRef.current || prevId === null || prevId === activeId || prefersReducedMotion()) {
      settleStatic();
      placedRef.current = true;
      return;
    }

    const prevItem = itemRefs.current[prevId];
    const current = readTranslateY(moveEl);
    const from =
      current !== null && moveEl.style.opacity === '1'
        ? current
        : prevItem
          ? prevItem.offsetTop
          : to;

    const MOVE_MS = 480;
    const FADE_MS = 200;

    /* 静态标签先隐藏，移动标签从旧位置接管 */
    staticEl.style.transition = 'none';
    staticEl.style.opacity = '0';
    moveEl.style.transition = 'none';
    moveEl.style.transform = `translateY(${from}px)`;
    moveEl.style.opacity = '1';

    let raf = window.requestAnimationFrame(() => {
      raf = window.requestAnimationFrame(() => {
        moveEl.style.transition = `transform ${MOVE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)`;
        moveEl.style.transform = `translateY(${to}px)`;
      });
    });

    const moveTimer = window.setTimeout(() => {
      /* 动画结束：静态标签在当前位置接管，原移动标签淡出 */
      staticEl.style.transition = 'none';
      staticEl.style.transform = `translateY(${to}px)`;
      staticEl.style.opacity = '1';
      moveEl.style.transition = `opacity ${FADE_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`;
      moveEl.style.opacity = '0';
      const fadeTimer = window.setTimeout(() => {
        moveEl.style.transition = 'none';
        moveEl.style.transform = `translateY(${to}px)`;
      }, FADE_MS);
      timersRef.current.push(fadeTimer);
    }, MOVE_MS + 20);
    timersRef.current.push(moveTimer);

    return () => {
      window.cancelAnimationFrame(raf);
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    };
  }, [activeId]);

  /* 列表高度变化（窗口尺寸 / 字体就绪）时瞬时重定位静态标签；仅高度变化触发，避免宽度动画打断切页。 */
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let lastHeight: number | null = null;
    const observer = new ResizeObserver((entries) => {
      const height = entries[0]?.contentRect.height ?? list.clientHeight;
      if (lastHeight === null) {
        lastHeight = height;
        return;
      }
      if (Math.abs(height - lastHeight) < 0.5) return;
      lastHeight = height;
      const id = activeIdRef.current;
      const staticEl = staticRef.current;
      const moveEl = moveRef.current;
      if (!id) {
        if (staticEl) staticEl.style.opacity = '0';
        if (moveEl) moveEl.style.opacity = '0';
        return;
      }
      const item = itemRefs.current[id];
      if (item && staticEl) {
        staticEl.style.transition = 'none';
        staticEl.style.transform = `translateY(${item.offsetTop}px)`;
        staticEl.style.opacity = '1';
      }
      if (moveEl) moveEl.style.opacity = '0';
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      className={`dt-rail${expanded ? ' dt-rail--open' : ''}`}
      aria-label="桌面导航"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => {
        /* 仅键盘聚焦（:focus-visible）锁定展开；鼠标点击后的聚焦不阻止移开后收起。 */
        const target = event.target;
        setFocused(target instanceof Element && target.matches(':focus-visible'));
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div className="dt-rail__logo" aria-hidden="true">
        <i>
          <svg viewBox="0 0 80 80" width="80" height="80">
            <defs>
              {/* 斜向矩形作为切割路径：黑色=从黄色中挖空，形成可透出任意下层背景的透明镂空 */}
              <mask id="dt-rail-logo-cut" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">
                <rect x="0" y="0" width="80" height="80" fill="#fff" />
                <polygon points="49.94,3.95 28.82,67.84 16.22,63.67 37.34,-0.22" fill="#000" />
              </mask>
            </defs>
            <g mask="url(#dt-rail-logo-cut)">
              <polygon fill="#FFE600" points="80,18.68 45,18.68 46.88,12.72 49.38,6.49 80,6.49 80,18.68" />
              <polygon fill="#FFE600" points="0,6.22 35.56,6.22 30.96,18.76 0,18.76 0,6.22" />
              <polygon fill="#FFE600" points="45,18.68 45,80 31.66,80 31.66,59.44 45,18.68" />
            </g>
          </svg>
        </i>
      </div>
      <div className="dt-rail__list" ref={listRef}>
        <span className="dt-rail__marker dt-rail__marker--static" ref={staticRef} aria-hidden="true" />
        <span className="dt-rail__marker dt-rail__marker--move" ref={moveRef} aria-hidden="true" />
        {RAIL_ITEMS.map((item) => {
          const current = activeId !== null && item.id === activeId;
          const className = `dt-rail__item${current ? ' is-active' : ''}`;
          const content = (
            <>
              <span className="dt-rail__icon" aria-hidden="true">
                <RailIcon id={item.id} />
              </span>
              <span className="dt-rail__label">{item.label}</span>
            </>
          );
          /* 辞书 / AI 不跳转：作为悬浮面板与聊天窗的开合开关，其余栏目保持路由跳转。 */
          if (item.id === 'dict') {
            return (
              <button
                key={item.id}
                type="button"
                data-rail-id={item.id}
                ref={(element) => {
                  itemRefs.current[item.id] = element;
                }}
                className={className}
                title={item.label}
                aria-expanded={workspace.open}
                onClick={() => {
                  /* 已展开但焦点不在辞书：切焦点，不收起。 */
                  if (workspace.open && topLayer !== 'dict') onFocusLayer('dict');
                  else workspace.toggleWorkspace();
                }}
              >
                {content}
              </button>
            );
          }
          if (item.id === 'ai') {
            return (
              <button
                key={item.id}
                type="button"
                data-rail-id={item.id}
                ref={(element) => {
                  itemRefs.current[item.id] = element;
                }}
                className={className}
                title={item.label}
                aria-expanded={chat.open}
                onClick={() => {
                  /* 导航栏只负责聚焦/打开，不负责关闭：避免点击导航导致聊天窗重开或收起。 */
                  if (chat.open) onFocusLayer('chat');
                  else chat.toggleWindow();
                }}
              >
                {content}
              </button>
            );
          }
          /* 社区 / 设置：与辞书同款，作为半屏抽出面板的开合开关，不跳转整页。 */
          if (item.id === 'community' || item.id === 'settings') {
            return (
              <button
                key={item.id}
                type="button"
                data-rail-id={item.id}
                ref={(element) => {
                  itemRefs.current[item.id] = element;
                }}
                className={className}
                title={item.label}
                aria-expanded={drawer === item.id}
                onClick={() => {
                  onToggleDrawer(item.id);
                  onFocusLayer('page');
                }}
              >
                {content}
              </button>
            );
          }
          return (
            <Link
              key={item.id}
              to={item.route}
              data-rail-id={item.id}
              ref={(element) => {
                itemRefs.current[item.id] = element;
              }}
              className={className}
              aria-current={current ? 'page' : undefined}
              title={item.label}
              onClick={() => {
                workspace.closeWorkspace();
                /* 已完整渲染的首页不重播展开动画：导航时只收起侧边面板。 */
                if (drawer) onCloseDrawer();
                /* 导航栏切页：CHAT 保持打开，但导航指示与焦点回到页面。 */
                onFocusLayer('page');
              }}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** 桌面舞台：左侧 Rail + 内容区（页面在内容区内自行铺满，画布覆盖整个视口无黑边）。 */
export function DesktopStage({ children }: { children: ReactNode }) {
  const { scale, width, height } = useStageMetrics();
  const { pathname, state: routeState } = useLocation();
  const navigate = useNavigate();
  /* /review 带 mode 时是全屏复习会话，不能抽成半屏面板。 */
  const reviewSession =
    pathname === '/review' &&
    !!(routeState as { mode?: unknown } | null)?.mode;
  const { open, openWorkspace, closeWorkspace } = useDictionaryWorkspace();
  const overlay = useOverlay();
  const chat = useChatWindow();
  const chatOpen = chat.open;
  const openChatWindow = chat.openWindow;
  /* 未置顶时最近点击的窗口在上；聊天窗置顶后恒定高于辞书面板。 */
  const [topLayer, setTopLayer] = useState<DesktopLayer>('chat');
  /* 社区 / 设置半屏抽出面板：与辞书工作区互斥（同一位置），可被 Esc / 面板外点击收起。 */
  const [drawer, setDrawer] = useState<DeskDrawerKind | null>(null);
  /* 置顶：在导航栏（40）下方、其余所有窗口（≤35）上方；未置顶按最近点击决定上下。 */
  const chatZ = chat.pinned ? 39 : topLayer === 'chat' ? 35 : 20;
  const dictZ = topLayer === 'dict' && !chat.pinned ? 35 : 30;

  /* 直接访问 /dictionary（桌面）时打开辞书面板；/ai 时打开聊天窗；
   * /settings、/community、/profile、/plan、/notes、/review 打开同款半屏面板；路由由 AppRoutes 重定向回首页。 */
  useEffect(() => {
    if (pathname === '/dictionary') openWorkspace('dictionary');
    else if (pathname === '/ai') openChatWindow();
    else if (pathname === '/settings') {
      setDrawer('settings');
      setTopLayer('page');
      navigate('/home', { replace: true });
    } else if (pathname === '/community' || pathname === '/profile') {
      setDrawer('community');
      setTopLayer('page');
      navigate('/home', { replace: true });
    } else if (
      pathname === '/plan' ||
      pathname === '/notes' ||
      (pathname === '/review' && !reviewSession)
    ) {
      setDrawer(pathname === '/plan' ? 'plan' : pathname === '/notes' ? 'notes' : 'review');
      setTopLayer('page');
      navigate('/home', { replace: true });
    }
  }, [pathname, reviewSession, openWorkspace, openChatWindow, navigate]);

  /* 跳到其它页面时收起半屏面板；上述直达入口与其重定向回声除外。 */
  const lastPathRef = useRef(pathname);
  useEffect(() => {
    const prev = lastPathRef.current;
    lastPathRef.current = pathname;
    if (
      pathname === '/settings' ||
      pathname === '/community' ||
      pathname === '/profile' ||
      pathname === '/plan' ||
      pathname === '/notes' ||
      (pathname === '/review' && !reviewSession)
    ) {
      return;
    }
    if (
      prev === '/settings' ||
      prev === '/community' ||
      prev === '/profile' ||
      prev === '/plan' ||
      prev === '/notes' ||
      prev === '/review'
    ) {
      return;
    }
    setDrawer(null);
  }, [pathname, reviewSession]);

  /* 打开辞书时收起半屏面板，避免两个同位置面板叠在一起。 */
  useEffect(() => {
    if (open) setDrawer(null);
  }, [open]);

  /* 面板外点击 / Esc 收起。弹层（OverlayHost 通过 portal 渲染）不算面板外：
   * 否则抽屉里的删除确认一弹出，半屏面板会先被收起。 */
  useEffect(() => {
    if (!drawer) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest('.dt-side') ||
        target.closest('.t-overlay') ||
        target.closest('[data-rail-id="settings"]') ||
        target.closest('[data-rail-id="community"]')
      ) {
        return;
      }
      setDrawer(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      /* 弹层打开时 Esc 只关弹层，半屏面板保持原状。 */
      if (document.querySelector('.t-overlay')) return;
      setDrawer(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [drawer]);

  /* 全站右键：锁定浏览器菜单，改为「关闭最上层窗口 / 返回上一页」。
   * 例外：CHAT 窗口、可编辑控件，以及已自行处理右键的组件（defaultPrevented）。 */
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-chat-window]')) return;
      if (
        target.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""], [data-native-context-menu]'
        )
      ) {
        return;
      }
      event.preventDefault();
      if (overlay.activeId) {
        overlay.close();
        return;
      }
      /* 学习页内部弹层：先取消退出确认 / 收起单词卡。 */
      if (document.querySelector('.ss-confirm, .ss-word-pop')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return;
      }
      if (drawer) {
        setDrawer(null);
        return;
      }
      if (open) {
        closeWorkspace();
        return;
      }
      if (pathname !== '/home') {
        navigate(-1);
      }
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, [overlay, drawer, open, closeWorkspace, pathname, navigate]);

  const toggleDrawer = (kind: DeskDrawerKind) => {
    const next = drawer === kind ? null : kind;
    if (next) closeWorkspace();
    setDrawer(next);
  };

  /** 首页卡片抽出面板：不改变路由，首页保持已渲染状态。 */
  const openDrawer = (kind: DeskDrawerKind) => {
    closeWorkspace();
    setDrawer(kind);
    setTopLayer('page');
  };

  /* 新打开的窗口自动升到最上层。 */
  useEffect(() => {
    if (chatOpen) setTopLayer('chat');
  }, [chatOpen]);

  useEffect(() => {
    if (open) setTopLayer('dict');
  }, [open]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-chat-window]')) setTopLayer('chat');
    else if (target.closest('.dt-ws')) setTopLayer('dict');
    else if (target.closest('.dt-side')) setTopLayer('page');
  };

  return (
    <div
      className="dt-stage"
      style={
        {
          '--dt-scale': String(scale),
          /* 舞台实际尺寸：浮窗拖拽/复位按真实舞台边界收口（超宽/竖高窗口）。 */
          '--dt-stage-w': String(Math.round(width)),
          '--dt-stage-h': String(Math.round(height)),
          /* 小字补偿：舞台整体等比缩放会压小正文，阅读面按 1/scale 反向放大（上限 1.75）。 */
          '--dt-type': String(Math.min(1.75, Math.max(1, 1 / scale))),
          '--dt-chat-z': String(chatZ),
          '--dt-dict-z': String(dictZ),
          width: `${width}px`,
          height: `${height}px`,
        } as CSSProperties
      }
      onPointerDownCapture={handlePointerDown}
    >
      <DesktopRail
        topLayer={topLayer}
        onFocusLayer={setTopLayer}
        drawer={drawer}
        onToggleDrawer={toggleDrawer}
        onCloseDrawer={() => setDrawer(null)}
      />
      <main className="dt-stage__main">
        <DeskDrawerOpenProvider onOpen={openDrawer}>{children}</DeskDrawerOpenProvider>
      </main>
      <DictionaryWorkspace />
      <DeskDrawer kind={drawer} onClose={() => setDrawer(null)} />
      <ChatWindow />
    </div>
  );
}
