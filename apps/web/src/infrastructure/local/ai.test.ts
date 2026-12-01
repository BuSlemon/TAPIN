/* AI 本地编排测试：未配置降级、成功缓存、超时与非法输出。 */

import { describe, expect, it, vi } from 'vitest';
import type {
  AiDistractorRequest,
  AiExplainRequest,
  AiProviderId
} from '../../application/contracts/ai';
import type { AppSettings } from '../../application/contracts/storage';
import { AiProviderError, type AiProvider } from '../ai/provider';
import { createLocalAiService } from './ai';

type AiSettings = AppSettings['ai'];

const request: AiExplainRequest = {
  text: '私は学生です。',
  lang: 'ja',
  kind: 'sentence'
};

const payload = {
  segments: [{ surface: '私は学生です。', role: '文', reading: '', gloss: '我是学生。' }],
  summary: '判断句'
};

function settings(overrides: Partial<AiSettings> = {}): AiSettings {
  return {
    endpoint: '/api/ai/chat',
    enabled: true,
    provider: 'openai-compatible',
    model: 'test-model',
    ...overrides
  };
}

function fakeProvider(
  explain: AiProvider['explain'],
  suggestDistractors?: AiProvider['suggestDistractors']
): AiProvider {
  return { id: 'openai-compatible', label: 'OpenAI 兼容代理', explain, suggestDistractors };
}

const factory = (provider: AiProvider) => (_id: AiProviderId) => provider;

describe('createLocalAiService', () => {
  it('未配置时如实返回禁用状态与 AI_NOT_CONFIGURED', async () => {
    const service = createLocalAiService({ readSettings: async () => settings({ enabled: false }) });
    const status = await service.status();
    expect(status.success).toBe(true);
    if (status.success) {
      expect(status.data.configured).toBe(false);
      expect(status.data.mode).toBe('disabled');
      expect(status.data.provider).toBe('none');
    }
    const result = await service.explain(request);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('AI_NOT_CONFIGURED');
    const health = await service.health();
    if (health.success) expect(health.data.state).toBe('unavailable');
  });

  it('外部端点不视为已配置', async () => {
    const service = createLocalAiService({
      readSettings: async () => settings({ endpoint: 'https://api.example.com/chat' })
    });
    const status = await service.status();
    if (status.success) {
      expect(status.data.configured).toBe(false);
      expect(status.data.reason).toContain('/api/');
    }
    const result = await service.explain(request);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('AI_NOT_CONFIGURED');
  });

  it('校验成功后返回结果，第二次命中缓存', async () => {
    const explain = vi.fn(async () => ({ raw: payload, attempts: 1 }));
    const service = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(explain))
    });

    const first = await service.explain(request);
    expect(first.success).toBe(true);
    if (first.success) {
      expect(first.data.cached).toBe(false);
      expect(first.data.model).toBe('test-model');
    }
    const second = await service.explain(request);
    expect(second.success).toBe(true);
    if (second.success) expect(second.data.cached).toBe(true);
    expect(explain).toHaveBeenCalledTimes(1);

    const status = await service.status();
    if (status.success) {
      expect(status.data.usage.requests).toBe(1);
      expect(status.data.usage.successes).toBe(1);
      expect(status.data.usage.cached).toBe(1);
    }
  });

  it('超时如实返回错误并累计超时次数', async () => {
    const explain = vi.fn(async () => {
      throw new AiProviderError('AI_TIMEOUT', '模型请求超时', { retryable: true });
    });
    const service = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(explain))
    });
    const result = await service.explain(request);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('AI_TIMEOUT');

    const health = await service.health();
    if (health.success) {
      expect(health.data.metrics?.timeouts).toBe(1);
      expect(health.data.metrics?.failures).toBe(1);
    }
  });

  it('辅助出题校验并缓存干扰项，重叠项不会进入结果', async () => {
    const distractors: AiDistractorRequest = {
      lang: 'ja',
      spelling: '学校',
      reading: 'がっこう',
      pos: '名词',
      level: 'N5',
      definition: '学校'
    };
    const suggestDistractors = vi.fn(async () => ({
      raw: { distractors: ['老师', '朋友', '学校', '家人'] },
      attempts: 1
    }));
    const service = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(vi.fn(), suggestDistractors))
    });

    const first = await service.suggestDistractors!(distractors);
    expect(first.success).toBe(true);
    if (first.success) {
      expect(first.data.distractors).toEqual(['老师', '朋友', '家人']);
      expect(first.data.cached).toBe(false);
    }
    const second = await service.suggestDistractors!(distractors);
    expect(second.success).toBe(true);
    if (second.success) expect(second.data.cached).toBe(true);
    expect(suggestDistractors).toHaveBeenCalledTimes(1);
  });

  it('辅助出题未配置或 Provider 不支持时返回明确错误', async () => {
    const disabled = createLocalAiService({
      readSettings: async () => settings({ enabled: false })
    });
    const request: AiDistractorRequest = { lang: 'ja', spelling: '学校', definition: '学校' };
    const disabledResult = await disabled.suggestDistractors!(request);
    expect(disabledResult.success).toBe(false);
    if (!disabledResult.success) expect(disabledResult.error.code).toBe('AI_NOT_CONFIGURED');

    const unsupported = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(vi.fn()))
    });
    const unsupportedResult = await unsupported.suggestDistractors!(request);
    expect(unsupportedResult.success).toBe(false);
    if (!unsupportedResult.success) expect(unsupportedResult.error.code).toBe('AI_UNSUPPORTED');
  });

  it('辅助出题输出不合规时返回 AI_INVALID_OUTPUT', async () => {
    const suggestDistractors = vi.fn(async () => ({
      raw: { distractors: ['学校', '学校生活', 'せんせい'] },
      attempts: 1
    }));
    const service = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(vi.fn(), suggestDistractors))
    });
    const result = await service.suggestDistractors!({
      lang: 'ja',
      spelling: '学校',
      definition: '学校'
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('AI_INVALID_OUTPUT');
  });

  it('非法输出返回 AI_INVALID_OUTPUT，且不写入缓存', async () => {
    const explain = vi.fn(async () => ({ raw: { segments: [] }, attempts: 1 }));
    const service = createLocalAiService({
      readSettings: async () => settings(),
      providerFactory: factory(fakeProvider(explain))
    });
    const first = await service.explain(request);
    expect(first.success).toBe(false);
    if (!first.success) expect(first.error.code).toBe('AI_INVALID_OUTPUT');
    await service.explain(request);
    expect(explain).toHaveBeenCalledTimes(2);
  });
});
