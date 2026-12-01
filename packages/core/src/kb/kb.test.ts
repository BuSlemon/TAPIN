/* 知识库出题领域测试：verified-only、题型覆盖、确定性、选项合法性与总量裁剪。 */

import { describe, expect, it } from 'vitest';
import {
  buildQuestionsForItem,
  KB_MAX_PER_ITEM,
  KB_QUESTION_TYPES,
  kbHash,
  kbShuffle,
  selectQuestionsToKeep,
  validateQuestionOptions,
  type KbBuildContext,
  type KbItemLike,
  type KbQuestionDraft
} from './index';

function makeItem(overrides: Partial<KbItemLike> = {}): KbItemLike {
  return {
    id: 'item-1',
    type: 'vocab',
    lang: 'ja',
    status: 'verified',
    level: 'N5',
    payload: {
      spelling: '猫',
      reading: 'ねこ',
      pos: 'n',
      def: '猫',
      example: '猫が好きです。',
      exampleTranslation: '我喜欢猫。'
    },
    provenance: [
      {
        sourceId: 'src-1',
        title: '公开教材',
        url: 'https://example.com/cat',
        license: 'CC BY 4.0',
        excerpt: '猫が好きです。'
      }
    ],
    materialIds: ['mat-1'],
    createdAt: 10,
    updatedAt: 20,
    ...overrides
  };
}

const words = [
  { id: 'w1', lang: 'ja', spelling: '猫', pos: 'n', def: '猫' },
  { id: 'w2', lang: 'ja', spelling: '犬', pos: 'n', def: '狗' },
  { id: 'w3', lang: 'ja', spelling: '鳥', pos: 'n', def: '鸟' },
  { id: 'w4', lang: 'ja', spelling: '魚', pos: 'n', def: '鱼' }
];

const context: KbBuildContext = {
  words,
  grammar: [
    { id: 'g1', name: '〜は', meaning: '提示主题', formation: '名词 + は' },
    { id: 'g2', name: '〜を', meaning: '提示宾语', formation: '名词 + を' },
    { id: 'g3', name: '〜に', meaning: '提示时间', formation: '名词 + に' },
    { id: 'g4', name: '〜で', meaning: '提示地点', formation: '名词 + で' }
  ],
  expressions: [
    { id: 'e1', phrase: 'おはよう', meaning: '早上好' },
    { id: 'e2', phrase: 'こんにちは', meaning: '你好' },
    { id: 'e3', phrase: 'こんばんは', meaning: '晚上好' },
    { id: 'e4', phrase: 'おやすみ', meaning: '晚安' }
  ],
  readingAnswers: ['A', 'B', 'C', 'D']
};

function byType(questions: KbQuestionDraft[]): string[] {
  return questions.map((question) => question.type);
}

describe('buildQuestionsForItem', () => {
  it('只为 verified 条目出题', () => {
    expect(buildQuestionsForItem(makeItem({ status: 'pending' }), context)).toEqual([]);
    expect(buildQuestionsForItem(makeItem({ status: 'ai-assisted' }), context)).toEqual([]);
    expect(buildQuestionsForItem(makeItem({ status: 'deprecated' }), context)).toEqual([]);
  });

  it('词汇条目生成释义、词性、语境与拼写题', () => {
    const questions = buildQuestionsForItem(makeItem(), context);

    expect(byType(questions).sort()).toEqual(
      ['kb-context', 'kb-meaning', 'kb-pos', 'kb-spelling'].sort()
    );
    questions.forEach((question) => {
      expect(question.itemId).toBe('item-1');
      expect(question.reviewStatus).toBe('verified');
      expect(question.generatedByAI).toBe(false);
      expect(question.options.length).toBeGreaterThanOrEqual(3);
      expect(validateQuestionOptions(question.options, question.answer)).toBe(true);
    });
  });

  it('相同输入生成完全一致的题目（确定性）', () => {
    const first = buildQuestionsForItem(makeItem(), context);
    const second = buildQuestionsForItem(makeItem(), context);
    expect(second).toEqual(first);
  });

  it('题目携带真实来源信息，不伪造出处', () => {
    const question = buildQuestionsForItem(makeItem(), context)[0];
    expect(question.source.name).toBe('公开教材');
    expect(question.source.url).toBe('https://example.com/cat');
    expect(question.source.license).toBe('CC BY 4.0');
    expect(question.source.materialId).toBe('mat-1');
  });

  it('干扰项不足时不生成题目，而不是编造选项', () => {
    const thin: KbBuildContext = {
      words: [words[0], words[1]],
      grammar: [],
      expressions: [],
      readingAnswers: []
    };
    const item = makeItem({ payload: { spelling: '猿', def: '猿' } });
    expect(buildQuestionsForItem(item, thin)).toEqual([]);
  });

  it('语法条目生成名称、含义与接续题', () => {
    const item = makeItem({
      id: 'g1',
      type: 'grammar',
      payload: { name: '〜は', meaning: '提示主题', formation: '名词 + は' }
    });
    const questions = buildQuestionsForItem(item, context);

    expect(byType(questions).sort()).toEqual(
      ['kb-grammar-form', 'kb-grammar-meaning', 'kb-grammar-name'].sort()
    );
    questions.forEach((question) => {
      expect(validateQuestionOptions(question.options, question.answer)).toBe(true);
      expect(question.options).toContain(question.answer);
    });
  });

  it('表达条目生成场景含义题', () => {
    const item = makeItem({
      id: 'e1',
      type: 'expression',
      payload: { phrase: 'おはよう', meaning: '早上好', scene: '早晨问候' }
    });
    const questions = buildQuestionsForItem(item, context);

    expect(byType(questions)).toEqual(['kb-expression']);
    expect(questions[0].answer).toBe('早上好');
  });

  it('短文条目生成词语题与理解题', () => {
    const item = makeItem({
      id: 'r1',
      type: 'reading',
      payload: {
        title: '猫の話',
        excerpt: '猫が好きです。犬も好きです。',
        focusWords: ['猫'],
        questions: [
          { q: '短文中提到了哪种动物？', a: 'A', explanation: '开头提到猫。' },
          { q: '作者喜欢什么？', a: 'B' }
        ]
      }
    });
    const questions = buildQuestionsForItem(item, context);

    expect(byType(questions).sort()).toEqual(
      ['kb-reading-detail', 'kb-reading-detail', 'kb-reading-word'].sort()
    );
    questions.forEach((question) => {
      expect(validateQuestionOptions(question.options, question.answer)).toBe(true);
    });
  });

  it('未知类型返回空数组', () => {
    expect(buildQuestionsForItem(makeItem({ type: 'unknown' }), context)).toEqual([]);
  });

  it('单条题目数量不超过上限', () => {
    const details = Array.from({ length: 20 }, (_, index) => ({
      q: `问题 ${index}`,
      a: 'A'
    }));
    const item = makeItem({
      id: 'r2',
      type: 'reading',
      payload: { excerpt: '猫が好きです。', questions: details }
    });
    const questions = buildQuestionsForItem(item, context);
    expect(questions.length).toBe(KB_MAX_PER_ITEM);
  });
});

describe('题目题型与工具函数', () => {
  it('登记 11 种题型', () => {
    expect(KB_QUESTION_TYPES).toHaveLength(11);
    expect(new Set(KB_QUESTION_TYPES).size).toBe(11);
  });

  it('hash 稳定且洗牌不修改输入', () => {
    expect(kbHash('知识库')).toBe(kbHash('知识库'));
    const source = [1, 2, 3, 4, 5];
    const shuffled = kbShuffle(source, 'seed');
    expect(source).toEqual([1, 2, 3, 4, 5]);
    expect(shuffled.slice().sort()).toEqual([1, 2, 3, 4, 5]);
    expect(kbShuffle(source, 'seed')).toEqual(shuffled);
  });

  it('validateQuestionOptions 拒绝重复、少量与缺失答案的选项', () => {
    expect(validateQuestionOptions(['A', 'B', 'C'], 'A')).toBe(true);
    expect(validateQuestionOptions(['A', 'A', 'B'], 'A')).toBe(false);
    expect(validateQuestionOptions(['A', 'B'], 'A')).toBe(false);
    expect(validateQuestionOptions(['A', 'B', 'C'], 'D')).toBe(false);
  });
});

describe('selectQuestionsToKeep', () => {
  it('优先保留已验证题目，再按生成时间倒序', () => {
    const keep = selectQuestionsToKeep(
      [
        { id: 'a', reviewStatus: 'ai-assisted', createdAt: 500 },
        { id: 'b', reviewStatus: 'verified', createdAt: 100 },
        { id: 'c', reviewStatus: 'verified', createdAt: 300 },
        { id: 'd', reviewStatus: 'ai-assisted', createdAt: 900 }
      ],
      2
    );
    expect(keep.map((entry) => entry.id)).toEqual(['c', 'b']);
  });

  it('默认上限为 400', () => {
    const questions = Array.from({ length: 450 }, (_, index) => ({
      id: `q-${index}`,
      reviewStatus: 'verified',
      createdAt: index
    }));
    expect(selectQuestionsToKeep(questions).length).toBe(400);
  });
});
