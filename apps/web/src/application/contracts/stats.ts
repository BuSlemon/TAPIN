/* 统计与个人概览契约（P-13 / P-15）。
 * 所有数字由 Dexie（progress / sessions / settlements / events / state）聚合，
 * 页面只展示，不重算评级、掌握度或调度。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export interface StatsToday {
  total: number;
  correct: number;
  wrong: number;
  newWords: number;
  reviewWords: number;
  accuracy: number;
}

export interface StatsDay {
  key: string;
  label: string;
  count: number;
  today: boolean;
}

export interface StatsTypeRow {
  type: string;
  label: string;
  total: number;
  correct: number;
  accuracy: number;
}

export interface StatsGradeRow {
  grade: string;
  count: number;
  tone: string;
}

export interface StatsSettlement {
  id: string;
  date: string;
  kind: string;
  score: number;
  grade: string;
  tone: string;
  maxCombo: number;
  totalCount: number;
  correctCount: number;
  fullCombo: boolean;
  createdAt: number;
}

export interface StatsDictRow {
  id: string;
  name: string;
  kind: string;
  total: number;
  learned: number;
  mastered: number;
  rate: number;
}

export interface StatsNotif {
  todayPushed: number;
  todayAnswered: number;
  allPushed: number;
  allAnswered: number;
  timeMs: number;
  contacted: number;
  converted: number;
  rate: number;
  accuracy: number;
}

export interface StatsRank {
  name: string;
  color: string;
  exp: number;
  nextAt: number | null;
  pct: number;
}

export interface StatsOverview {
  lang: string;
  dayKey: string;
  streak: number;
  exp: number;
  rank: StatsRank;
  learnedCount: number;
  masteredCount: number;
  totalWords: number;
  learningDays: number;
  today: StatsToday;
  week: StatsDay[];
  grades: StatsGradeRow[];
  types: StatsTypeRow[];
  dicts: StatsDictRow[];
  settlements: StatsSettlement[];
  maxCombo: number;
  fullCombos: number;
  extraSuccess: number;
  notif: StatsNotif;
}

export interface ProfileAchievement {
  id: string;
  name: string;
  desc: string;
  icon: string;
  unlocked: boolean;
}

export interface ProfileView {
  name: string;
  lang: string;
  exp: number;
  rank: StatsRank;
  streak: number;
  learnedCount: number;
  masteredCount: number;
  learningDays: number;
  todayAccuracy: number | null;
  todayTotal: number;
  week: StatsDay[];
  grades: StatsGradeRow[];
  achievements: ProfileAchievement[];
}

export interface StatsService {
  readonly name: 'stats';

  overview(lang: string): Promise<ApiResponse<StatsOverview>>;
  profile(lang: string): Promise<ApiResponse<ProfileView>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
