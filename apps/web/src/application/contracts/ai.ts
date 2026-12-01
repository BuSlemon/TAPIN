/* AI 服务契约。
 * 本地实现只负责编排与校验：没有可用 Provider 时必须如实返回未配置，
 * 不得返回伪造的讲解内容。模型密钥只允许保存在服务端代理，不进入前端。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';
import type {
  AiDistractorRequest,
  AiDistractorResult,
  AiExplainRequest,
  AiExplainResult,
  AiTaskKind
} from '@tapin/core/ai';

export type {
  AiDistractorRequest,
  AiDistractorResult,
  AiExplainRequest,
  AiExplainResult,
  AiExplainSegment,
  AiTaskKind
} from '@tapin/core/ai';

export type AiMode = 'disabled' | 'local' | 'remote';

export type AiProviderId = 'none' | 'openai-compatible';

/** 运行期统计；由本地编排层真实累计，失败不写入缓存。 */
export interface AiUsage {
  requests: number;
  successes: number;
  failures: number;
  cached: number;
  timeouts: number;
  lastError: string;
  lastAt: number | null;
}

export interface AiStatus {
  /** 用户是否在设置中打开 AI 解析。 */
  enabled: boolean;
  /** 端点、模型与 Provider 是否都通过校验。 */
  configured: boolean;
  provider: AiProviderId;
  providerLabel: string;
  model: string;
  mode: AiMode;
  capabilities: AiTaskKind[];
  reason: string;
  usage: AiUsage;
}

export interface AiService {
  readonly name: 'ai';
  status(): Promise<ApiResponse<AiStatus>>;
  explain(request: AiExplainRequest): Promise<ApiResponse<AiExplainResult>>;
  /** 智能辅助出题：可选能力，未配置或失败时必须允许调用方回退本地题库。 */
  suggestDistractors?(request: AiDistractorRequest): Promise<ApiResponse<AiDistractorResult>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
