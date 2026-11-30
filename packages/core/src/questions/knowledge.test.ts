/* 站内近义知识索引：只读合并、去重与异常数据容错。 */

import { describe, expect, it } from 'vitest';
import { EMPTY_QUESTION_KNOWLEDGE, createQuestionKnowledge, type SynonymGroup } from './index';

const GROUPS: SynonymGroup[] = [
  {
    id: 'ja-look',
    lang: 'ja',
    head: '看',
    level: 'N3',
    words: [
      { w: '見る', core: '看' },
      { w: '眺める', core: '眺望' },
      { w: '睨む', core: '瞪' }
    ],
    contrasts: [{ a: '見る', b: '睨む' }],
    examples: [
      { text: '海を眺める。', trans: '眺望大海。', focus: '眺める' },
      { text: '毎日見る。', trans: '每天看。' },
      { text: '欠けている例文' },
      { text: '見ると睨むは違う。', trans: '看和瞪不一样。' }
    ]
  },
  {
    id: 'en-look',
    lang: 'en',
    head: 'look',
    level: 'B1',
    words: [{ w: 'look' }, { w: 'watch' }],
    examples: [{ text: 'Watch the game.', trans: '观看比赛。', focus: 'watch' }]
  }
];

describe('createQuestionKnowledge', () => {
  const knowledge = createQuestionKnowledge(GROUPS);

  it('把同组其他词索引为易混词，但不直接当作同义词', () => {
    expect(knowledge.confusables('ja', '見る')).toEqual(['眺める', '睨む']);
    /* 同组可能包含自他动词等需要辨析的词，不能据此生成近义题。 */
    expect('synonyms' in knowledge).toBe(false);
  });

  it('逐词分配带译文的例句，并忽略缺译文的条目', () => {
    expect(knowledge.examples('ja', '眺める')).toEqual([
      { text: '海を眺める。', trans: '眺望大海。' }
    ]);
    expect(knowledge.examples('ja', '見る').map((item) => item.text)).toEqual([
      '毎日見る。',
      '見ると睨むは違う。'
    ]);
    expect(knowledge.examples('en', 'watch')).toEqual([
      { text: 'Watch the game.', trans: '观看比赛。' }
    ]);
  });

  it('保留分组等级并按语言与词形归一化查找', () => {
    expect(knowledge.levelOf('ja', '見る')).toBe('N3');
    expect(knowledge.levelOf('ja', ' 見る ')).toBe('N3');
    expect(knowledge.levelOf('en', 'LOOK')).toBe('B1');
    expect(knowledge.levelOf('ja', '知らない')).toBe('');
  });

  it('限制例句数量，避免单题重复堆叠', () => {
    expect(knowledge.examples('ja', '見る', 1)).toHaveLength(1);
    expect(knowledge.examples('ja', '見る', 99)).toHaveLength(2);
  });

  it('跳过无效分组且在没有数据时返回空索引', () => {
    const invalid = createQuestionKnowledge([
      null as unknown as SynonymGroup,
      { lang: 'fr', words: [{ w: 'a' }, { w: 'b' }] },
      { lang: 'ja', words: [{ w: 'だけ' }] },
      { lang: 'ja', words: [] }
    ]);
    expect(invalid.confusables('ja', 'だけ')).toEqual([]);
    expect(invalid.examples('ja', 'だけ')).toEqual([]);
    expect(EMPTY_QUESTION_KNOWLEDGE.confusables('ja', '見る')).toEqual([]);
    expect(createQuestionKnowledge(null).confusables('en', 'look')).toEqual([]);
  });

  it('同一词出现在多个分组时合并易混关系且不重复', () => {
    const merged = createQuestionKnowledge([
      { lang: 'ja', words: [{ w: '見る' }, { w: '眺める' }] },
      { lang: 'ja', words: [{ w: '見る' }, { w: '眺める' }, { w: '読む' }] }
    ]);
    expect(merged.confusables('ja', '見る')).toEqual(['眺める', '読む']);
  });
});
