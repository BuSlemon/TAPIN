/**
 * 全局答题布局（C-77 QuizScreen）。
 * 页面拆分为两段：题目内容区独立滚动 + 底部固定悬浮作答区。
 * 所有做题页面（学习、复习、语法/句子、AI 训练、EXTRA）统一使用，
 * 禁止各页面自行实现悬浮选项。高度与间距由 styles/pages-study.css 统一计算。
 */

import type { ReactNode } from 'react';
import { cx } from '../ui/primitives';

export function QuizScreen({
  head,
  dock,
  children,
  className
}: {
  /** 固定区：会话信息、进度等，不随题目滚动。 */
  head?: ReactNode;
  /** 悬浮区：四个选项或答案输入，始终固定在可视底部。 */
  dock?: ReactNode;
  /** 题目内容区：唯一滚动区域，可承载长文本、解析与反馈。 */
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('quiz-screen', className)}>
      {head ? <div className="quiz-screen__head">{head}</div> : null}
      <div className="quiz-screen__scroll">{children}</div>
      {dock ? <div className="quiz-screen__dock">{dock}</div> : null}
    </section>
  );
}
