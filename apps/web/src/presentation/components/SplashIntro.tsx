/* 启动页覆盖层（X 式）：静态首帧 → 就绪 → 单条时间轴 → 交还真实页面。
 *
 * 状态机（禁止重复触发 / 提前播放 / 结束后残留）：
 *   INITIALIZING  index.html 的静态首帧完全静止；React 覆盖层用同一几何顶替
 *   READY         门控满足（servicesReady && homeReady）且未要求减少动效
 *   PLAYING       单条 rAF 时间轴驱动全部属性（1717ms，阶段相互重叠）
 *   COMPLETED     覆盖层卸载、html 标记清理，真实页面独立可交互
 *
 * 覆盖层只是叠在真实 React UI 上的一层（激活期拦截误点），不改页面结构，
 * 也不压制页面自身的入场动画：横杠下方那条竖笔随第一段横向展开同步向下伸到画布底边；
 * 947ms 铺满后两块内缘向中线合拢、外缘同时向外滑出（不停顿），斜缝原位由纸白蒙版 350ms 淡出；
 * 整张贴图共用一条淡出时间轴（797ms 起、1420ms），2217ms 归零后才卸载覆盖层；
 * 真实页面独立 1770ms 淡入（947ms 起；2217ms 卸载时约 0.978，随后交接 CSS 过渡收到 1）。
 * 所有形态由 SVG 路径 + clipPath 几何形变完成，不使用任何位图。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../motion/runtime';
import { getGateSnapshot, subscribeGate } from '../../application/boot/splashGate';
import './splash.css';

const VIEW_W = 1440;
const VIEW_H = 1024;

const YELLOW = '#FFE600';

/* 设计画布中心：LOGO 与斜缝整体居中于此。
   preserveAspectRatio="xMidYMid slice" 只裁切、不移动画布中心，
   因此任意窗口宽高比下 LOGO 都落在可视区正中（自适应，不做非等比拉伸）。 */
const CENTER_X = VIEW_W / 2;
const CENTER_Y = VIEW_H / 2;
/* 斜缝斜率：每向下 1 单位左移 318/1023，与原始 LOGO 斜切口一致 */
const SEAM_SLOPE = 318 / 1023;

/* 紧凑首帧外接框 269×263（横杠 + 竖笔），几何取自原始 LOGO 等比缩放 */
const MARK_W = 269;
const MARK_H = 263;
const BAR_H = 44;
const GAP_W = 48;
/* 横杠可见区，整体居中于画布中心 */
const BAR_LEFT = CENTER_X - MARK_W / 2; // 585.5
const BAR_RIGHT = CENTER_X + MARK_W / 2; // 854.5
const BAR_TOP = CENTER_Y - MARK_H / 2; // 380.5
const BAR_BOTTOM = BAR_TOP + BAR_H; // 424.5
/* 竖笔：与横杠同宽，从横杠下沿向下延伸，相对位置与原 LOGO 一致 */
const STEM_LEFT = BAR_LEFT + 105; // 690.5
const STEM_RIGHT = BAR_LEFT + 149; // 734.5
const STEM_BOTTOM = BAR_TOP + MARK_H; // 643.5
const STEM_NOTCH_Y = BAR_TOP + 196; // 576.5
const STEM_CHAMFER_Y = BAR_TOP + 52; // 432.5

/* 斜缝：相对横杠左端的水平偏移与原始几何一致，整体随 LOGO 居中 */
const SEAM_TOP_LEFT = BAR_LEFT + 237; // 822.5
const SEAM_TOP_RIGHT = SEAM_TOP_LEFT + GAP_W; // 870.5
const SEAM_BOTTOM_LEFT = SEAM_TOP_LEFT - SEAM_SLOPE * VIEW_H;
const SEAM_BOTTOM_RIGHT = SEAM_TOP_RIGHT - SEAM_SLOPE * VIEW_H;
/* 斜缝纸白蒙版的静态几何（左右黄块的初始形态由 leftPieceAt/rightPieceAt(0) 生成） */
const SEAM = `M${SEAM_TOP_LEFT} 0 H${SEAM_TOP_RIGHT} L${SEAM_BOTTOM_RIGHT} ${VIEW_H} H${SEAM_BOTTOM_LEFT} Z`;
/* 0–80ms 横向微收蓄力（≤6px，随后直接外扩，不回弹） */
const SQUEEZE = 6;
/* 对冲滑出位移（viewBox 单位）：需超过一个 viewBox 宽（1440）才能互相穿过、把画面让给首页 */
const MIN_EXIT_SHIFT = 1600;
/* 铺满瞬间即开始的对冲位移：避免黄块静止等待白线淡出 */
const PRE_SEPARATION = 48;
/* 真实页面独立淡入时长：与白线淡出解耦。原 770ms，+1s → 1770ms，
   自 947ms 起算，到 2717ms 完全显示（开屏卸载后再收尾）。 */
const PAGE_FADE_MS = 1770;

/* 时间轴（毫秒，PLAYING 起算）：区间刻意重叠，形成一条连续运动。
   第二段（上下展开）与第三段（退出消失）各加快 30%；整块淡出再 +0.5s。 */
const T = {
  squeeze: 80, // 0–80 微收
  horizontalEnd: 380, // 80–380 横向延伸（ease-out），竖笔同步向下伸到底边
  verticalStart: 240, // 240 起与横向重叠
  fullEnd: 947, // 240–947 上下展开到四边铺满（原 1010ms，加快 30% → 707ms）
  maskStart: 947, // 947–1297 斜缝纸白蒙版淡出（原 500ms → 350ms）
  maskEnd: 1297,
  exitStart: 1297, // 1297–1717 内缘合拢 / 外缘外滑（原 600ms → 420ms）
  fadeStart: 797, // 797–2217 整张贴图统一淡出（920ms + 0.5s = 1420ms）
  exitEnd: 1717, // 位移终点
  fadeEnd: 2217 // 淡出终点：覆盖层到此刻才卸载
} as const;

/* 播放总时长 = 淡出终点（位移先结束，黄面留到淡出收尾） */
const TOTAL_MS = T.fadeEnd;

const EASE_OUT = cubicBezier(0.22, 0.61, 0.36, 1);
const EASE_IN_OUT = cubicBezier(0.65, 0, 0.35, 1);

/** 三次贝塞尔缓动求值（x → y），与 CSS cubic-bezier 一致。 */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const curve = (t: number) => {
    const inv = 1 - t;
    return 3 * inv * inv * t * y1 + 3 * inv * t * t * y2 + t * t * t;
  };
  const slopeX = (t: number) => {
    const inv = 1 - t;
    return 3 * inv * inv * x1 + 6 * inv * t * (x2 - x1) + 3 * t * t * (1 - x2);
  };
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i += 1) {
      const dx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t - x;
      const d = slopeX(t);
      if (Math.abs(dx) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    return curve(Math.min(1, Math.max(0, t)));
  };
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

interface SplashFrame {
  leftX: number;
  rightX: number;
  top: number;
  bottom: number;
  stemBottom: number;
  shift: number;
  maskOpacity: number;
  opacity: number;
  pageOpacity: number;
}

/**
 * 左右对冲位移（viewBox 单位，左块向右、右块向左各平移 shift），两段严格 C1 连续、全程单调递增：
 *   947–1297   预对冲  shift = 48 * (0.3u + 0.7u²)，u = 0 时速度已非零
 *   1297–1717  正式对冲 shift = 48 + (max-48) * (a*s + (1-a)*s³)，
 *              a 由预对冲末速度反推，保证接续处速度不归零、不跳变
 */
function separationAt(ms: number, shiftMax: number): number {
  if (ms <= T.maskStart) return 0;
  if (ms <= T.maskEnd) {
    const u = (ms - T.maskStart) / (T.maskEnd - T.maskStart);
    return PRE_SEPARATION * (0.3 * u + 0.7 * u * u);
  }
  const s = clamp01((ms - T.maskEnd) / (T.exitEnd - T.maskEnd));
  const span = Math.max(shiftMax - PRE_SEPARATION, 1e-6);
  const preEndVelocity = (PRE_SEPARATION * 1.7) / (T.maskEnd - T.maskStart);
  const a = Math.min(1, (preEndVelocity * (T.exitEnd - T.maskEnd)) / span);
  return PRE_SEPARATION + span * (a * s + (1 - a) * s * s * s);
}

/** 真实页面淡入：铺满瞬间（947ms）从 0 起，1770ms 后即 2717ms 到 1；
 *  2217ms 卸载后剩余 500ms 由 complete() 交接给页面元素的 CSS 过渡。 */
function pageFadeAt(ms: number): number {
  const u = clamp01((ms - T.maskStart) / PAGE_FADE_MS);
  return 1 - (1 - u) ** 3;
}

/** 覆盖层卸载后剩余的页面淡入时长（ms），用于交接尾段。 */
const PAGE_FADE_TAIL_MS = T.maskStart + PAGE_FADE_MS - TOTAL_MS;

/** 竖笔路径：下沿随第一段展开逐帧下移，其余几何保持不变。 */
function stemPathAt(bottom: number): string {
  return `M${STEM_RIGHT} ${BAR_BOTTOM} V${bottom.toFixed(2)} H${STEM_LEFT} V${STEM_NOTCH_Y} L${STEM_RIGHT} ${STEM_CHAMFER_Y} Z`;
}

/** 左黄块：外缘向左滑出（−shift），内缘斜切边向右合拢（+shift）。 */
function leftPieceAt(shift: number): string {
  return `M${(-shift).toFixed(2)} 0 H${(SEAM_TOP_LEFT + shift).toFixed(2)} L${(SEAM_BOTTOM_LEFT + shift).toFixed(2)} ${VIEW_H} H${(-shift).toFixed(2)} Z`;
}

/** 右黄块：外缘向右滑出（+shift），内缘斜切边向左合拢（−shift）。 */
function rightPieceAt(shift: number): string {
  return `M${(SEAM_TOP_RIGHT - shift).toFixed(2)} 0 H${(VIEW_W + shift).toFixed(2)} V${VIEW_H} H${(SEAM_BOTTOM_RIGHT - shift).toFixed(2)} Z`;
}

/** 某一时刻的全部几何量（单帧一次算出，保证各阶段连续、可重叠、不空档）。 */
export function frameAt(ms: number, shiftMax: number): SplashFrame {
  /* 横向：0–80 微收蓄力，80–380 ease-out 外扩到满宽 */
  let leftX = 0;
  let rightX = VIEW_W;
  if (ms < T.squeeze) {
    const p = EASE_OUT(clamp01(ms / T.squeeze));
    leftX = BAR_LEFT + SQUEEZE * p;
    rightX = BAR_RIGHT - SQUEEZE * p;
  } else if (ms < T.horizontalEnd) {
    const p = EASE_OUT(clamp01((ms - T.squeeze) / (T.horizontalEnd - T.squeeze)));
    leftX = (BAR_LEFT + SQUEEZE) * (1 - p);
    rightX = BAR_RIGHT - SQUEEZE + (VIEW_W - (BAR_RIGHT - SQUEEZE)) * p;
  }

  /* 竖向：240–947 单段 ease-in-out 连续扩张，从紧凑横杠单调铺满到四边，
     无过冲、无回落、无停顿（避免扩张末端的卡顿反弹）。 */
  const verticalP =
    ms <= T.verticalStart
      ? 0
      : EASE_IN_OUT(clamp01((ms - T.verticalStart) / (T.fullEnd - T.verticalStart)));
  const top = BAR_TOP * (1 - verticalP);
  const bottom = BAR_BOTTOM + (VIEW_H - BAR_BOTTOM) * verticalP;

  /* 竖笔：与第一段横向展开同窗（80–380）同步向下延伸到底边，
     随后被上下展开吞没，不再回缩。 */
  const stemBottom =
    ms <= T.squeeze
      ? STEM_BOTTOM
      : STEM_BOTTOM +
        (VIEW_H - STEM_BOTTOM) *
          EASE_OUT(clamp01((ms - T.squeeze) / (T.horizontalEnd - T.squeeze)));

  /* 斜缝纸白蒙版：铺满瞬间起渐隐，露出下方真实首页 */
  const maskOpacity =
    ms < T.maskStart ? 1 : 1 - EASE_OUT(clamp01((ms - T.maskStart) / (T.maskEnd - T.maskStart)));

  /* 退场淡出：整张贴图统一一条时间轴，797 起、1420ms，2217 归零 */
  const fadeP = clamp01((ms - T.fadeStart) / (T.fadeEnd - T.fadeStart));

  return {
    leftX,
    rightX,
    top,
    bottom,
    stemBottom,
    shift: separationAt(ms, shiftMax),
    maskOpacity,
    opacity: 1 - fadeP,
    pageOpacity: pageFadeAt(ms)
  };
}

/** 阶段标记（验收/调试用）：1 横向 / 2 上下展开 / 3 蒙版淡出 / 4 内缘合拢外缘外滑 / 5 淡出收尾。 */
function stageAt(ms: number): string {
  if (ms < T.horizontalEnd) return '1';
  if (ms < T.fullEnd) return '2';
  if (ms < T.maskEnd) return '3';
  if (ms < T.exitEnd) return '4';
  return '5';
}

export function SplashIntro() {
  const [enabled] = useState(() => {
    if (typeof document === 'undefined') return false;
    if (document.documentElement.dataset.motion === 'reduced') return false;
    return !prefersReducedMotion();
  });
  /* 服务已失败或首屏数据已失败时首帧就让出屏幕，避免错误页被 LOGO 盖住 */
  const [visible, setVisible] = useState(() => {
    if (!enabled) return false;
    const gate = getGateSnapshot();
    return gate.services !== 'error' && !gate.homeFailed;
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const leftRectRef = useRef<SVGRectElement>(null);
  const rightRectRef = useRef<SVGRectElement>(null);
  const blocksRef = useRef<SVGGElement>(null);
  const leftPathRef = useRef<SVGPathElement>(null);
  const rightPathRef = useRef<SVGPathElement>(null);
  const seamRef = useRef<SVGPathElement>(null);
  const stemRef = useRef<SVGPathElement>(null);

  /* 同帧接管静态首帧：覆盖层已在本帧渲染完成，移除兜底 LOGO 不会闪白。
     reduced motion 下 index.html 已用媒体查询隐藏，这里同样清理。 */
  useLayoutEffect(() => {
    document.getElementById('tapin-boot-logo')?.remove();
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    const root = document.documentElement;
    root.dataset.splashStage = '0';
    root.dataset.splashState = 'initializing';

    let raf = 0;
    let firstFrame = 0;
    let secondFrame = 0;
    let endTimer = 0;
    let started = false;
    let finished = false;
    let readyWaiting = false;
    let stageLocked = false;
    let detachedBg = false;
    let stage = '0';

    const setStage = (next: string) => {
      if (stageLocked || next === stage) return;
      stage = next;
      root.dataset.splashStage = next;
    };

    const clearTimers = () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      if (endTimer) window.clearTimeout(endTimer);
      raf = 0;
      firstFrame = 0;
      secondFrame = 0;
      endTimer = 0;
    };

    const clearMarkers = () => {
      delete root.dataset.splashStage;
      delete root.dataset.splashState;
      /* 结束即清理页面淡入变量，恢复页面默认 opacity */
      root.style.removeProperty('--tapin-page-fade');
    };

    /** 立即让出屏幕（启动失败 / 首屏失败 / 要求减少动效）：不播放任何动画。 */
    const release = () => {
      if (finished) return;
      finished = true;
      stageLocked = true;
      clearTimers();
      setVisible(false);
      clearMarkers();
    };

    /** 覆盖层卸载后，页面淡入尾段交接给 .t-app 的行内过渡，
     *  避免结束时从半透明（约 0.978）瞬间跳到 1。 */
    const handoffPageFade = () => {
      if (PAGE_FADE_TAIL_MS <= 0) return;
      const pageEl = document.querySelector<HTMLElement>('.t-app');
      if (!pageEl) return;
      pageEl.style.transition = `opacity ${PAGE_FADE_TAIL_MS}ms cubic-bezier(0.33, 1, 0.68, 1)`;
      /* 先把交接点的半透明值落到行内，再置 1，过渡才从这里继续 */
      pageEl.style.opacity = pageFadeAt(TOTAL_MS).toFixed(4);
      void pageEl.offsetWidth;
      pageEl.style.opacity = '1';
      const cleanup = () => {
        pageEl.style.transition = '';
        pageEl.style.opacity = '';
      };
      pageEl.addEventListener('transitionend', cleanup, { once: true });
      window.setTimeout(cleanup, PAGE_FADE_TAIL_MS + 100);
    };

    const paint = (ms: number, shiftMax: number) => {
      const frame = frameAt(ms, shiftMax);
      const left = leftRectRef.current;
      const right = rightRectRef.current;
      if (left) {
        left.setAttribute('x', frame.leftX.toFixed(2));
        left.setAttribute('width', (VIEW_W - frame.leftX).toFixed(2));
        left.setAttribute('y', frame.top.toFixed(2));
        left.setAttribute('height', (frame.bottom - frame.top).toFixed(2));
      }
      if (right) {
        right.setAttribute('width', frame.rightX.toFixed(2));
        right.setAttribute('y', frame.top.toFixed(2));
        right.setAttribute('height', (frame.bottom - frame.top).toFixed(2));
      }
      if (blocksRef.current) {
        /* 透明度统一加在父组：两块对冲压盖区域仍为同一层，不会叠出深色带 */
        blocksRef.current.setAttribute('opacity', frame.opacity.toFixed(3));
      }
      if (leftPathRef.current) {
        /* 内缘合拢 + 外缘外滑：两块在中间相撞、两侧同步向外让开 */
        leftPathRef.current.setAttribute('d', leftPieceAt(frame.shift));
      }
      if (rightPathRef.current) {
        rightPathRef.current.setAttribute('d', rightPieceAt(frame.shift));
      }
      if (stemRef.current) {
        stemRef.current.setAttribute('d', stemPathAt(frame.stemBottom));
      }
      if (seamRef.current) {
        /* 对冲时两块互相压盖、不再让开缝隙，斜缝保持原位只做淡出 */
        seamRef.current.style.opacity = frame.maskOpacity.toFixed(3);
      }
      /* 真实页面独立淡入：只在铺满后写入，与黄块退出同时到 1 */
      if (ms >= T.fullEnd) {
        root.style.setProperty('--tapin-page-fade', frame.pageOpacity.toFixed(4));
      }
      /* 铺满瞬间容器让成透明：斜缝蒙版淡出后才能露出真实首页。 */
      if (!detachedBg && ms >= T.fullEnd && containerRef.current) {
        containerRef.current.style.background = 'transparent';
        detachedBg = true;
      }
    };

    const complete = () => {
      if (finished) return;
      finished = true;
      stageLocked = true;
      clearTimers();
      setVisible(false);
      /* 先接管页面当前半透明值，再清理变量与标记 */
      handoffPageFade();
      clearMarkers();
    };

    const play = () => {
      if (started || finished) return;
      started = true;
      root.dataset.splashState = 'playing';
      const shiftMax = MIN_EXIT_SHIFT;
      const startedAt = performance.now();

      const tick = (now: number) => {
        if (finished) return;
        const ms = Math.min(Math.max(now - startedAt, 0), TOTAL_MS);
        paint(ms, shiftMax);
        setStage(stageAt(ms));
        if (ms < TOTAL_MS) raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
      endTimer = window.setTimeout(complete, TOTAL_MS);
    };

    /* 用户级/系统级减少动效：任一成立就不播放，直接交还页面。 */
    const reducedNow = (): boolean =>
      root.dataset.motion === 'reduced' || prefersReducedMotion();

    /* READY：门控满足后先复核减少动效，再等字体与双 rAF（布局稳定）进入 PLAYING。 */
    const prepare = () => {
      if (started || finished || readyWaiting) return;
      const snapshot = getGateSnapshot();
      if (snapshot.services !== 'ready' || !snapshot.homeReady) return;
      readyWaiting = true;
      if (reducedNow()) {
        release();
        return;
      }
      root.dataset.splashState = 'ready';

      /* 字体就绪后再等双 rAF（布局稳定）；没有 FontFaceSet 的环境直接进入双 rAF。 */
      const schedule = () => {
        if (finished) return;
        firstFrame = window.requestAnimationFrame(() => {
          if (finished) return;
          secondFrame = window.requestAnimationFrame(() => play());
        });
      };
      const fontSet = typeof document !== 'undefined' ? document.fonts : undefined;
      if (fontSet && fontSet.ready) {
        fontSet.ready.then(schedule, schedule);
      } else {
        schedule();
      }
    };

    /* 失败（bootstrap 或首屏数据）必须立即让出屏幕；成功则推进 READY 判定。 */
    const sync = () => {
      if (finished) return;
      const snapshot = getGateSnapshot();
      if (snapshot.services === 'error' || snapshot.homeFailed) {
        release();
        return;
      }
      prepare();
    };

    sync();
    const unsubscribe = subscribeGate(sync);

    return () => {
      finished = true;
      stageLocked = true;
      unsubscribe();
      clearTimers();
      clearMarkers();
    };
  }, [enabled]);

  if (!visible) return null;

  return (
    <div
      ref={containerRef}
      className="t-splash"
      role="presentation"
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 'var(--t-z-splash, 120)',
        background: 'var(--boot-bg, #ffffff)',
        /* 激活期拦截误点：覆盖层之下尚未淡出的首页元素不可被点击 */
        pointerEvents: 'auto',
        overflow: 'hidden'
      }}
    >
      <svg
        className="t-splash__canvas"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        <defs>
          <clipPath id="t-splash-clip-left" clipPathUnits="userSpaceOnUse">
            <rect
              ref={leftRectRef}
              x={BAR_LEFT}
              y={BAR_TOP}
              width={VIEW_W - BAR_LEFT}
              height={BAR_BOTTOM - BAR_TOP}
            />
          </clipPath>
          <clipPath id="t-splash-clip-right" clipPathUnits="userSpaceOnUse">
            <rect ref={rightRectRef} x={0} y={BAR_TOP} width={BAR_RIGHT} height={BAR_BOTTOM - BAR_TOP} />
          </clipPath>
        </defs>
        {/* 两块同组同透明度：中间相撞时互相压盖，合并后不会出现叠加变深的色带 */}
        <g ref={blocksRef}>
          <path
            ref={leftPathRef}
            d={leftPieceAt(0)}
            fill={YELLOW}
            clipPath="url(#t-splash-clip-left)"
          />
          <path
            ref={rightPathRef}
            d={rightPieceAt(0)}
            fill={YELLOW}
            clipPath="url(#t-splash-clip-right)"
          />
          <path ref={stemRef} d={stemPathAt(STEM_BOTTOM)} fill={YELLOW} />
        </g>
        {/* 斜缝纸白蒙版：始终最高图层，铺满后淡出，由真实页面透出 */}
        <path ref={seamRef} className="t-splash__seam" d={SEAM} fill="var(--boot-bg, #ffffff)" />
      </svg>
    </div>
  );
}
