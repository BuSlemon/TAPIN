/* 通知栏快速学习契约（P-12 / O4）。
 * 调度、组题、判分、低权重记录与统计全部由服务完成；
 * 页面只展示状态并转发用户操作，不重算掌握度、SRS 或评分。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';
import type { AppSettings } from './storage';
import type { NotificationCapability, NotificationPermissionState } from './platform';
import type { NotificationPauseReason } from '@tapin/core/notification';
import type { ReviewSentenceAnalysis } from './review';

export type NotificationSettings = AppSettings['notif'];

export interface NotificationOptionView {
  id: string;
  text: string;
}

export interface NotificationQuestionView {
  id: string;
  type: string;
  typeLabel: string;
  promptKind: string;
  prompt: string;
  /** 语境题在通知卡内高亮的目标词形；其余题型为空。 */
  highlight?: string;
  promptSub: string;
  question: string;
  options: NotificationOptionView[];
  hint: string | null;
}

export interface NotificationWordView {
  wordId: string;
  spelling: string;
  kana: string;
  romaji: string;
  lang: string;
  definition: string;
  exampleText: string;
  exampleTrans: string;
}

export type NotificationTaskStatus = 'pending' | 'answered' | 'expired' | 'snoozed' | 'paused';

export interface NotificationTaskView {
  id: string;
  wordId: string;
  lang: string;
  status: NotificationTaskStatus;
  createdAt: number;
  answeredAt: number;
  question: NotificationQuestionView;
  word: NotificationWordView;
  /** 仅 answered 状态有值，避免待答时泄露答案。 */
  answerText: string;
  correctOptionId: string;
  answerOptionId: string;
  correct: boolean | null;
  /** answered 时提供与学习会话一致的整句解析，待答时为 null。 */
  analysis?: ReviewSentenceAnalysis | null;
}

export interface NotificationTodayStats {
  pushed: number;
  answered: number;
  correct: number;
  accuracy: number;
  timeMs: number;
  words: number;
}

export interface NotificationStatusView {
  capability: NotificationCapability;
  settings: NotificationSettings;
  pause: NotificationPauseReason;
  resumeAt: number;
  nextAt: number;
  inWindow: boolean;
  pending: boolean;
  unread: number;
  current: NotificationTaskView | null;
  today: NotificationTodayStats;
}

export interface NotificationHistoryItem {
  id: string;
  wordId: string;
  spelling: string;
  at: number;
  answered: boolean;
  correct: boolean | null;
}

export type NotificationPushReason =
  | 'startup'
  | 'schedule'
  | 'manual'
  | 'blocked'
  | 'existing'
  | 'no-candidate'
  | 'initialize'
  | 'paused'
  | 'wait'
  /** 原生壳内由系统通知队列负责定时，Web 停止自动调度。 */
  | 'native-managed';

export interface NotificationPushResult {
  pushed: boolean;
  reason: NotificationPushReason;
  current: NotificationTaskView | null;
  status: NotificationStatusView;
}

export interface NotificationAnswerResult {
  correct: boolean;
  correctOptionId: string;
  answerText: string;
  expGained: number;
  task: NotificationTaskView;
  status: NotificationStatusView;
}

export interface NotificationIgnoreResult {
  expired: boolean;
  ignored: number;
  message: string | null;
  status: NotificationStatusView;
}

/** 原生壳通知队列任务：由 Web 生成，原生按 scheduledAt 展示。 */
export interface NotificationQueueTask {
  id: string;
  wordId: string;
  lang: string;
  type: string;
  typeLabel: string;
  prompt: string;
  promptSub: string;
  question: string;
  options: NotificationOptionView[];
  answerId: string;
  answerText: string;
  hint: string;
  spelling: string;
  kana: string;
  romaji: string;
  definition: string;
  createdAt: number;
  scheduledAt: number;
}

/** 原生通知作答回复：Web 前台恢复时合并进本地统计与事件。 */
export interface NotificationNativeReply {
  taskId: string;
  wordId: string;
  lang: string;
  questionType: string;
  optionId: string;
  correctAnswerId: string;
  correct: boolean;
  shownAt: number;
  answeredAt: number;
}

export interface NotificationNativePolicy {
  enabled: boolean;
  intervalMin: number;
  startHour: number;
  endHour: number;
  lang: 'ja' | 'en';
}

export interface NotificationMergeResult {
  /** false 表示该回复此前已合并过（幂等）。 */
  applied: boolean;
}

export interface NotificationService {
  readonly name: 'notification';

  status(): Promise<ApiResponse<NotificationStatusView>>;
  /** 应用存活时的前台调度；页面关闭后不会继续。 */
  tick(): Promise<ApiResponse<NotificationPushResult>>;
  push(reason?: 'manual' | 'schedule'): Promise<ApiResponse<NotificationPushResult>>;
  answer(optionId: string): Promise<ApiResponse<NotificationAnswerResult>>;
  /** 丢弃/过期当前题并立即生成下一题。 */
  next(): Promise<ApiResponse<NotificationPushResult>>;
  /** 浮卡超时或用户忽略；累计达到阈值会降频或今日暂停。 */
  ignore(): Promise<ApiResponse<NotificationIgnoreResult>>;
  snooze(minutes?: number): Promise<ApiResponse<NotificationStatusView>>;
  pauseToday(): Promise<ApiResponse<NotificationStatusView>>;
  resume(): Promise<ApiResponse<NotificationStatusView>>;
  patchSettings(patch: Partial<NotificationSettings>): Promise<ApiResponse<NotificationStatusView>>;
  requestPermission(): Promise<ApiResponse<NotificationStatusView>>;
  history(limit?: number): Promise<ApiResponse<NotificationHistoryItem[]>>;
  health(): Promise<ApiResponse<ServiceHealth>>;

  /* 原生壳可选能力：Web 浏览器中不调用；实现缺失时桥接层安全跳过。 */
  /** startAt：已有队列尾部计划时间，用于续排避免新任务插到未展示任务之前。 */
  buildNativeQueue?(
    count?: number,
    exclude?: string[],
    startAt?: number
  ): Promise<ApiResponse<NotificationQueueTask[]>>;
  nativePolicy?(): Promise<ApiResponse<NotificationNativePolicy>>;
  applyNativeReply?(reply: NotificationNativeReply): Promise<ApiResponse<NotificationMergeResult>>;
}

export type { NotificationPauseReason, NotificationPermissionState };
