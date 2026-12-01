/* U-04 推荐引擎单元测试：六维上下文、学习量拆分、候选挑选与提案清单。
 * 数据全部由测试注入，不访问 Dexie / 旧运行时。
 */

import { describe, expect, it } from 'vitest';
import {
  buildRecommendContext,
  buildRecommendDeck,
  buildRecommendModel,
  forecast,
  missingTopics,
  pickFromModel,
  preferredTopic,
  recommendMain,
  splitFor,
  topics,
  type RecommendProgress,
  type RecommendSource,
  type RecommendWord
} from './recommend';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;

const WORDS: RecommendWord[] = [
  {
    id: 'a',
    spelling: 'あいまい',
    level: 'N2',
    dicts: ['d1'],
    example: { text: '曖昧な表現' },
    synonyms: ['ぼんやり']
  },
  { id: 'b', spelling: 'あきらか', level: 'N2', dicts: ['d1'], example: { text: '明らかな違い' } },
  { id: 'c', spelling: 'いらい', level: 'N2', dicts: ['d1'] },
  { id: 'd', spelling: 'うんめい', level: 'N2', dicts: ['d1'], antonyms: ['偶然'] },
  { id: 'e', spelling: 'えいきょう', level: 'N2', dicts: ['d1'] },
  { id: 'f', spelling: 'おうえん', level: 'N2', dicts: ['d1'] },
  { id: 't1', spelling: 'たべる', level: 'N5', dicts: ['t1'] },
  { id: 't2', spelling: 'のむ', level: 'N5', dicts: ['t1'] },
  { id: 'k1', spelling: 'かんがえる', level: 'N3', dicts: ['kb1'] },
  { id: 'k2', spelling: 'つたえる', level: 'N3', dicts: ['kb1'] }
];

const PROGRESS: RecommendProgress[] = [
  {
    wordId: 'a',
    lang: 'ja',
    state: 'learning',
    mastery: 30,
    formalWrong: 2,
    dueAt: NOW - 2 * DAY,
    lastStudiedAt: NOW - 10 * DAY
  },
  { wordId: 'b', lang: 'ja', state: 'learning', mastery: 60, formalWrong: 0, dueAt: NOW + 3 * DAY },
  {
    wordId: 'c',
    lang: 'ja',
    state: 'learning',
    mastery: 90,
    formalWrong: 1,
    dueAt: NOW - 10 * DAY
  },
  { wordId: 't1', lang: 'ja', state: 'learning', mastery: 40, dueAt: NOW - DAY }
];

function makeSource(overrides: Partial<RecommendSource> = {}): RecommendSource {
  const byId = new Map(WORDS.map((word) => [word.id, word]));
  const byWord = new Map(PROGRESS.map((item) => [item.wordId, item]));
  const dicts = [
    { id: 'd1', name: 'JLPT N2', lang: 'ja', kind: '核心' },
    { id: 't1', name: '日常专题', lang: 'ja', kind: '专题' }
  ];
  return {
    lang: 'ja',
    now: NOW,
    mood: '',
    plan: { dictId: 'd1' },
    progress: PROGRESS,
    events: [],
    sessions: [],
    interest: {},
    freeStats: {},
    recLog: [],
    dicts,
    wordOf: (id) => byId.get(id) ?? null,
    wordsOfDict: (dictId) => WORDS.filter((word) => (word.dicts || []).includes(dictId)),
    progOf: (wordId) => byWord.get(wordId) ?? null,
    dictOf: (dictId) => dicts.find((dict) => dict.id === dictId) ?? null,
    ttsAvailable: true,
    ...overrides
  };
}

describe('buildRecommendContext', () => {
  it('按真实进度统计已学、到期、逾期、错词与例句覆盖', () => {
    const ctx = buildRecommendContext(makeSource());
    expect(ctx.memory.learned).toBe(4);
    expect(ctx.memory.due).toBe(3);
    expect(ctx.memory.overdue).toBe(2);
    expect(ctx.memory.wrongCount).toBe(2);
    expect(ctx.memory.scene).toBe(2);
    expect(ctx.memory.newAvailable).toBe(3);
    expect(ctx.ability.levels).toEqual({ N2: 3, N5: 1 });
  });

  it('没有学习事件时正确率与习惯为空，不用假数据填充', () => {
    const ctx = buildRecommendContext(makeSource());
    expect(ctx.recent.acc).toBeNull();
    expect(ctx.recent.answered).toBe(0);
    expect(ctx.recent.typical).toBe(0);
    expect(ctx.recent.dailyTypical).toBe(0);
    expect(ctx.recent.maxCombo).toBe(0);
  });
});

describe('splitFor', () => {
  it('按状态拆分并遵守可用量回填', () => {
    const ctx = buildRecommendContext(makeSource());
    expect(splitFor(ctx, 'good', 8)).toEqual({ n: 3, r: 3, w: 2 });
    /* 复习优先用满已学词，再按 复习→新词→错词 回填，不超出真实可用量。 */
    expect(splitFor(ctx, 'review', 8)).toEqual({ n: 2, r: 4, w: 2 });
    expect(splitFor(ctx, 'new', 8)).toEqual({ n: 3, r: 4, w: 1 });
  });
});

describe('forecast', () => {
  it('冷启动给出少量可完成的目标与真实依据', () => {
    const result = forecast(makeSource());
    expect(result.total).toBe(8);
    expect(result.newCount).toBe(3);
    expect(result.reviewCount).toBe(3);
    expect(result.wrongCount).toBe(2);
    expect(result.base).toBe(8);
    expect(result.basis[0]).toBe('还没有固定习惯，先从少量开始');
  });

  it('轻松状态降低总量，挑战状态提高总量', () => {
    const light = forecast(makeSource(), 'light');
    const challenge = forecast(makeSource(), 'challenge');
    expect(light.total).toBeLessThan(challenge.total);
  });
});

describe('pickFromModel', () => {
  it('只复习时不混入新词，并遵守排除列表', () => {
    const source = makeSource();
    const model = buildRecommendModel(source);

    const picked = pickFromModel(model, { mix: 'review', count: 2 });
    expect(picked.comp.new).toBe(0);
    expect(picked.items.every((item) => item.kind === 'review')).toBe(true);

    const excluded = pickFromModel(model, {
      mix: 'review',
      count: 4,
      exclude: { a: 1 }
    });
    expect(excluded.items.some((item) => item.wordId === 'a')).toBe(false);
  });
});

describe('buildRecommendDeck', () => {
  it('无外部知识库时给出真实提案与唯一主推荐', () => {
    const deck = buildRecommendDeck(makeSource());
    const ids = deck.all.map((item) => item.id);
    expect(deck.primary).not.toBeNull();
    expect(deck.alternates.length).toBeLessThanOrEqual(5);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        'easy',
        'consolidate',
        'forgetting',
        'wrong',
        'new',
        'challenge',
        'listening',
        'spelling',
        'relation',
        'scene',
        'topic',
        'mixed',
        'random',
        'extreme',
        'explore'
      ])
    );
    expect(ids).not.toContain('kb-syn');
    expect(ids).not.toContain('kb-quiz');
  });

  it('注入知识库来源时追加可选提案，不改变每日目标', () => {
    const deck = buildRecommendDeck(
      makeSource({
        syn: { id: 'syn-1', title: '近义词辨析', note: '近义用法', count: 6 },
        kbQuiz: { count: 3, label: '基础' },
        kb: { count: 2, dictId: 'kb1', dictName: '开放语料' }
      })
    );
    const ids = deck.all.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(['kb-new', 'kb-syn', 'kb-quiz']));
    expect(deck.forecast.total).toBe(8);
  });

  it('recommendMain 与 deck 的主推荐、替代方案一致', () => {
    const source = makeSource();
    const deck = buildRecommendDeck(source);
    const main = recommendMain(source);
    expect(main.primary).toEqual(deck.primary);
    expect(main.alternates).toEqual(deck.alternates);
    expect(main.forecast).toEqual(deck.forecast);
  });
});

describe('主题推荐', () => {
  it('列出专题词表的真实新词与已学词数量', () => {
    const source = makeSource();
    const list = topics(source);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('t1');
    expect(list[0].newCount).toBe(1);
    expect(list[0].reviewCount).toBe(1);
    expect(list[0].total).toBe(2);
    expect(preferredTopic(source)?.id).toBe('t1');
  });

  it('缺失主题按语言如实返回', () => {
    expect(missingTopics('ja')).toEqual(['娱乐', '文化']);
    expect(missingTopics('en')).toContain('学术');
  });
});
