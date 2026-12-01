/* 辞书条目适配回归：旧引擎包装结构、单数 example、trans 字段。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LegacyDictEntry, LegacyWF } from '../legacy/types';
import { createLocalDictionaryService, toEntry } from './dictionary';

function stubRuntime(entryPayload: unknown): void {
  const wf = {
    Store: {},
    Grade: {},
    SRS: {},
    Dict: {
      entry: () => ({ success: true, data: entryPayload })
    }
  } as unknown as LegacyWF;
  vi.stubGlobal('window', { WF: wf });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('toEntry', () => {
  it('maps legacy plural examples using trans', () => {
    const entry = toEntry({
      id: 'zh-pofang',
      headword: '破防',
      examples: [{ text: '我直接破防了。', trans: '我情绪一下子绷不住了。' }]
    } as LegacyDictEntry);

    expect(entry.examples ?? []).toHaveLength(1);
    expect(entry.examples?.[0]).toMatchObject({
      text: '我直接破防了。',
      translation: '我情绪一下子绷不住了。'
    });
  });

  it('falls back to the singular example field', () => {
    const entry = toEntry({
      id: 'zh-dagongren',
      headword: '打工人',
      example: { text: '我是打工人。', trans: '我是打工的人。' }
    } as LegacyDictEntry);

    expect(entry.examples ?? []).toHaveLength(1);
    expect(entry.examples?.[0]).toMatchObject({
      text: '我是打工人。',
      translation: '我是打工的人。'
    });
  });

  it('keeps translation when the source already uses the new field name', () => {
    const entry = toEntry({
      id: 'ja-n5-1',
      headword: '水',
      examples: [{ text: '水を飲む。', translation: '喝水。' }]
    } as LegacyDictEntry);

    expect(entry.examples?.[0].translation).toBe('喝水。');
  });
});

describe('dictionary.entry', () => {
  it('unwraps the engine { entry, primary, relations } payload', async () => {
    stubRuntime({
      entry: { id: 'ja-n5-1', headword: '水', kana: 'みず', primaryZh: '水' },
      primary: 'ja-n5-1',
      relations: {}
    });

    const result = await createLocalDictionaryService().entry('ja-n5-1');

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data?.entryId).toBe('ja-n5-1');
    expect(result.data?.headword).toBe('水');
    expect(result.data?.primaryZh).toBe('水');
  });

  it('still accepts an unwrapped entry payload', async () => {
    stubRuntime({ id: 'ja-n5-2', headword: '火', kana: 'ひ' });

    const result = await createLocalDictionaryService().entry('ja-n5-2');

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data?.headword).toBe('火');
  });
});
