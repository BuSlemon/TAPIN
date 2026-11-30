import type { Transition, Variants } from 'framer-motion';
import { du, ease, spring, stagger } from './tokens';

/** 通用过渡：页面内组件 */
export const componentTransition: Transition = { duration: du.component, ease: ease.out };

export const fade: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: componentTransition },
  exit: { opacity: 0, transition: { duration: du.micro, ease: ease.in } },
};

export const fadeUp: Variants = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: componentTransition },
  exit: { opacity: 0, y: -10, transition: { duration: du.micro, ease: ease.in } },
};

export const popIn: Variants = {
  initial: { opacity: 0, scale: 0.94 },
  animate: { opacity: 1, scale: 1, transition: spring.pop },
  exit: { opacity: 0, scale: 0.96, transition: { duration: du.micro } },
};

export function staggerContainer(staggerSeconds = stagger.base, delay = 0): Variants {
  return {
    initial: {},
    animate: {
      transition: { staggerChildren: staggerSeconds, delayChildren: delay },
    },
    exit: {},
  };
}

/** 页面级转场：450–700ms，只做 Opacity + 8px 位移 */
export const pageTransition: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: du.page, ease: ease.emph } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.22, ease: ease.in } },
};

/** 导航展开/收起：宽度、文字、图标保持同一 spring，可中断反向 */
export const navWidthTransition: Transition = spring.nav;

/** 学习场景专属时序（任务书给定：340 / 320 / 380） */
export const studyPreset = {
  questionStagger: 0.34,
  feedback: 0.32,
  combo: 0.38,
} as const;

/** 释义场景（任务书给定：答题后 ≥260ms、退出 190ms） */
export const definitionPreset = {
  holdAfterAnswer: 260,
  exit: 0.19,
  enter: 0.32,
} as const;

/** 辞书分段滑出：后续阶段逐渐加速，结果逐项 30ms */
export const dictionaryPreset = {
  stage: 0.42,
  stageGap: 0.06,
  acceleration: 0.86,
  resultStagger: 0.03,
} as const;

/** 品牌开屏：2–3 秒 */
export const splashPreset = {
  lines: 0.34,
  fill: 0.3,
  slice: 0.28,
  crossfade: 0.42,
  total: 2.4,
} as const;
