/* 服务集合：页面只依赖本接口，不直接 import 任何 infrastructure 实现。 */

import type { DictionaryService } from './dictionary';
import type { StorageService } from './storage';
import type { LearningService } from './learning';
import type { ReviewService } from './review';
import type { PlatformService } from './platform';
import type { NotificationService } from './notification';
import type { AudioService } from './audio';
import type { SpeechService } from './speech';
import type { AiService } from './ai';
import type { AiChatService, KnowledgeSearchService } from './ai-chat';
import type { NotesService } from './notes';
import type { LibraryService } from './library';
import type { ExamService } from './exam';
import type { StatsService } from './stats';
import type { PlanService } from './plan';
import type { ReminderService } from './reminder';
import type { AuthService, SyncService } from './account';
import type { LogService } from './logging';

export interface Services {
  dictionary: DictionaryService;
  storage: StorageService;
  learning: LearningService;
  review: ReviewService;
  platform: PlatformService;
  notification: NotificationService;
  audio: AudioService;
  speech: SpeechService;
  ai: AiService;
  knowledgeSearch: KnowledgeSearchService;
  aiChat: AiChatService;
  notes: NotesService;
  library: LibraryService;
  exam: ExamService;
  stats: StatsService;
  plan: PlanService;
  reminder: ReminderService;
  auth: AuthService;
  sync: SyncService;
  log: LogService;
}

export type ServiceName = keyof Services;

export * from './library';
export * from './exam';
export * from './stats';
export * from './plan';
export * from './audio';
export * from './speech';
export * from './ai-chat';
export * from './notes';

export type {
  DictionaryService,
  StorageService,
  LearningService,
  ReviewService,
  PlatformService,
  NotificationService,
  AudioService,
  SpeechService,
  AiService,
  AiChatService,
  KnowledgeSearchService,
  NotesService,
  LibraryService,
  ExamService,
  StatsService,
  PlanService,
  ReminderService,
  AuthService,
  SyncService,
  LogService
};
