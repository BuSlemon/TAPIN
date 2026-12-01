/* 冻结领域契约校验（Android 与 Web 共用 packages/contracts/domain-contract.v1.json）。
 * 只验证向量与域层实现一致；契约只增不改，破坏性变更必须升 v2。
 */

import { describe, expect, it } from 'vitest';
import contract from '@tapin/contracts/domain-contract.v1.json';
import {
  HINT_FACTOR,
  THRESHOLDS,
  compute,
  extraEligible,
  gradeFor,
  pickExtraWord,
  type GradeResult,
  type ScoringItem,
  type ScoringSession
} from './scoring';
import { DAY_MS, reviewWeight, schedule, type SrsProgress } from './srs';
import { finalScoreForExtra, settlementBonus } from './settle';
import {
  applyAnswer,
  createProgress,
  expForAnswer,
  type AnswerFacts,
  type ProgressState
} from './review/progress-policy';
import {
  buildRecommendModel,
  forecast,
  pickFromModel,
  splitFor,
  type RecommendCfg,
  type RecommendContext,
  type RecommendProgress,
  type RecommendSource,
  type RecommendWord
} from './schedule/recommend';

const NOW = 0;
const NOW_SCHEDULE = (progress: ProgressState) => schedule(progress as unknown as SrsProgress, NOW);

function facts(overrides: Partial<AnswerFacts>): AnswerFacts {
  return {
    kind: 'new',
    type: 'meaning',
    correct: true,
    skipped: false,
    hintUsed: false,
    timeMs: 1000,
    now: NOW,
    ...overrides
  };
}

describe('domain contract v1', () => {
  it('版本与 13 档阈值 / 提示系数与旧实现一致', () => {
    expect(contract.version).toBe(1);
    expect(THRESHOLDS.map((band) => ({ grade: band.grade, min: band.min, tone: band.tone }))).toEqual(
      contract.scoring.thresholds
    );
    expect(THRESHOLDS).toHaveLength(13);
    expect(HINT_FACTOR).toBe(contract.scoring.hintFactor);
  });

  it('gradeFor 边界向量', () => {
    for (const vector of contract.scoring.gradeFor) {
      expect(gradeFor(vector.score), `${vector.score}`).toBe(vector.grade);
    }
  });

  it('compute 加权与取整向量', () => {
    for (const vector of contract.scoring.compute) {
      const result = compute({ items: vector.items as unknown as ScoringItem[] });
      expect(result.score, vector.name).toBe(vector.expected.score);
      expect(result.grade, vector.name).toBe(vector.expected.grade);
      expect(result.earned, vector.name).toBe(vector.expected.earned);
      expect(result.total, vector.name).toBe(vector.expected.total);
    }
  });

  it('extraEligible 资格向量', () => {
    for (const vector of contract.scoring.extraEligible) {
      const session: ScoringSession = {
        kind: vector.kind,
        items: [{ submitted: vector.flags.allSubmitted }],
        wrongCount: vector.flags.wrongCount,
        skipCount: vector.flags.skipCount,
        hintCount: vector.flags.hintCount
      };
      const result: GradeResult = {
        score: vector.score,
        grade: gradeFor(vector.score),
        earned: 0,
        total: 0,
        breakdown: []
      };
      expect(
        extraEligible(session, result, { extraStageEnabled: vector.extraStageEnabled }),
        vector.name
      ).toBe(vector.expected);
    }
  });

  it('pickExtraWord 选词向量', () => {
    for (const vector of contract.scoring.pickExtraWord) {
      const result = pickExtraWord({
        words: vector.words,
        usedWordIds: vector.usedWordIds,
        levelOrder: vector.levelOrder,
        baseLevel: vector.baseLevel
      });
      expect(result, vector.name).toEqual(vector.expected);
    }
  });

  it('reviewWeight 调度权重向量', () => {
    for (const vector of contract.srs.reviewWeight) {
      const progress = { ...vector.progress } as unknown as SrsProgress;
      expect(reviewWeight(progress, vector.now), vector.name).toBeCloseTo(vector.expected, 6);
    }
  });

  it('schedule 阶梯向量', () => {
    for (const vector of contract.srs.schedule) {
      const progress: SrsProgress = {
        mastery: vector.mastery,
        formalWrong: vector.formalWrong,
        streak: vector.streak
      };
      const dueAt = schedule(progress, NOW);
      expect(progress.intervalDays, vector.name).toBe(vector.days);
      expect(dueAt, vector.name).toBe(NOW + vector.days * DAY_MS);
    }
  });

  it('掌握度与经验向量', () => {
    const mastery = contract.mastery;

    const fresh = createProgress('w1', 'ja');
    expect(applyAnswer(fresh, facts({ kind: 'new' }), null, NOW_SCHEDULE).after).toBe(
      mastery.correctNew
    );

    const review = createProgress('w2', 'ja');
    review.state = 'learning';
    review.mastery = 50;
    expect(applyAnswer(review, facts({ kind: 'review' }), null, NOW_SCHEDULE).after).toBe(
      50 + mastery.correctReview
    );

    const hinted = createProgress('w3', 'ja');
    hinted.state = 'learning';
    hinted.mastery = 0;
    expect(applyAnswer(hinted, facts({ hintUsed: true }), null, NOW_SCHEDULE).after).toBe(
      mastery.correctWithHint
    );

    const wrong = createProgress('w4', 'ja');
    wrong.state = 'learning';
    wrong.mastery = 50;
    expect(applyAnswer(wrong, facts({ correct: false }), null, NOW_SCHEDULE).after).toBe(
      50 - mastery.wrongPenalty
    );

    const skipped = createProgress('w5', 'ja');
    skipped.state = 'learning';
    skipped.mastery = 50;
    expect(applyAnswer(skipped, facts({ skipped: true, correct: false }), null, NOW_SCHEDULE).after).toBe(
      50 - mastery.skipDelta
    );

    const mastered = createProgress('w6', 'ja');
    mastered.state = 'learning';
    mastered.mastery = mastery.masteredAt - mastery.correctReview;
    mastered.streak = 1;
    const delta = applyAnswer(mastered, facts({ kind: 'review' }), null, NOW_SCHEDULE);
    expect(delta.after).toBe(mastery.masteredAt);
    expect(delta.state).toBe('mastered');

    expect(expForAnswer(facts({ kind: 'new' }))).toBe(mastery.exp.newCorrect);
    expect(expForAnswer(facts({ kind: 'review' }))).toBe(mastery.exp.reviewCorrect);
    expect(expForAnswer(facts({ kind: 'new', hintUsed: true }))).toBe(mastery.exp.hintCorrect);
    expect(expForAnswer(facts({ correct: false }))).toBe(mastery.exp.wrong);
    expect(expForAnswer(facts({ skipped: true, correct: false }))).toBe(mastery.exp.skipped);
  });

  it('结算经验与 EXTRA 加分向量', () => {
    for (const vector of contract.settle.bonus) {
      expect(settlementBonus(vector.formalScore, vector.fullCombo)).toBe(vector.expected);
    }
    for (const vector of contract.settle.extraFinal) {
      const result = finalScoreForExtra(vector.formalScore, vector.correct);
      expect(result.score).toBe(vector.score);
      expect(result.grade).toBe(vector.grade);
      expect(result.bonus).toBe(vector.correct ? 1 : 0);
    }
  });

  it('推荐引擎 splitFor 预算向量', () => {
    for (const vector of contract.schedule.recommend.split) {
      const ctx = { memory: vector.memory } as unknown as RecommendContext;
      expect(splitFor(ctx, vector.mood, vector.total), vector.name).toEqual(vector.expected);
    }
  });

  it('推荐引擎 forecast 预测向量', () => {
    const source = { lang: 'ja' } as unknown as RecommendSource;
    for (const vector of contract.schedule.recommend.forecast) {
      const result = forecast(source, vector.mood, vector.ctx as unknown as RecommendContext);
      expect(
        {
          total: result.total,
          newCount: result.newCount,
          reviewCount: result.reviewCount,
          wrongCount: result.wrongCount,
          eta: result.eta,
          base: result.base,
          mood: result.mood,
          basis: result.basis
        },
        vector.name
      ).toEqual(vector.expected);
    }
  });

  it('推荐引擎 pickFromModel 选词向量', () => {
    for (const vector of contract.schedule.recommend.pick) {
      const words = vector.words as unknown as RecommendWord[];
      const byId = new Map(words.map((word) => [word.id, word]));
      const progress = vector.progress as unknown as RecommendProgress[];
      const byWord = new Map(progress.map((item) => [item.wordId, item]));
      const source: RecommendSource = {
        lang: vector.lang,
        now: vector.now,
        plan: { dictId: vector.planDictId },
        progress,
        events: [],
        sessions: [],
        interest: {},
        freeStats: {},
        recLog: [],
        dicts: [],
        wordOf: (id) => byId.get(id) ?? null,
        wordsOfDict: (dictId) => (dictId === vector.dictId ? words : []),
        progOf: (wordId) => byWord.get(wordId) ?? null
      };
      const model = buildRecommendModel(source);
      const result = pickFromModel(model, {
        ...(vector.cfg as unknown as RecommendCfg),
        dictId: vector.dictId
      });
      expect(result.items, vector.name).toEqual(vector.expected.items);
      expect(result.comp, vector.name).toEqual(vector.expected.comp);
    }
  });
});
