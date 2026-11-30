/* 学习引擎契约：评分、评级、SRS 调度。
 * 规则唯一来源仍是 js/grade.js 与 js/srs.js，本地适配器只做转发与结构化，
 * 不允许在新工程内复制一份评分算法。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export interface GradeThreshold {
  grade: string;
  min: number;
  tone: string;
  note: string;
}

export interface ScoringItem {
  wordId: string;
  submitted: boolean;
  skipped?: boolean;
  correct?: boolean;
  hintUsed?: boolean;
  type?: string;
  weight?: number;
}

export interface ScoringSession {
  kind: string;
  items: ScoringItem[];
  wrongCount?: number;
  skipCount?: number;
  hintCount?: number;
}

export interface ScoreBreakdown {
  wordId: string;
  type: string;
  weight: number;
  factor: number;
  score: number;
}

export interface GradeResult {
  score: number;
  grade: string;
  earned: number;
  total: number;
  breakdown: ScoreBreakdown[];
}

export interface LearningService {
  readonly name: 'learning';
  thresholds(): Promise<ApiResponse<GradeThreshold[]>>;
  score(session: ScoringSession): Promise<ApiResponse<GradeResult>>;
  extraEligible(session: ScoringSession, result: GradeResult): Promise<ApiResponse<{ eligible: boolean }>>;
  dueCount(lang: string): Promise<ApiResponse<{ lang: string; due: number }>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
