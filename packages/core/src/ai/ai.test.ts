/* AI 领域校验测试：同源端点、文本覆盖、空段、日语助词切分与语言一致性。 */

import { describe, expect, it } from 'vitest';
import type { AiExplainRequest } from './types';
import {
  normalizeAiEndpoint,
  validateExplainPayload,
  validateExplainRequest
} from './index';

const request: AiExplainRequest = {
  text: '私は毎日日本語を勉強します。',
  lang: 'ja',
  kind: 'sentence'
};

const meta = { provider: 'OpenAI 兼容代理', model: 'test-model' };

const validSegments = [
  { surface: '私', role: '代詞', reading: 'わたし', gloss: '我' },
  { surface: 'は', role: '助詞', reading: 'は', gloss: '主题助词' },
  { surface: '毎日', role: '名詞', reading: 'まいにち', gloss: '每天' },
  { surface: '日本語', role: '名詞', reading: 'にほんご', gloss: '日语' },
  { surface: 'を', role: '助詞', reading: 'を', gloss: '宾语助词' },
  { surface: '勉強します', role: '動詞', reading: 'べんきょうします', gloss: '学习' },
  { surface: '。', role: '标点', reading: '', gloss: '句号' }
];

describe('normalizeAiEndpoint', () => {
  it('接受同源 /api 路径', () => {
    expect(normalizeAiEndpoint('/api/ai/chat')).toBe('/api/ai/chat');
    expect(normalizeAiEndpoint('  /api/ai/chat?x=1  ')).toBe('/api/ai/chat?x=1');
  });

  it('拒绝外部域名、协议相对路径与非 api 路径', () => {
    expect(normalizeAiEndpoint('https://api.example.com/v1/chat')).toBeNull();
    expect(normalizeAiEndpoint('//api.example.com/chat')).toBeNull();
    expect(normalizeAiEndpoint('api/chat')).toBeNull();
    expect(normalizeAiEndpoint('/other/chat')).toBeNull();
  });
});

describe('validateExplainRequest', () => {
  it('拒绝空文本与不支持的语言', () => {
    const issues = validateExplainRequest({ text: '   ', lang: 'fr', kind: 'word' });
    expect(issues.map((issue) => issue.code)).toEqual([
      'AI_EMPTY_TEXT',
      'AI_LANG_UNSUPPORTED'
    ]);
  });
});

describe('validateExplainPayload', () => {
  it('接受完整覆盖原文的分段', () => {
    const outcome = validateExplainPayload(
      { segments: validSegments, summary: '我在每天学习日语。' },
      request,
      meta
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value.segments).toHaveLength(7);
      expect(outcome.value.provider).toBe(meta.provider);
      expect(outcome.value.model).toBe('test-model');
      expect(outcome.value.cached).toBe(false);
    }
  });

  it('拒绝与原文不一致的拼接', () => {
    const outcome = validateExplainPayload(
      { segments: validSegments.slice(0, 6), summary: '' },
      request,
      meta
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.some((issue) => issue.code === 'AI_TEXT_MISMATCH')).toBe(true);
    }
  });

  it('拒绝日语连续单假名且非助词', () => {
    const outcome = validateExplainPayload(
      {
        segments: [
          { surface: '私', role: '代詞', reading: 'わたし', gloss: '我' },
          { surface: 'は', role: '助詞', reading: 'は', gloss: '主题助词' },
          { surface: 'ま', role: '名詞', reading: 'ま', gloss: '每' },
          { surface: 'い', role: '名詞', reading: 'い', gloss: '日' },
          { surface: 'ち', role: '名詞', reading: 'ち', gloss: '天' },
          { surface: '。', role: '标点', reading: '', gloss: '句号' }
        ]
      },
      { text: '私はまいち。', lang: 'ja', kind: 'word' },
      meta
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.some((issue) => issue.code === 'AI_PARTICLE_SPLIT')).toBe(true);
    }
  });

  it('拒绝空分段与错误字段类型', () => {
    const outcome = validateExplainPayload({ segments: [], summary: 1 }, request, meta);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      const codes = outcome.issues.map((issue) => issue.code);
      expect(codes).toContain('AI_EMPTY_SEGMENTS');
      expect(codes).toContain('AI_FIELD_TYPE');
    }
  });

  it('拒绝与请求不一致的语言', () => {
    const outcome = validateExplainPayload(
      { lang: 'en', segments: validSegments, summary: '' },
      request,
      meta
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.some((issue) => issue.code === 'AI_LANG_MISMATCH')).toBe(true);
    }
  });

  it('拒绝非对象响应', () => {
    const outcome = validateExplainPayload('oops', request, meta);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues[0].code).toBe('AI_BAD_RESPONSE');
    }
  });
});
