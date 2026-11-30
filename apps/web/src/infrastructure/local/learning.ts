/* 学习服务本地适配器：评分与调度规则仍由 js/grade.js、js/srs.js 唯一提供。 */

import { ok, type ApiResponse } from '../../shared/api';
import type {
  GradeResult,
  GradeThreshold,
  LearningService,
  ScoreBreakdown,
  ScoringSession
} from '../../application/contracts/learning';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  getLegacyWF,
  type LegacyGradeResult,
  type LegacyProgress,
  type LegacyScoringSession
} from '../legacy/types';
import { guard, num, text } from './guard';

const MODULE = 'learning';

function toLegacySession(session: ScoringSession): LegacyScoringSession {
  return {
    kind: session.kind,
    wrongCount: session.wrongCount,
    skipCount: session.skipCount,
    hintCount: session.hintCount,
    items: session.items.map((item) => ({
      wordId: item.wordId,
      submitted: item.submitted,
      skipped: item.skipped,
      correct: item.correct,
      hintUsed: item.hintUsed,
      question: { type: item.type || 'unknown', difficulty: item.weight }
    }))
  };
}

function toBreakdown(rows: Array<Record<string, unknown>>): ScoreBreakdown[] {
  return rows.map((row) => ({
    wordId: text(row.wordId),
    type: text(row.type) || 'unknown',
    weight: num(row.weight),
    factor: num(row.factor),
    score: num(row.score)
  }));
}

function toLegacyResult(result: GradeResult): LegacyGradeResult {
  return {
    score: result.score,
    grade: result.grade,
    earned: result.earned,
    total: result.total,
    breakdown: []
  };
}

export function createLocalLearningService(): LearningService {
  return {
    name: 'learning',

    thresholds(): Promise<ApiResponse<GradeThreshold[]>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const list = (wf.Grade.THRESHOLDS || []).map((item) => ({
          grade: item.grade,
          min: item.min,
          tone: item.tone,
          note: item.note
        }));
        return ok(MODULE, list);
      });
    },

    score(session: ScoringSession): Promise<ApiResponse<GradeResult>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const result = wf.Grade.compute(toLegacySession(session));
        return ok<GradeResult>(MODULE, {
          score: result.score,
          grade: result.grade,
          earned: result.earned,
          total: result.total,
          breakdown: toBreakdown(result.breakdown)
        });
      });
    },

    extraEligible(
      session: ScoringSession,
      result: GradeResult
    ): Promise<ApiResponse<{ eligible: boolean }>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const eligible = wf.Grade.extraEligible(toLegacySession(session), toLegacyResult(result));
        return ok(MODULE, { eligible });
      });
    },

    dueCount(lang: string): Promise<ApiResponse<{ lang: string; due: number }>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const progress = Object.values(wf.Store.db().progress || {}) as LegacyProgress[];
        return ok(MODULE, { lang, due: wf.SRS.dueCount(lang, progress) });
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const checkedAt = new Date().toISOString();
        const hasGrade = typeof wf.Grade.compute === 'function';
        const hasSrs = typeof wf.SRS.dueCount === 'function';
        const thresholds = Array.isArray(wf.Grade.THRESHOLDS) ? wf.Grade.THRESHOLDS.length : 0;
        return ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state: hasGrade && hasSrs && thresholds > 0 ? 'ok' : 'unavailable',
          mode: 'local',
          detail: `评级档位 ${thresholds}，提示系数 ${num(wf.Grade.HINT_FACTOR, 0.6)}`,
          checkedAt,
          metrics: {
            thresholds,
            hintFactor: num(wf.Grade.HINT_FACTOR, 0.6),
            srsReady: hasSrs
          }
        });
      });
    }
  };
}
