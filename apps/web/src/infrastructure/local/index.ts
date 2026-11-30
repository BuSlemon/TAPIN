/* 本地服务集合：当前阶段全部能力由本地适配器提供。
 * 未来接入后端时只替换本文件中的实现来源，页面代码不变。
 */

import type { Services } from '../../application/contracts';
import { createLocalDictionaryService } from './dictionary';
import { createLocalStorageService } from './storage';
import { createLocalLearningService } from './learning';
import { createLocalReviewService } from './review';
import { createLocalPlatformService } from './platform';
import { createLocalNotificationService } from './notification';
import { createLocalAudioService } from './audio';
import { createSpeechService } from '../speech/synthesis';
import { createLocalAiService } from './ai';
import { createLocalNotesService } from './notes';
import { createLocalLibraryService } from './library';
import { createExamService } from './exam';
import { createLocalStatsService } from './stats';
import { createLocalPlanService } from './plan';
import { createLocalReminderService } from './reminder';
import { createLocalAuthService } from './account';
import { createLocalSyncService } from './sync';
import { createLocalLogService } from './logger';
import { isNative } from '../native/shell';
import { createNativePlatformService } from '../native/platform';

/** 本地服务集合；knowledgeSearch / aiChat 由 infrastructure/online 提供，在组合根合并。 */
export type LocalServices = Omit<Services, 'knowledgeSearch' | 'aiChat'>;

export function createLocalServices(): LocalServices {
  const storage = createLocalStorageService();
  const speech = createSpeechService();
  const platform = isNative() ? createNativePlatformService() : createLocalPlatformService();
  const ai = createLocalAiService({
    readSettings: async () => {
      const response = await storage.settings();
      if (!response.success) throw new Error(response.error.message);
      return response.data.ai;
    }
  });
  /* 辅助出题是可选能力：AI 未配置或失败时，复习流程仍完全由本地引擎完成。 */
  const review = createLocalReviewService({ ai });
  const plan = createLocalPlanService();
  return {
    dictionary: createLocalDictionaryService(),
    storage,
    learning: createLocalLearningService(),
    review,
    platform,
    notification: createLocalNotificationService({ storage, platform }),
    audio: createLocalAudioService(),
    speech,
    ai,
    notes: createLocalNotesService(),
    library: createLocalLibraryService(),
    exam: createExamService(),
    stats: createLocalStatsService(),
    plan,
    reminder: createLocalReminderService({ platform, storage, plan, review }),
    auth: createLocalAuthService(),
    sync: createLocalSyncService(),
    log: createLocalLogService()
  };
}
