/* 学习计划契约（P-14）。
 * 计划写入 Dexie state.plans；已完成的学习记录、结算与进度不受影响。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export interface PlanSettings {
  dictId: string;
  order: 'sequential' | 'random';
  dailyNew: number;
  dailyReview: number;
  startDate: string;
  endDate: string;
  weekdays: number[];
  paused: boolean;
}

export interface PlanSaveInput {
  dictId: string;
  order: 'sequential' | 'random';
  dailyNew: number;
  dailyReview: number;
  startDate: string;
  endDate: string;
  weekdays: number[];
}

export interface PlanDictOption {
  id: string;
  name: string;
  total: number;
}

export interface PlanWeekDay {
  key: string;
  dow: number;
  total: number;
  correct: number;
}

export interface PlanWeek {
  days: PlanWeekDay[];
  target: number;
  hit: number;
}

export interface PlanToday {
  done: number;
  target: number;
  pct: number;
  paused: boolean;
}

export interface PlanRecordRow {
  id: string;
  date: string;
  totalCount: number;
  correctCount: number;
  accuracy: number;
  grade: string;
  tone: string;
}

export interface PlanRecommendForecast {
  total: number;
  newCount: number;
  reviewCount: number;
  wrongCount: number;
  eta: number;
  basis: string[];
}

export interface PlanRecommendProposal {
  id: string;
  title: string;
  reason: string;
  why: string;
  count: number;
  eta: number;
  difficulty: string;
  comp: { new: number; review: number; wrong: number };
}

/** 六维推荐结果：只做建议，数量由用户确认后才写入计划。 */
export interface PlanRecommendation {
  mood: string;
  forecast: PlanRecommendForecast;
  primary: PlanRecommendProposal | null;
  alternates: PlanRecommendProposal[];
}

export interface PlanView {
  lang: string;
  plan: PlanSettings;
  dicts: PlanDictOption[];
  today: PlanToday;
  week: PlanWeek;
  recent: PlanRecordRow[];
  recommendation: PlanRecommendation;
}

export interface PlanService {
  readonly name: 'plan';

  view(lang: string): Promise<ApiResponse<PlanView>>;
  save(lang: string, input: PlanSaveInput): Promise<ApiResponse<PlanView>>;
  /** 只切换当前计划词书，保留每日目标、周期与暂停状态。 */
  setDict(lang: string, dictId: string): Promise<ApiResponse<PlanView>>;
  setPaused(lang: string, paused: boolean): Promise<ApiResponse<PlanView>>;
  reset(lang: string): Promise<ApiResponse<PlanView>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
