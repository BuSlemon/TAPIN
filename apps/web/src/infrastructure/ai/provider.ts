/* AI Provider 适配层。
 * - 只允许同源 /api/ 代理，模型密钥必须留在服务端；
 * - 统一超时、重试、错误码与响应解包；
 * - Provider 只返回原始 JSON，结构化校验由 domain/ai 完成。
 */

import type {
  AiDistractorRequest,
  AiExplainRequest,
  AiProviderId
} from '../../application/contracts/ai';
import { buildDistractorPrompt, normalizeAiEndpoint } from '@tapin/core/ai';

export type AiProviderErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_PROXY_REQUIRED'
  | 'AI_TIMEOUT'
  | 'AI_RATE_LIMITED'
  | 'AI_UPSTREAM_ERROR'
  | 'AI_NETWORK'
  | 'AI_BAD_RESPONSE';

export class AiProviderError extends Error {
  readonly code: AiProviderErrorCode;
  readonly retryable: boolean;
  readonly status: number | null;

  constructor(
    code: AiProviderErrorCode,
    message: string,
    options: { retryable?: boolean; status?: number; cause?: unknown } = {}
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.retryable = options.retryable === true;
    this.status = options.status ?? null;
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

export interface AiProviderContext {
  endpoint: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
}

export interface AiProviderResult {
  raw: unknown;
  attempts: number;
}

export interface AiProvider {
  readonly id: AiProviderId;
  readonly label: string;
  explain(request: AiExplainRequest, context: AiProviderContext): Promise<AiProviderResult>;
  /** 智能辅助出题：只请求释义干扰项，属于可选能力。 */
  suggestDistractors?(
    request: AiDistractorRequest,
    context: AiProviderContext
  ): Promise<AiProviderResult>;
}

export interface AiProviderOptions {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const SYSTEM_PROMPT = [
  '你是 TAPIN 的语言解析服务，只输出一个 JSON 对象，不要输出 Markdown 或解释文字。',
  'JSON 结构：{"segments":[{"surface":"原文片段","role":"词性或语法角色","reading":"读音，可为空","gloss":"中文释义"}],"summary":"整句说明"}。',
  'segments 必须按原句顺序完整覆盖原文，包括标点；标点的 role 写“标点”。',
  '日语不得把多字词拆成连续单假名；助词可以作为单个片段。',
  '不要编造词典出处或考试真题；不确定时在 gloss 中说明“不确定”。'
].join('\n');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseContent(content: string): unknown {
  let text = content.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```[^\n]*\n?/, '').replace(/```\s*$/, '').trim();
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (err) {
    throw new AiProviderError('AI_BAD_RESPONSE', '模型返回的内容不是合法 JSON', { cause: err });
  }
}

/** 兼容 OpenAI chat/completions、{data:{...}} 包装与直接返回 payload 三种形式。 */
function extractPayload(json: unknown): unknown {
  if (!isRecord(json)) {
    throw new AiProviderError('AI_BAD_RESPONSE', '代理响应不是 JSON 对象');
  }
  const choices = json.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0];
    const message = isRecord(first) && isRecord(first.message) ? first.message : null;
    const content = message && typeof message.content === 'string' ? message.content : '';
    if (!content) {
      throw new AiProviderError('AI_BAD_RESPONSE', '代理响应缺少 choices[0].message.content');
    }
    return parseContent(content);
  }
  if (isRecord(json.data)) {
    if (typeof json.data.content === 'string') return parseContent(json.data.content);
    return json.data;
  }
  return json;
}

function normalizeError(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  if (err instanceof Error && err.name === 'AbortError') {
    return new AiProviderError('AI_TIMEOUT', '模型请求超时', { retryable: true, cause: err });
  }
  return new AiProviderError(
    'AI_NETWORK',
    err instanceof Error ? err.message : '网络请求失败',
    { retryable: true, cause: err }
  );
}

export function createOpenAiCompatibleProvider(
  options: AiProviderOptions = {}
): AiProvider {
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  async function requestOnce(
    system: string,
    user: string,
    context: AiProviderContext,
    temperature: number
  ): Promise<unknown> {
    if (!fetchImpl) {
      throw new AiProviderError('AI_NETWORK', '当前环境没有可用的 fetch');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), context.timeoutMs);
    try {
      const response = await fetchImpl(context.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: context.model,
          temperature,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user }
          ]
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        if (response.status === 429) {
          throw new AiProviderError('AI_RATE_LIMITED', '模型代理限流（429）', {
            retryable: true,
            status: 429
          });
        }
        if (response.status >= 500) {
          throw new AiProviderError('AI_UPSTREAM_ERROR', `模型代理错误（${response.status}）`, {
            retryable: true,
            status: response.status
          });
        }
        throw new AiProviderError('AI_BAD_RESPONSE', `模型代理拒绝了请求（${response.status}）`, {
          status: response.status
        });
      }

      let json: unknown;
      try {
        json = (await response.json()) as unknown;
      } catch (err) {
        throw new AiProviderError('AI_BAD_RESPONSE', '代理响应不是合法 JSON', { cause: err });
      }
      return extractPayload(json);
    } catch (err) {
      throw normalizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  function resolveContext(context: AiProviderContext): AiProviderContext {
    const endpoint = normalizeAiEndpoint(context.endpoint);
    if (!endpoint) {
      throw new AiProviderError(
        'AI_PROXY_REQUIRED',
        'AI 端点必须是同源 /api/ 代理路径，模型密钥不能放在前端'
      );
    }
    if (!context.model.trim()) {
      throw new AiProviderError('AI_NOT_CONFIGURED', '尚未填写模型名称');
    }
    return { ...context, endpoint };
  }

  async function requestWithRetry(
    system: string,
    user: string,
    context: AiProviderContext,
    temperature: number
  ): Promise<AiProviderResult> {
    const ready = resolveContext(context);
    const attempts = Math.max(0, Math.floor(ready.maxRetries)) + 1;
    let lastError: AiProviderError | null = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const raw = await requestOnce(system, user, ready, temperature);
        return { raw, attempts: attempt };
      } catch (err) {
        lastError = normalizeError(err);
        if (!lastError.retryable || attempt >= attempts) throw lastError;
        await sleep(300 * 2 ** (attempt - 1));
      }
    }
    throw lastError ?? new AiProviderError('AI_NETWORK', '模型请求失败');
  }

  return {
    id: 'openai-compatible',
    label: 'OpenAI 兼容代理',
    explain(request, context) {
      return requestWithRetry(
        SYSTEM_PROMPT,
        JSON.stringify({ text: request.text, lang: request.lang, kind: request.kind }),
        context,
        0.2
      );
    },
    suggestDistractors(request, context) {
      const prompt = buildDistractorPrompt(request);
      return requestWithRetry(prompt.system, prompt.user, context, 0.7);
    }
  };
}

const noneProvider: AiProvider = {
  id: 'none',
  label: '未配置',
  explain() {
    return Promise.reject(new AiProviderError('AI_NOT_CONFIGURED', '尚未配置 AI Provider'));
  },
  suggestDistractors() {
    return Promise.reject(new AiProviderError('AI_NOT_CONFIGURED', '尚未配置 AI Provider'));
  }
};

const providers = new Map<AiProviderId, AiProvider>([
  ['none', noneProvider],
  ['openai-compatible', createOpenAiCompatibleProvider()]
]);

export function getAiProvider(id: AiProviderId): AiProvider {
  return providers.get(id) ?? noneProvider;
}
