/* AI 服务本地编排层。
 * 读取设置 → 选择 Provider → 调用同源代理 → domain 校验 → 缓存成功结果。
 * 任何失败都如实返回错误码；未配置时绝不伪造解析内容。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  AiDistractorRequest,
  AiDistractorResult,
  AiExplainRequest,
  AiExplainResult,
  AiProviderId,
  AiService,
  AiStatus,
  AiUsage
} from '../../application/contracts/ai';
import type { AppSettings } from '../../application/contracts/storage';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  AI_TASK_KINDS,
  normalizeAiEndpoint,
  validateDistractorPayload,
  validateDistractorRequest,
  validateExplainPayload,
  validateExplainRequest
} from '@tapin/core/ai';
import { AiProviderError, getAiProvider, type AiProvider } from '../ai/provider';

const MODULE = 'ai';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 60;
const TIMEOUT_MS = 15_000;
const MAX_RETRIES = 1;

type AiSettings = AppSettings['ai'];

export interface AiServiceOptions {
  /** 默认从 localStorage 服务读取；测试可注入固定设置。 */
  readSettings?: () => Promise<AiSettings>;
  providerFactory?: (id: AiProviderId) => AiProvider;
  now?: () => number;
}

interface CacheEntry {
  at: number;
  value: AiExplainResult;
}

interface DistractorCacheEntry {
  at: number;
  value: AiDistractorResult;
}

interface ResolvedConfig {
  providerId: AiProviderId;
  provider: AiProvider;
  endpoint: string;
  model: string;
}

interface ResolvedState {
  status: AiStatus;
  config: ResolvedConfig | null;
}

function emptyUsage(): AiUsage {
  return {
    requests: 0,
    successes: 0,
    failures: 0,
    cached: 0,
    timeouts: 0,
    lastError: '',
    lastAt: null
  };
}

function reasonFor(ai: AiSettings): string {
  if (!ai.enabled) return 'AI 解析未启用；本页仍使用本地语料。';
  if (!ai.endpoint.trim()) return '尚未配置同源 /api 代理地址。';
  if (!normalizeAiEndpoint(ai.endpoint)) {
    return '代理地址必须是同源 /api/ 路径（例如 /api/ai/chat），模型密钥只保存在服务端。';
  }
  if (ai.provider === 'none') return '尚未选择可用的 AI Provider。';
  if (!ai.model.trim()) return '尚未填写模型名称。';
  return `已配置 ${getAiProvider(ai.provider).label} · ${ai.model}`;
}

export function createLocalAiService(options: AiServiceOptions = {}): AiService {
  const now = options.now ?? (() => Date.now());
  const providerFactory = options.providerFactory ?? getAiProvider;
  const readSettings =
    options.readSettings ??
    (() =>
      Promise.resolve<AiSettings>({
        endpoint: '',
        enabled: false,
        provider: 'none',
        model: ''
      }));

  const usage = emptyUsage();
  const cache = new Map<string, CacheEntry>();
  const distractorCache = new Map<string, DistractorCacheEntry>();

  function statusFrom(ai: AiSettings): ResolvedState {
    const endpoint = normalizeAiEndpoint(ai.endpoint);
    const providerId = ai.provider;
    const provider = providerFactory(providerId);
    const providerReady = providerId !== 'none';
    const configured =
      ai.enabled && endpoint !== null && providerReady && ai.model.trim().length > 0;
    const reason = reasonFor(ai);

    const status: AiStatus = {
      enabled: ai.enabled,
      configured,
      provider: configured ? providerId : 'none',
      providerLabel: configured ? provider.label : '未配置',
      model: configured ? ai.model.trim() : '',
      mode: configured ? 'remote' : 'disabled',
      capabilities: configured ? [...AI_TASK_KINDS] : [],
      reason,
      usage: { ...usage }
    };

    if (!configured || !endpoint) return { status, config: null };
    return {
      status,
      config: {
        providerId,
        provider,
        endpoint,
        model: ai.model.trim()
      }
    };
  }

  async function readState(): Promise<ResolvedState> {
    try {
      return statusFrom(await readSettings());
    } catch {
      return statusFrom({
        endpoint: '',
        enabled: false,
        provider: 'none',
        model: ''
      });
    }
  }

  function rememberSuccess(key: string, value: AiExplainResult): void {
    cache.set(key, { at: now(), value });
    if (cache.size <= CACHE_LIMIT) return;
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }

  function readCache(key: string): AiExplainResult | null {
    const hit = cache.get(key);
    if (!hit) return null;
    if (now() - hit.at > CACHE_TTL_MS) {
      cache.delete(key);
      return null;
    }
    return hit.value;
  }

  function rememberDistractors(key: string, value: AiDistractorResult): void {
    distractorCache.set(key, { at: now(), value });
    if (distractorCache.size <= CACHE_LIMIT) return;
    const oldest = [...distractorCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) distractorCache.delete(oldest[0]);
  }

  function readDistractors(key: string): AiDistractorResult | null {
    const hit = distractorCache.get(key);
    if (!hit) return null;
    if (now() - hit.at > CACHE_TTL_MS) {
      distractorCache.delete(key);
      return null;
    }
    return hit.value;
  }

  return {
    name: 'ai',

    async status(): Promise<ApiResponse<AiStatus>> {
      const state = await readState();
      return ok<AiStatus>(MODULE, state.status);
    },

    async explain(request: AiExplainRequest): Promise<ApiResponse<AiExplainResult>> {
      const requestIssues = validateExplainRequest(request);
      if (requestIssues.length > 0) {
        return fail(MODULE, 'AI_INVALID_REQUEST', requestIssues[0].message, requestIssues);
      }

      const { status, config } = await readState();
      if (!config) {
        return fail(MODULE, 'AI_NOT_CONFIGURED', status.reason, {
          provider: status.provider,
          configured: status.configured
        });
      }

      const key = `${config.providerId}|${config.model}|${request.lang}|${request.kind}|${request.text}`;
      const hit = readCache(key);
      if (hit) {
        usage.cached += 1;
        return ok<AiExplainResult>(MODULE, { ...hit, cached: true });
      }

      usage.requests += 1;
      try {
        const { raw } = await config.provider.explain(request, {
          endpoint: config.endpoint,
          model: config.model,
          timeoutMs: TIMEOUT_MS,
          maxRetries: MAX_RETRIES
        });
        const outcome = validateExplainPayload(raw, request, {
          provider: config.provider.label,
          model: config.model
        });
        if (!outcome.ok) {
          usage.failures += 1;
          usage.lastError = 'AI_INVALID_OUTPUT';
          usage.lastAt = now();
          return fail(
            MODULE,
            'AI_INVALID_OUTPUT',
            outcome.issues[0]?.message || '模型输出未通过结构化校验',
            outcome.issues
          );
        }
        usage.successes += 1;
        usage.lastError = '';
        usage.lastAt = now();
        const value: AiExplainResult = { ...outcome.value, cached: false };
        rememberSuccess(key, value);
        return ok<AiExplainResult>(MODULE, value);
      } catch (err) {
        const error =
          err instanceof AiProviderError
            ? err
            : new AiProviderError('AI_NETWORK', err instanceof Error ? err.message : String(err));
        usage.failures += 1;
        usage.lastError = error.code;
        usage.lastAt = now();
        if (error.code === 'AI_TIMEOUT') usage.timeouts += 1;
        return fail(MODULE, error.code, error.message, {
          provider: config.provider.label,
          model: config.model
        });
      }
    },

    async suggestDistractors(
      request: AiDistractorRequest
    ): Promise<ApiResponse<AiDistractorResult>> {
      const requestIssues = validateDistractorRequest(request);
      if (requestIssues.length > 0) {
        return fail(MODULE, 'AI_INVALID_REQUEST', requestIssues[0].message, requestIssues);
      }

      const { status, config } = await readState();
      if (!config) {
        return fail(MODULE, 'AI_NOT_CONFIGURED', status.reason, {
          provider: status.provider,
          configured: status.configured
        });
      }
      if (typeof config.provider.suggestDistractors !== 'function') {
        return fail(MODULE, 'AI_UNSUPPORTED', '当前 AI Provider 不支持辅助出题');
      }

      const spelling = request.spelling.trim();
      const definition = request.definition.trim();
      const key = `d|${config.providerId}|${config.model}|${request.lang}|${spelling}|${definition}`;
      const hit = readDistractors(key);
      if (hit) {
        usage.cached += 1;
        return ok<AiDistractorResult>(MODULE, { ...hit, cached: true });
      }

      usage.requests += 1;
      try {
        const { raw } = await config.provider.suggestDistractors(
          { ...request, spelling, definition },
          {
            endpoint: config.endpoint,
            model: config.model,
            timeoutMs: TIMEOUT_MS,
            maxRetries: 0
          }
        );
        const outcome = validateDistractorPayload(raw, request, {
          provider: config.provider.label,
          model: config.model
        });
        if (!outcome.ok) {
          usage.failures += 1;
          usage.lastError = 'AI_INVALID_OUTPUT';
          usage.lastAt = now();
          return fail(
            MODULE,
            'AI_INVALID_OUTPUT',
            outcome.issues[0]?.message || '模型输出未通过结构化校验',
            outcome.issues
          );
        }
        usage.successes += 1;
        usage.lastError = '';
        usage.lastAt = now();
        const value: AiDistractorResult = { ...outcome.value, cached: false };
        rememberDistractors(key, value);
        return ok<AiDistractorResult>(MODULE, value);
      } catch (err) {
        const error =
          err instanceof AiProviderError
            ? err
            : new AiProviderError('AI_NETWORK', err instanceof Error ? err.message : String(err));
        usage.failures += 1;
        usage.lastError = error.code;
        usage.lastAt = now();
        if (error.code === 'AI_TIMEOUT') usage.timeouts += 1;
        return fail(MODULE, error.code, error.message, {
          provider: config.provider.label,
          model: config.model
        });
      }
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      const { status } = await readState();
      return ok<ServiceHealth>(MODULE, {
        service: MODULE,
        state: status.configured ? 'ok' : 'unavailable',
        mode: status.configured ? 'remote' : 'local',
        detail: status.reason,
        checkedAt: new Date().toISOString(),
        metrics: {
          provider: status.provider,
          model: status.model,
          configured: status.configured,
          requests: usage.requests,
          successes: usage.successes,
          failures: usage.failures,
          cached: usage.cached,
          timeouts: usage.timeouts
        }
      });
    }
  };
}
