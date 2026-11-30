import type { CSSProperties } from 'react';

/**
 * 辞书工作区动效编排常量。
 * 时长、错峰与缓动只在此处定义，CSS 通过自定义属性读取，避免散落到各处。
 */
export const WORKSPACE_MOTION = {
  /** 底板滑出（整块面板从导航栏后方推出） */
  board: 460,
  /** 顶部功能框 / 语言条 / 内容层各自滑入 */
  layer: 340,
  /** 相邻内容层错峰 */
  stagger: 50,
  /** 关闭：整块面板向导航栏方向推出 */
  exit: 380,
  /** 页面左右翻动（与顶部功能切换、导航栏选中标签同频） */
  page: 480,
  /** 语言选中标签滑动 */
  langSlide: 480,
  /** 辞书卡逐本下落的基础时长 */
  dictCard: 460,
  /** 辞书卡相邻两本的延迟 */
  dictStagger: 30,
  /** 译文自分隔线下方落位 */
  translation: 420,
  easeEnter: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
  easeExit: 'cubic-bezier(0.55, 0.06, 0.68, 0.19)',
  /** 加速后柔和收尾（导航栏 / 功能切换 / 语言标签通用） */
  easeSlide: 'cubic-bezier(0.65, 0, 0.35, 1)'
} as const;

export const WORKSPACE_MOTION_VARS = {
  '--ws-board-ms': `${WORKSPACE_MOTION.board}ms`,
  '--ws-layer-ms': `${WORKSPACE_MOTION.layer}ms`,
  '--ws-exit-ms': `${WORKSPACE_MOTION.exit}ms`,
  '--ws-page-ms': `${WORKSPACE_MOTION.page}ms`,
  '--ws-lang-ms': `${WORKSPACE_MOTION.langSlide}ms`,
  '--ws-dcard-ms': `${WORKSPACE_MOTION.dictCard}ms`,
  '--ws-dcard-step': `${WORKSPACE_MOTION.dictStagger}ms`,
  '--ws-translation-ms': `${WORKSPACE_MOTION.translation}ms`,
  '--ws-ease-enter': WORKSPACE_MOTION.easeEnter,
  '--ws-ease-exit': WORKSPACE_MOTION.easeExit,
  '--ws-ease-slide': WORKSPACE_MOTION.easeSlide
} as unknown as CSSProperties;
