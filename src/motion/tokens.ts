/**
 * Motion Tokens — 全站唯一时间与曲线来源。
 * 数值来源：任务书「六、统一 Motion Design System」。
 * 学习/释义/辞书/开屏等历史专属参数见 presets.ts，不在此处改写。
 */

export const du = {
  press: 0.09,
  hover: 0.24,
  nav: 0.38,
  component: 0.36,
  page: 0.56,
  micro: 0.16,
} as const;

export const ease = {
  out: [0.22, 0.61, 0.36, 1] as const,
  in: [0.55, 0.06, 0.68, 0.19] as const,
  emph: [0.2, 0.9, 0.1, 1] as const,
  pop: [0.16, 1.12, 0.36, 1] as const,
};

export const spring = {
  /** 导航宽度/位置：可中断、无明显过冲 */
  nav: { type: 'spring', stiffness: 280, damping: 34, mass: 0.9 },
  /** 弹性交互：允许一次自然回弹 */
  elastic: { type: 'spring', stiffness: 340, damping: 26, mass: 0.8 },
  /** 卡片 hover：克制 */
  soft: { type: 'spring', stiffness: 260, damping: 30, mass: 1 },
  /** Combo / 数字弹入 */
  pop: { type: 'spring', stiffness: 460, damping: 22, mass: 0.7 },
} as const;

export const stagger = {
  tight: 0.03,
  base: 0.06,
  loose: 0.1,
} as const;

export type ExperienceLevel = 'full' | 'slim' | 'off';
