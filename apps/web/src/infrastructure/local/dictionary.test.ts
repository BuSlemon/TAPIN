import { describe, expect, it } from 'vitest';
import { toEntry } from './dictionary';

describe('辞书词条适配器', () => {
  it('把旧引擎的单数 example、trans 译文与 raw 释义归一化为契约字段', () => {
    const entry = toEntry({
      entryId: 'ja-1',
      lang: 'ja',
      headword: '正門',
      kana: 'せいもん',
      levels: ['N4'],
      senses: [
        {
          pos: '名词',
          raw: '正門',
          defZh: '正门',
          defEn: 'front gate',
          examples: [{ text: '正門で待ちます。', trans: '在正门等。' }]
        },
        { pos: '名词', defZh: '主入口' }
      ],
      example: { text: '正門は閉まっています。', trans: '正门关着。' },
      collocations: ['正門前']
    });

    expect(entry.lemma).toBe('正門');
    expect(entry.senses).toHaveLength(2);
    expect(entry.senses[0]).toMatchObject({
      senseId: 'ja-1#s1',
      pos: '名词',
      def: '正門',
      defZh: '正门',
      defEn: 'front gate'
    });
    expect(entry.senses[0].examples?.[0]).toEqual({ text: '正門で待ちます。', translation: '在正门等。', lang: undefined });
    expect(entry.senses[1].senseId).toBe('ja-1#s2');
    expect(entry.example).toEqual({ text: '正門は閉まっています。', translation: '正门关着。', lang: undefined });
    expect(entry.examples?.map((item) => item.text)).toEqual(['正門は閉まっています。']);
    expect(entry.collocations).toEqual(['正門前']);
  });

  it('单数与复数例句合并去重，并兼容 translation 键名', () => {
    const entry = toEntry({
      entryId: 'en-1',
      lang: 'en',
      headword: 'gate',
      senses: [],
      example: { text: 'The gate is open.', trans: '门开着。' },
      examples: [
        { text: 'The gate is open.', translation: '门开着。' },
        { text: 'Meet me at the gate.', translation: '在门口见我。' }
      ]
    });

    expect(entry.examples?.map((item) => item.text)).toEqual([
      'The gate is open.',
      'Meet me at the gate.'
    ]);
    expect(entry.examples?.[0].translation).toBe('门开着。');
  });
});
