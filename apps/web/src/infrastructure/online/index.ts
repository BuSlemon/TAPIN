/* 联网服务集合：知识检索与 AI 对话接管真实调用 apps/server。
 * 组合根（app/bootstrap.ts）把它与本地服务合并注入 Services。
 */

import type { Services } from '../../application/contracts';
import { createKnowledgeSearchService } from './knowledge';
import { createOnlineAiChatService } from './ai-chat';

export type OnlineServices = Pick<Services, 'knowledgeSearch' | 'aiChat'>;

export function createOnlineServices(): OnlineServices {
  return {
    knowledgeSearch: createKnowledgeSearchService(),
    aiChat: createOnlineAiChatService()
  };
}
