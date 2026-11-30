/* U-14 整句跟读匹配适配层测试：只验证文本比对与能力降级，不评价音素。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeSentence,
  recognitionLang,
  recognitionSupport,
  recognizeSentence,
  sentenceSimilarity
} from './recognition';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeSentence / sentenceSimilarity', () => {
  it('统一全半角、大小写并移除标点空白', () => {
    expect(normalizeSentence('毎日、日本語を 勉強します。')).toBe('毎日日本語を勉強します');
    expect(normalizeSentence('ＡＢＣ　Test!')).toBe('abctest');
  });

  it('完全一致为 100，空文本为 0，部分一致介于中间', () => {
    expect(sentenceSimilarity('毎日日本語を勉強します。', '毎日日本語を勉強します')).toBe(100);
    expect(sentenceSimilarity('毎日日本語を勉強します。', '')).toBe(0);
    const partial = sentenceSimilarity('毎日日本語を勉強します。', '毎日日本語を勉強しますた');
    expect(partial).toBeGreaterThan(80);
    expect(partial).toBeLessThan(100);
  });
});

describe('recognitionSupport / recognizeSentence', () => {
  it('无识别能力时返回明确原因', () => {
    vi.stubGlobal('window', {});
    expect(recognitionSupport()).toEqual({
      supported: false,
      reason: '当前环境不支持语音识别；可继续使用整句朗读自查发音'
    });
    const started = recognizeSentence('ja', {});
    expect(started.supported).toBe(false);
    expect(started.handle).toBeNull();
    expect(started.reason).toContain('不支持语音识别');
  });

  it('有识别能力时按语言启动并回传识别文本', () => {
    let created: MockRecognition | null = null;
    class MockRecognition {
      lang = '';
      interimResults = true;
      maxAlternatives = 3;
      continuous = true;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      constructor() {
        created = this;
      }
      start() {}
      stop() {}
      abort() {}
    }
    vi.stubGlobal('window', { SpeechRecognition: MockRecognition });

    const onResult = vi.fn();
    const started = recognizeSentence('en', { onResult });

    const recognition = created as unknown as MockRecognition;
    expect(started.supported).toBe(true);
    expect(recognition).not.toBeNull();
    expect(recognition.lang).toBe('en-US');
    expect(recognition.interimResults).toBe(false);
    expect(recognition.maxAlternatives).toBe(1);
    expect(recognition.continuous).toBe(false);
    expect(recognitionLang('ja')).toBe('ja-JP');

    recognition.onresult!({ results: [[{ transcript: 'every day' }]] });
    expect(onResult).toHaveBeenCalledWith('every day');
  });
});
