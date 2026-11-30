/* 智能辅助出题：提示词结构与干扰项确定性校验。 */

import { describe, expect, it } from 'vitest';
import {
  AI_DISTRACTOR_LIMIT,
  buildDistractorPrompt,
  validateDistractorPayload,
  validateDistractorRequest
} from './index';
import type { AiDistractorRequest } from './types';

const request: AiDistractorRequest = {
  lang: 'ja',
  spelling: '学校',
  reading: 'がっこう',
  pos: '名词',
  level: 'N5',
  definition: '学校'
};

const meta = { provider: 'OpenAI 兼容代理', model: 'test-model' };

describe('validateDistractorRequest', () => {
  it('缺少单词、释义或语言不支持时拒绝请求', () => {
    expect(
      validateDistractorRequest({ ...request, spelling: '  ', definition: '  ' }).map(
        (issue) => issue.code
      )
    ).toEqual(['AI_EMPTY_WORD', 'AI_EMPTY_DEFINITION']);
    expect(validateDistractorRequest({ ...request, lang: 'fr' }).map((issue) => issue.code)).toEqual(
      ['AI_LANG_UNSUPPORTED']
    );
    expect(
      validateDistractorRequest({ ...request, definition: 'school' }).map((issue) => issue.code)
    ).toEqual(['AI_DEFINITION_NOT_CHINESE']);
  });
});

describe('buildDistractorPrompt', () => {
  it('只要求输出干扰项 JSON，并携带目标词与正确释义', () => {
    const prompt = buildDistractorPrompt(request);
    expect(prompt.system).toContain('干扰项');
    expect(prompt.system).toContain('{"distractors"');
    const user = JSON.parse(prompt.user) as Record<string, string>;
    expect(user.spelling).toBe('学校');
    expect(user.reading).toBe('がっこう');
    expect(user.definition).toBe('学校');
    expect(user.lang).toBe('ja');
  });
});

describe('validateDistractorPayload', () => {
  it('过滤重复、近义重叠、假名与超长条目，保留可用干扰项', () => {
    const outcome = validateDistractorPayload(
      {
        distractors: [
          '老师',
          '老师',
          '学校',
          '学校生活',
          'せんせい',
          '这是一个特别特别特别特别特别特别特别特别特别长的干扰项名称',
          42,
          '朋友',
          '家人'
        ]
      },
      request,
      meta
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value.distractors).toEqual(['老师', '朋友', '家人']);
      expect(outcome.value.provider).toBe(meta.provider);
      expect(outcome.value.model).toBe(meta.model);
      expect(outcome.value.cached).toBe(false);
    }
  });

  it('最多保留固定数量的干扰项', () => {
    const outcome = validateDistractorPayload(
      { distractors: ['老师', '朋友', '家人', '同事', '邻居', '医生'] },
      request,
      meta
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.value.distractors).toHaveLength(AI_DISTRACTOR_LIMIT);
  });

  it('可用条目不足两个时整体失败', () => {
    const outcome = validateDistractorPayload(
      { distractors: ['学校', '老师', 'せんせい'] },
      request,
      meta
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('AI_DISTRACTOR_FEW');
  });

  it('拒绝非对象或缺少数组的响应', () => {
    const badRoot = validateDistractorPayload('不是 JSON', request, meta);
    expect(badRoot.ok).toBe(false);
    if (!badRoot.ok) expect(badRoot.issues.map((issue) => issue.code)).toContain('AI_BAD_RESPONSE');

    const badField = validateDistractorPayload({ items: ['老师'] }, request, meta);
    expect(badField.ok).toBe(false);
    if (!badField.ok) expect(badField.issues.map((issue) => issue.code)).toContain('AI_FIELD_TYPE');
  });
});
