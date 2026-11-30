/**
 * P-09 结算面板（B1）。
 * 对应组件契约：C-19 GradeBadge / C-38 ResultPanel / C-80 AccuracyRing / C-81 GradeReveal。
 * 评级、分数、准确率、Combo 与判定分布全部读取学习引擎结算，只做展示，不重新计算。
 */

import { useEffect, useRef, type ReactNode } from 'react';
import type {
  ReviewSessionItemView,
  ReviewSessionView,
  ReviewSettlementView
} from '../../../application/contracts/review';
import { cx } from '../ui/primitives';
import { REVIEW_MODE_LABEL } from './SessionParts';
import { useCountUp, useResultTimeline } from '../../motion/result';
import { useSfx } from '../../hooks/useSfx';

/* ---------------- C-19 GradeBadge ---------------- */

export function GradeBadge({
  grade,
  tone,
  className,
  visible = true,
}: {
  grade: string;
  tone: string;
  className?: string;
  visible?: boolean;
}) {
  return (
    <span
      className={cx('settlement__grade', 'result__grade', className)}
      data-tone={tone}
      data-visible={visible ? 'true' : 'false'}
    >
      {grade}
    </span>
  );
}

/* ---------------- C-81 GradeReveal ---------------- */

export function GradeReveal({ grade, tone, stage }: { grade: string; tone: string; stage: number }) {
  return (
    <div className="result__grade-wrap">
      <GradeBadge grade={grade} tone={tone} visible={stage >= 1} />
    </div>
  );
}

/* ---------------- C-80 AccuracyRing ---------------- */

export function AccuracyRing({ value, revealed }: { value: number; revealed: boolean }) {
  const safe = Math.min(100, Math.max(0, value));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = revealed ? circumference * (1 - safe / 100) : circumference;

  return (
    <div className="t-ring" data-revealed={revealed ? 'true' : 'false'}>
      <svg viewBox="0 0 120 120" role="img" aria-label={`准确率 ${Math.round(safe)}%`}>
        <circle className="t-ring__track" cx="60" cy="60" r={radius} />
        <circle
          className="t-ring__value"
          cx="60"
          cy="60"
          r={radius}
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>
      <div className="t-ring__label">
        <strong>{Math.round(safe)}</strong>
        <span>%</span>
        <small>准确率</small>
      </div>
    </div>
  );
}

interface ResultPanelProps {
  session: ReviewSessionView;
  settlement: ReviewSettlementView;
  onAgain: () => void;
  onWrongReview: () => void;
  onExit: () => void;
  onExtra?: () => void;
}

function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function formatDuration(from: number, to: number): string {
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="result__stat">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

function WrongItem({ item }: { item: ReviewSessionItemView }) {
  return (
    <li className="result__wrong-item">
      <div className="result__wrong-top">
        <strong>{item.spelling}</strong>
        {item.kana ? <span>{item.kana}</span> : null}
        {item.level ? <span className="badge">{item.level}</span> : null}
      </div>
      <p>{item.primaryZh || '暂无中文释义'}</p>
      {item.answerText ? <span className="result__wrong-answer">你的答案：{item.answerText}</span> : null}
    </li>
  );
}

export function ResultPanel({
  session,
  settlement,
  onAgain,
  onWrongReview,
  onExit,
  onExtra,
}: ResultPanelProps) {
  const { stage, ready, skip } = useResultTimeline();
  const score = useCountUp(settlement.score, stage >= 2);
  const sfx = useSfx();
  const entryPlayed = useRef(false);
  const achievementPlayed = useRef(false);

  /* 入场音与评级揭晓音跟随结算动画阶段，不参与评分。 */
  useEffect(() => {
    if (entryPlayed.current) return;
    entryPlayed.current = true;
    sfx?.play(settlement.fullCombo ? 'fullCombo' : 'settle');
  }, [sfx, settlement.fullCombo]);

  useEffect(() => {
    if (achievementPlayed.current || stage < 2 || settlement.score < 100) return;
    achievementPlayed.current = true;
    sfx?.play('achievement');
  }, [sfx, stage, settlement.score]);

  useEffect(() => {
    if (ready) return;
    const onKey = () => skip();
    const onPointer = () => skip();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [ready, skip]);

  const wrongItems = session.items.filter((item) => item.submitted && item.correct !== true);
  const finishedAt = session.finishedAt ?? settlement.createdAt;
  const extraOpen = settlement.extraStatus === 'available' || settlement.extraStatus === 'ready';
  const judged = session.items.filter((item) => item.submitted || item.skipped);
  const perfectCount = judged.filter((item) => item.correct === true && !item.hintUsed).length;
  const greatCount = judged.filter((item) => item.correct === true && item.hintUsed).length;
  const missCount = judged.filter((item) => item.correct === false).length;
  const goodCount = judged.filter((item) => item.skipped).length;

  return (
    <div className="result" data-stage={stage} data-ready={ready ? 'true' : 'false'}>
      <div className="result__top">
        <span className="badge badge--brand">{session.kind === 'review' ? 'REVIEW' : 'STUDY'}</span>
        <span className="badge">{REVIEW_MODE_LABEL[session.mode]}</span>
        {!ready ? (
          <button type="button" className="btn btn--ghost result__skip" onClick={skip}>
            跳过动画
          </button>
        ) : null}
      </div>

      <section className="result__hero">
        <h1 className="result__label">本次结算</h1>
        <GradeReveal grade={settlement.grade} tone={settlement.tone} stage={stage} />
        <p className="result__note">{settlement.note || '评级由学习引擎统一计算'}</p>
      </section>

      {settlement.fullCombo ? (
        <p className="result__fc" data-visible={stage >= 2 ? 'true' : 'false'}>
          FULL COMBO
        </p>
      ) : null}

      <section className="result__trio" data-visible={stage >= 3 ? 'true' : 'false'}>
        <div className="result__trio-cell result__trio-cell--acc">
          <span>正确率</span>
          <strong>
            {Math.round(settlement.accuracy)}
            <i>%</i>
          </strong>
        </div>
        <div className="result__trio-cell result__trio-cell--combo">
          <span>最大 Combo</span>
          <strong>{settlement.maxCombo}</strong>
        </div>
        <div className="result__trio-cell result__trio-cell--score">
          <span>总分</span>
          <strong>
            {formatScore(score)}
            <i>%</i>
          </strong>
        </div>
      </section>

      <section
        className="result__judge"
        data-visible={stage >= 4 ? 'true' : 'false'}
        aria-label="判定统计"
      >
        <div className="result__judge-row" data-tone="perfect">
          <span>PERFECT</span>
          <strong>{perfectCount}</strong>
        </div>
        <div className="result__judge-row" data-tone="great">
          <span>GREAT</span>
          <strong>{greatCount}</strong>
        </div>
        <div className="result__judge-row" data-tone="good">
          <span>GOOD</span>
          <strong>{goodCount}</strong>
        </div>
        <div className="result__judge-row" data-tone="miss">
          <span>MISS</span>
          <strong>{missCount}</strong>
        </div>
      </section>

      {settlement.extraStatus === 'success' ? (
        <section
          className="result__extra result__extra--done"
          data-visible={stage >= 3 ? 'true' : 'false'}
          aria-label="EXTRA STAGE"
        >
          <span className="badge badge--brand">EXTRA STAGE</span>
          <p>
            <strong>追加题通过</strong> · 已突破至 {formatScore(settlement.score)}% {settlement.grade}
          </p>
        </section>
      ) : extraOpen ? (
        <section
          className="panel result__extra"
          data-visible={stage >= 3 ? 'true' : 'false'}
          aria-label="EXTRA STAGE"
        >
          <div className="result__extra-main">
            <span className="badge badge--brand">EXTRA STAGE</span>
            <h2>今日目标达成 · 追加挑战</h2>
            <p>
              1 道更高等级追加题，答对可到 101% / SSS+；不计入今日基础词数，答错或放弃保留本次成绩。
            </p>
          </div>
          <button type="button" className="btn btn--primary" onClick={onExtra} disabled={!ready}>
            {settlement.extraStatus === 'ready' ? '继续挑战' : '挑战 EXTRA'}
          </button>
        </section>
      ) : settlement.extraStatus === 'failed' || settlement.extraStatus === 'skipped' ? (
        <p className="result__extra-note" data-visible={stage >= 3 ? 'true' : 'false'}>
          EXTRA STAGE {settlement.extraStatus === 'skipped' ? '已放弃' : '未通过'} · 保留本次{' '}
          {formatScore(settlement.score)}% {settlement.grade}
        </p>
      ) : null}

      <section
        className="panel result__stats"
        data-visible={stage >= 4 ? 'true' : 'false'}
        aria-hidden={stage >= 4 ? undefined : 'true'}
      >
        <Stat label="最大连击">{settlement.maxCombo}</Stat>
        <Stat label="提示">{settlement.hintCount}</Stat>
        <Stat label="用时">{formatDuration(session.startAt, finishedAt)}</Stat>
        <Stat label="获得经验">+{settlement.expGained}</Stat>
      </section>

      <section
        className="panel result__wrong"
        data-visible={stage >= 5 ? 'true' : 'false'}
        aria-hidden={stage >= 5 ? undefined : 'true'}
      >
        <h2 className="panel__title">错词</h2>
        {wrongItems.length === 0 ? (
          <p className="panel__note">本组没有错词或跳过题。</p>
        ) : (
          <ul>
            {wrongItems.map((item) => (
              <WrongItem key={item.wordId} item={item} />
            ))}
          </ul>
        )}
      </section>

      <div className="result__actions" data-visible={ready ? 'true' : 'false'}>
        <button type="button" className="btn btn--primary" onClick={onAgain} disabled={!ready}>
          再学一组
        </button>
        {wrongItems.length > 0 ? (
          <button type="button" className="btn" onClick={onWrongReview} disabled={!ready}>
            错词复习
          </button>
        ) : null}
        <button type="button" className="btn btn--ghost" onClick={onExit} disabled={!ready}>
          {session.kind === 'review' ? '返回复习列表' : '返回首页'}
        </button>
      </div>
    </div>
  );
}
