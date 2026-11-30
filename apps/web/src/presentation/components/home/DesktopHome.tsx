/* 桌面首页（Sketch「首页」画板 1:1 还原）。
 * 阶段二：静态还原 —— 平行四边形 + 径向渐变背景、精确图标与字号/位置。
 * 数据提示（hint）非 Sketch 元素，已移除；桌面首页为纯静态导航中枢。
 */

import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createSpring, springStep, SPRING_ENTER, SPRING_LEAVE } from '../../motion/spring';
import { ThemeToggle } from '../../theme/ThemeToggle';
import { useOpenDeskDrawer } from '../shell/DeskDrawer';

type Pt = [number, number];

interface Grad {
  from: Pt;
  to: Pt;
  elipse: number;
  stops: [number, string][];
}

/* ---------- Sketch 几何常量 ---------- */

/* 计划 / 笔记 / 复习 三卡的平行四边形边缘改为「固定斜边位移」的 clip-path（见 desktop.css），
 * 以保证只在水平方向拉伸、斜边角度恒定、相邻边缘完全贴合。 */

/* Start! 白框 / 内层橙框（归一化） */
const START_WHITE_PTS: Pt[] = [
  [0.06779661016949153, 0.0022675736961451248],
  [1, 0],
  [0.9322033898305084, 1],
  [0, 0.9977324263038548],
];
const START_ORANGE_PTS: Pt[] = [
  [0.06780555555555555, 0.002269230769230769],
  [1, 0],
  [0.9321944444444443, 1],
  [0, 0.9977307692307693],
];

/* 径向渐变（Sketch gradientType=1，from=圆心，to=半径方向点，elipse=短轴/长轴） */
const PLAN_GRAD: Grad = { from: [0.5, 0.5], to: [-0.17181, 1.14459], elipse: 1.295964125560538, stops: [[0, '#2a82e4'], [1, '#7df6ff']] };
const NOTES_GRAD: Grad = { from: [0.5, 0.5], to: [0.10138, 1.06304], elipse: 1.295964125560538, stops: [[0, '#ffc300'], [1, '#ffeb3b']] };
const REVIEW_GRAD: Grad = { from: [0.5, 0.5], to: [1.13863, 1.11019], elipse: 1.295964125560538, stops: [[0, '#9c49eb'], [1, '#da40f5']] };
const START_GRAD: Grad = { from: [0.5, 0.5], to: [0.94905, 1.07677], elipse: 1.3846153846153846, stops: [[0, '#ff7700'], [0.9931, '#ffba3b']] };

/* ---------- SVG 生成工具 ---------- */

function polyAt(pts: Pt[], x: number, y: number, w: number, h: number): string {
  return (
    pts
      .map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${+(x + px * w).toFixed(2)} ${+(y + py * h).toFixed(2)}`)
      .join(' ') + ' Z'
  );
}

function radialTransform(w: number, h: number, g: Grad, ox = 0, oy = 0): string {
  const cx = ox + g.from[0] * w;
  const cy = oy + g.from[1] * h;
  const dx = (g.to[0] - g.from[0]) * w;
  const dy = (g.to[1] - g.from[1]) * h;
  const r = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${angle.toFixed(3)}) scale(${r.toFixed(2)} ${(r * g.elipse).toFixed(2)})`;
}

function RadialGrad({
  id, w, h, g, ox = 0, oy = 0,
}: { id: string; w: number; h: number; g: Grad; ox?: number; oy?: number }) {
  return (
    <radialGradient
      id={id}
      gradientUnits="userSpaceOnUse"
      cx={0}
      cy={0}
      r={1}
      gradientTransform={radialTransform(w, h, g, ox, oy)}
    >
      {g.stops.map(([o, c], i) => (
        <stop key={i} offset={o} stopColor={c} />
      ))}
    </radialGradient>
  );
}

/* ---------- 图标（Sketch 实测矩形拼合，精确坐标） ---------- */

function PlanIcon() {
  return (
    <svg viewBox="0 0 120 80" width="120" height="80" aria-hidden="true">
      <rect x="0" y="0" width="120" height="80" rx="2" fill="#ffffff" fillOpacity="0.9" />
      <rect x="11" y="11" width="20" height="20" rx="2" fill="#e0e0e0" fillOpacity="0.9" />
      <rect x="41" y="11" width="20" height="20" rx="2" fill="#e0e0e0" fillOpacity="0.9" />
      <rect x="71" y="11" width="20" height="20" rx="2" fill="#e0e0e0" fillOpacity="0.9" />
    </svg>
  );
}

function NotesIcon() {
  return (
    <svg viewBox="0 0 71 89" width="71" height="89" aria-hidden="true">
      <rect x="2" y="0" width="60" height="80" rx="2" fill="#e0e0e0" fillOpacity="0.9" />
      <rect x="0" y="2" width="60" height="80" rx="2" fill="#ffffff" fillOpacity="0.9" />
      <rect x="54" y="41" width="5" height="50" rx="2" fill="#e0e0e0" fillOpacity="0.9" transform="rotate(30 56.5 66)" />
      <rect x="53" y="40" width="5" height="50" rx="2" fill="#ffffff" fillOpacity="0.9" transform="rotate(30 55.5 65)" />
    </svg>
  );
}

function ReviewIcon() {
  return (
    <svg viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">
      <circle cx="36" cy="36" r="36" fill="#ffffff" fillOpacity="0.9" />
      <rect x="35" y="5" width="4" height="35" rx="2" fill="#e0e0e0" fillOpacity="0.9" />
      <rect x="28" y="33" width="4" height="25" rx="2" fill="#e0e0e0" fillOpacity="0.9" transform="rotate(45 30 45.5)" />
    </svg>
  );
}

/* ---------- 卡片背景（平行四边形 + 径向渐变） ---------- */

function CardBg({ id, w, h, grad }: { id: string; w: number; h: number; grad: Grad }) {
  return (
    <svg className="dt-block__bg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <RadialGrad id={id} w={w} h={h} g={grad} />
      </defs>
      <rect x="0" y="0" width={w} height={h} fill={`url(#${id})`} />
    </svg>
  );
}

/* ---------- Start! 两态资源 ---------- */

type StartVariant = 'normal' | 'hover';

const START_DIM: Record<StartVariant, { W: number; H: number; tx: number; ty: number }> = {
  normal: { W: 380, H: 280, tx: 149.5, ty: 202 },
  hover: { W: 420, H: 320, tx: 170, ty: 205 },
};

const START_BARS: Record<StartVariant, [number, number, number, number, string][]> = {
  normal: [
    [185, 97, 15, 90, 'var(--t-start-stack-soft, #f7f7f7)'],
    [195, 93, 50, 90, 'var(--t-start-stack, #ffffff)'],
    [140, 93, 50, 90, 'var(--t-start-stack, #ffffff)'],
  ],
  hover: [
    [203, 95, 15, 90, 'var(--t-start-stack-soft, #f7f7f7)'],
    [213, 91, 50, 90, 'var(--t-start-stack, #ffffff)'],
    [158, 91, 50, 90, 'var(--t-start-stack, #ffffff)'],
  ],
};

function StartBg({ variant, id }: { variant: StartVariant; id: string }) {
  const { W, H } = START_DIM[variant];
  return (
    <svg className="dt-start__bg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <RadialGrad id={id} w={W - 20} h={H - 20} g={START_GRAD} ox={10} oy={10} />
      </defs>
      <path d={polyAt(START_WHITE_PTS, 0, 0, W, H)} fill="var(--t-start-stack, #ffffff)" />
      <path d={polyAt(START_ORANGE_PTS, 10, 10, W - 20, H - 20)} fill={`url(#${id})`} />
    </svg>
  );
}

function StartBars({ variant }: { variant: StartVariant }) {
  const { W, H } = START_DIM[variant];
  return (
    <svg className="dt-start__bars" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {START_BARS[variant].map(([x, y, bw, bh, c], i) => (
        <rect key={i} x={x} y={y} width={bw} height={bh} rx="2" fill={c} fillOpacity="0.9" />
      ))}
    </svg>
  );
}

/* ---------- 动效占位参数（精确刚度/阻尼/幅度待「动效指导计划」给定） ---------- */

const BASE_W = 289; // 计划/笔记/复习 基础宽
const DBL = 289; // 计划/笔记 向左扩张一倍
const REV_EXP = 166; // 复习 向右扩张量
const PLAN_L = 460;
const NOTES_L = 730;
const REVIEW_L = 1345;

const WAVE_SPEED = 2.6; // 波浪角速度（低频）
const ROCK_AMP = 6; // 摇摆角度 ±6°（原 ±12° 减半）
const SHAKE_AMP = 1.5; // 水平晃动幅度 ±1.5px（原竖向 ±3px 减半并改为水平）

const START_SX = 420 / 380; // Start! 弹性拉伸横向比（normal→hover 尺寸）
const START_SY = 320 / 280; // Start! 弹性拉伸纵向比

const KEYS = ['plan', 'notes', 'review', 'start'] as const;
type Key = (typeof KEYS)[number];

/* ---------- 桌面首页 ---------- */

export function DesktopHome() {
  const navigate = useNavigate();
  const openDrawer = useOpenDeskDrawer();
  const planRef = useRef<HTMLAnchorElement>(null);
  const planFgRef = useRef<HTMLSpanElement>(null);
  const notesRef = useRef<HTMLAnchorElement>(null);
  const notesFgRef = useRef<HTMLSpanElement>(null);
  const reviewRef = useRef<HTMLAnchorElement>(null);
  const reviewFgRef = useRef<HTMLSpanElement>(null);
  const startScaleRef = useRef<HTMLSpanElement>(null);
  const startFgRef = useRef<HTMLSpanElement>(null);
  const startLockRef = useRef(false);

  const springs = useRef({
    plan: createSpring(0, SPRING_LEAVE),
    notes: createSpring(0, SPRING_LEAVE),
    review: createSpring(0, SPRING_LEAVE),
    start: createSpring(0, SPRING_LEAVE),
  });
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const S = springs.current;
    const reduced =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;
    let raf = 0;
    let lastT = performance.now();
    let phase = 0;

    const apply = () => {
      const fP = S.plan.value;
      const fN = S.notes.value;
      const fR = S.review.value;
      const fS = S.start.value;
      const wave = reduced ? 0 : Math.sin(phase * WAVE_SPEED);
      const wave2 = reduced ? 0 : Math.cos(phase * WAVE_SPEED);

      // 计划：向左扩张一倍；笔记聚焦时同步向左位移（动态网格让位）
      if (planRef.current) {
        planRef.current.style.left = `${PLAN_L - DBL * fP - DBL * fN}px`;
        planRef.current.style.width = `${BASE_W + DBL * fP}px`;
      }
      if (planFgRef.current) {
        planFgRef.current.style.transform =
          `translate(${144.5 * fP}px, 0) translateX(${SHAKE_AMP * fP * wave2}px) rotate(${ROCK_AMP * fP * wave}deg)`;
      }

      // 笔记：向左扩张一倍
      if (notesRef.current) {
        notesRef.current.style.left = `${NOTES_L - DBL * fN}px`;
        notesRef.current.style.width = `${BASE_W + DBL * fN}px`;
      }
      if (notesFgRef.current) {
        notesFgRef.current.style.transform =
          `translate(${144.5 * fN}px, 0) translateX(${SHAKE_AMP * fN * wave2}px) rotate(${ROCK_AMP * fN * wave}deg)`;
      }

      // 复习：向右扩张，左边缘固定
      if (reviewRef.current) {
        reviewRef.current.style.left = `${REVIEW_L}px`;
        reviewRef.current.style.width = `${BASE_W + REV_EXP * fR}px`;
      }
      if (reviewFgRef.current) {
        reviewFgRef.current.style.transform =
          `translate(${83 * fR}px, 0) translateX(${SHAKE_AMP * fR * wave2}px) rotate(${ROCK_AMP * fR * wave}deg)`;
      }

      // Start!：弹性拉伸（弹簧驱动非等比 scale，产生弹性过冲），不挤压同级
      if (startScaleRef.current) {
        const sx = 1 + (START_SX - 1) * fS;
        const sy = 1 + (START_SY - 1) * fS;
        startScaleRef.current.style.transform = `scale(${sx}, ${sy})`;
      }
      if (startFgRef.current) {
        startFgRef.current.style.transform =
          `translateX(${SHAKE_AMP * fS * wave2}px) rotate(${ROCK_AMP * fS * wave}deg)`;
      }
    };

    const frame = (now: number) => {
      const dt = Math.min((now - lastT) / 1000, 1 / 30);
      lastT = now;
      phase += dt;
      let animating = false;
      let focused = false;
      for (const k of KEYS) {
        const s = S[k];
        if (s.target !== 0) focused = true;
        if (Math.abs(s.value - s.target) > 1e-4 || Math.abs(s.velocity) > 1e-4) {
          springStep(s, dt);
          animating = true;
        } else {
          s.value = s.target;
          s.velocity = 0;
        }
      }
      apply();
      // 有焦点时持续运行为波浪摇摆计时；无焦点且已收敛则停帧省电
      if (!animating && !focused) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    kick.current = () => {
      if (reduced) {
        for (const k of KEYS) {
          S[k].value = S[k].target;
          S[k].velocity = 0;
        }
        apply();
        return;
      }
      if (raf) return;
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    };

    apply();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      kick.current = () => {};
    };
  }, []);

  const enter = (k: Key) => () => {
    const s = springs.current[k];
    s.target = 1;
    s.config = SPRING_ENTER;
    kick.current();
  };
  const leave = (k: Key) => () => {
    const s = springs.current[k];
    s.target = 0;
    s.config = SPRING_LEAVE;
    kick.current();
  };

  /* 计划 / 笔记 / 复习：从首页侧边抽出，不改路由，首页不重播展开动画。 */
  const openPanel =
    (kind: 'plan' | 'notes' | 'review') => (event: ReactMouseEvent<HTMLAnchorElement>) => {
      if (!openDrawer) return;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      openDrawer(kind);
    };

  /* Start! 转场：悬停态在 1s 内扩大至全屏，0.5s 切换学习页并开始淡出，1.25s 完成。
   * 帷幕使用原生 DOM 挂在 body 上，确保首页卸载后仍覆盖到学习页淡入。 */
  const startStudy = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    /* 连点保护：转场期间只允许一次启动，避免叠出多份帷幕与多次跳转。 */
    if (startLockRef.current) return;
    startLockRef.current = true;
    window.setTimeout(() => {
      startLockRef.current = false;
    }, 1500);
    const go = () =>
      navigate('/study', { state: { autoStart: true, startTransition: true } });
    const reduced =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      document.documentElement.dataset.motion === 'reduced';
    const scale = startScaleRef.current;
    if (!scale || reduced) {
      go();
      return;
    }
    const rect = scale.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      go();
      return;
    }

    const veil = document.createElement('div');
    veil.className = 'dt-start-veil';
    veil.setAttribute('aria-hidden', 'true');
    veil.innerHTML =
      '<span class="dt-start-veil__inner"></span>' +
      '<i class="dt-start-veil__bar" style="left:37.62%;top:28.44%;width:11.9%;height:28.13%"></i>' +
      '<i class="dt-start-veil__bar" style="left:48.33%;top:29.69%;width:3.57%;height:28.13%"></i>' +
      '<i class="dt-start-veil__bar" style="left:50.71%;top:28.44%;width:11.9%;height:28.13%"></i>';
    veil.style.left = `${rect.left}px`;
    veil.style.top = `${rect.top}px`;
    veil.style.width = `${rect.width}px`;
    veil.style.height = `${rect.height}px`;
    document.body.appendChild(veil);

    const clipFrom = 'polygon(6.78% 0.23%, 100% 0%, 93.22% 100%, 0% 99.77%)';
    const clipTo = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
    veil.animate(
      [
        {
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          clipPath: clipFrom
        },
        {
          left: '0px',
          top: '0px',
          width: `${window.innerWidth}px`,
          height: `${window.innerHeight}px`,
          clipPath: clipTo
        }
      ],
      { duration: 1000, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' }
    );
    veil.animate(
      [
        { opacity: 1 },
        { opacity: 1, offset: 0.5 },
        { opacity: 0, offset: 1 }
      ],
      { duration: 1250, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'both' }
    );
    veil.querySelectorAll<HTMLElement>('.dt-start-veil__bar').forEach((bar) => {
      bar.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 220,
        easing: 'ease-out',
        fill: 'both'
      });
    });

    window.setTimeout(go, 500);
    window.setTimeout(() => veil.remove(), 1300);
  };

  return (
    <div className="dt-home">
      {/* 背景斜色带：Sketch「首页 / 背景 / 背景纹理」1:1 还原，
          6 条 1920×163 色块旋转 -135°，10% 透明度。 */}
      <div className="dt-home__texture" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="dt-home__bar" aria-hidden="true" />

      <div className="dt-home__logo" aria-hidden="true">
        <h1 className="dt-home__mark">TAPIN</h1>
      </div>

      <ThemeToggle className="dt-home__theme" />

      <nav className="dt-home__row" aria-label="主导航">
        <Link
          className="dt-block dt-block--plan"
          to="/plan"
          ref={planRef}
          onClick={openPanel('plan')}
          onMouseEnter={enter('plan')}
          onMouseLeave={leave('plan')}
        >
          <CardBg id="gradPlan" w={289} h={223} grad={PLAN_GRAD} />
          <span className="dt-block__fg" ref={planFgRef}>
            <span className="dt-block__icon" style={{ left: 85, top: 72 }}>
              <PlanIcon />
            </span>
            <span className="dt-block__label" style={{ left: 109, top: 162 }}>
              计划
            </span>
          </span>
        </Link>

        <Link
          className="dt-block dt-block--notes"
          to="/notes"
          ref={notesRef}
          onClick={openPanel('notes')}
          onMouseEnter={enter('notes')}
          onMouseLeave={leave('notes')}
        >
          <CardBg id="gradNotes" w={289} h={223} grad={NOTES_GRAD} />
          <span className="dt-block__fg" ref={notesFgRef}>
            <span className="dt-block__icon" style={{ left: 109, top: 67 }}>
              <NotesIcon />
            </span>
            <span className="dt-block__label" style={{ left: 105, top: 162 }}>
              笔记
            </span>
          </span>
        </Link>

        <Link
          className="dt-block dt-block--review"
          to="/review"
          ref={reviewRef}
          onClick={openPanel('review')}
          onMouseEnter={enter('review')}
          onMouseLeave={leave('review')}
        >
          <CardBg id="gradReview" w={289} h={223} grad={REVIEW_GRAD} />
          <span className="dt-block__fg" ref={reviewFgRef}>
            <span className="dt-block__icon" style={{ left: 111, top: 72 }}>
              <ReviewIcon />
            </span>
            <span className="dt-block__label" style={{ left: 112, top: 159 }}>
              复习
            </span>
          </span>
        </Link>

        <Link
          className="dt-start"
          to="/study"
          state={{ autoStart: true, startTransition: true }}
          aria-label="开始学习"
          onClick={startStudy}
          onMouseEnter={enter('start')}
          onMouseLeave={leave('start')}
        >
          <span className="dt-start__scale" ref={startScaleRef}>
            <StartBg variant="normal" id="gradStart" />
            <StartBars variant="normal" />
          </span>
          <span className="dt-start__fg" ref={startFgRef}>
            <span className="dt-start__label">Start!</span>
          </span>
        </Link>
      </nav>
    </div>
  );
}
