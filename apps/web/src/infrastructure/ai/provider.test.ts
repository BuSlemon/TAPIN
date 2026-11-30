/* AI Provider 测试：同源代理限制、响应解包、重试、超时与错误归一化。 */

import { describe, expect, it, vi } from 'vitest';
import type { AiExplainRequest } from '../../application/contracts/ai';
import {
  AiProviderError,
  createOpenAiCompatibleProvider
} from './provider';

const request: AiExplainRequest = {
  text: '私は学生です。',
  lang: 'ja',
  kind: 'sentence'
};

const context = {
  endpoint: '/api/ai/chat',
  model: 'test-model',
  timeoutMs: 1000,
  maxRetries: 1
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function openAiBody(payload: unknown): unknown {
  return {
    choices: [{ message: { content: JSON.stringify(payload) } }]
  };
}

const validPayload = {
  segments: [{ surface: '私は学生です。', role: '文', reading: '', gloss: '我是学生。' }],
  summary: '判断句'
};

describe('createOpenAiCompatibleProvider', () => {
  it('拒绝外部端点与协议相对路径', async () => {
    const provider = createOpenAiCompatibleProvider({ fetchImpl: vi.fn() });
    await expect(
      provider.explain(request, { ...context, endpoint: 'https://api.example.com/chat' })
    ).rejects.toMatchObject({ code: 'AI_PROXY_REQUIRED' });
    await expect(
      provider.explain(request, { ...context, endpoint: '//api.example.com/chat' })
    ).rejects.toMatchObject({ code: 'AI_PROXY_REQUIRED' });
  });

  it('解析 OpenAI 兼容响应并返回原始 JSON', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(openAiBody(validPayload)));
    const provider = createOpenAiCompatibleProvider({ fetchImpl });
    const result = await provider.explain(request, context);
    expect(result.attempts).toBe(1);
    expect(result.raw).toEqual(validPayload);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = (fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(String(init.body)).toContain('test-model');
  });

  it('辅助出题使用独立提示词，只请求释义干扰项', async () => {
    const payload = { distractors: ['老师', '朋友', '家人'] };
    const fetchImpl = vi.fn(async () => jsonResponse(openAiBody(payload)));
    const provider = createOpenAiCompatibleProvider({ fetchImpl });
    const result = await provider.suggestDistractors!(
      { lang: 'ja', spelling: '学校', reading: 'がっこう', definition: '学校' },
      context
    );
    expect(result.raw).toEqual(payload);
    const init = (fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as {
      temperature: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.messages[0].content).toContain('干扰项');
    expect(body.messages[1].content).toContain('学校');
    expect(body.messages[1].content).not.toContain('segments');
    expect(body.temperature).toBeGreaterThan(0.5);
  });

  it('5xx 后重试并成功', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'boom' }, 500))
      .mockResolvedValueOnce(jsonResponse(openAiBody(validPayload)));
    const provider = createOpenAiCompatibleProvider({
      fetchImpl,
      sleep: async () => undefined
    });
    const result = await provider.explain(request, context);
    expect(result.attempts).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('429 在重试耗尽后返回限流错误', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'slow down' }, 429));
    const provider = createOpenAiCompatibleProvider({
      fetchImpl,
      sleep: async () => undefined
    });
    await expect(provider.explain(request, context)).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED'
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('400 不重试', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'bad' }, 400));
    const provider = createOpenAiCompatibleProvider({
      fetchImpl,
      sleep: async () => undefined
    });
    await expect(provider.explain(request, context)).rejects.toMatchObject({
      code: 'AI_BAD_RESPONSE'
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('超时归一化为 AI_TIMEOUT', async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        })
    );
    const provider = createOpenAiCompatibleProvider({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => undefined
    });
    await expect(
      provider.explain(request, { ...context, timeoutMs: 5 })
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
  });

  it('内容不是 JSON 时返回 AI_BAD_RESPONSE', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: '不是 JSON' } }] })
    );
    const provider = createOpenAiCompatibleProvider({ fetchImpl });
    await expect(provider.explain(request, context)).rejects.toBeInstanceOf(AiProviderError);
    await expect(provider.explain(request, context)).rejects.toMatchObject({
      code: 'AI_BAD_RESPONSE'
    });
  });
});
