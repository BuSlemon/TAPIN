/* 本地复习闭环集成测试。
 * 使用 fake-indexeddb 运行真实 Dexie 事务；题型 / 评级 / 调度 / 结算全部走真实域层实现。
 * 旧运行时的 Grade / SRS 只保留“若被调用即失败”的守卫，证明新适配器不再依赖旧引擎。
 */

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, type ApiResponse } from '../../shared/api';
import type { AiDistractorRequest, AiService } from '../../application/contracts/ai';
import type { ReviewSettlementView } from '../../application/contracts/review';
import type { LegacyWF, LegacyWord } from '../legacy/types';
import { createProgress } from '@tapin/core/review/progress-policy';
import { clearAllTables, getTapinDatabase } from './db/database';
import { ensureLocalDatabase, invalidateMigrationCache } from './db/ready';
import { setState, STATE_KEYS } from './db/state-repository';
import { createLocalReviewService } from './review';
import { createLocalNotesService } from './notes';

const WORDS: LegacyWord[] = [
  {
    id: 'ja-n5-1',
    lang: 'ja',
    spelling: '水',
    kana: 'みず',
    romaji: 'mizu',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '水' }]
  },
  {
    id: 'ja-n5-2',
    lang: 'ja',
    spelling: '火',
    kana: 'ひ',
    romaji: 'hi',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '火' }]
  },
  {
    id: 'ja-n5-3',
    lang: 'ja',
    spelling: '山',
    kana: 'やま',
    romaji: 'yama',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '山' }]
  },
  {
    id: 'ja-n5-4',
    lang: 'ja',
    spelling: '川',
    kana: 'かわ',
    romaji: 'kawa',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '河' }]
  }
];

function legacyGuard(name: string): never {
  throw new Error(`旧运行时 ${name} 不应再被调用`);
}

function makeWF(): LegacyWF {
  const byId = new Map(WORDS.map((word) => [word.id, word]));
  return {
    Store: {
      boot: () => undefined,
      db: () => ({ schemaVersion: 2, activeLang: 'ja' }),
      allWords: () => WORDS,
      wordsOfDict: (dictId: string) => (dictId === 'jlpt-n5' ? WORDS : []),
      wordsOfLang: (lang: string) => WORDS.filter((word) => word.lang === lang),
      word: (id: string) => byId.get(id) ?? null,
      dict: () => null,
      plan: () => null,
      settings: () => ({}),
      patchSettings: () => ({}),
      stats: () => ({}),
      flush: () => undefined,
      exportData: () => ({}),
      importData: (raw: unknown) => raw,
      resetData: () => undefined
    },
    Dict: {
      init: () => ({ success: true }),
      search: () => ({ success: true, data: { results: [] } }),
      suggest: () => ({ success: true, data: { items: [] } }),
      entry: () => ({ success: true, data: null }),
      stats: () => ({ success: true }),
      health: () => ({ success: true })
    },
    Grade: {
      THRESHOLDS: [],
      HINT_FACTOR: 0,
      gradeFor: () => legacyGuard('Grade.gradeFor'),
      toneFor: () => legacyGuard('Grade.toneFor'),
      compute: () => legacyGuard('Grade.compute'),
      extraEligible: () => legacyGuard('Grade.extraEligible')
    },
    SRS: {
      reviewWeight: () => legacyGuard('SRS.reviewWeight'),
      schedule: () => legacyGuard('SRS.schedule'),
      dueCount: () => legacyGuard('SRS.dueCount')
    },
    DICTS: [{ id: 'jlpt-n5', lang: 'ja' }]
    /* 复习适配器只消费词表与词条；其余成员用守卫占位即可。 */
  } as unknown as LegacyWF;
}

/** 在基础词表上挂一份站内近义辨析数据，验证知识库只读接入。 */
function makeKnowledgeWF(): LegacyWF {
  const wf = makeWF();
  wf.KB_SYNONYMS = [
    {
      id: 'kb-water',
      lang: 'ja',
      level: 'N5',
      words: [{ w: '水' }, { w: '火' }],
      examples: [{ text: '毎日水を飲む。', trans: '每天喝水。', focus: '水' }],
      contrasts: [{ a: '水', b: '火' }]
    }
  ];
  return wf;
}

function fakeAi(suggestDistractors: AiService['suggestDistractors']): AiService {
  return { suggestDistractors } as unknown as AiService;
}

interface RawQuestion {
  inputMode?: string | null;
  answerId?: string;
  answerText?: string;
  accept?: string[];
  options?: Array<{ id: string; text: string }>;
}

async function rawQuestion(sessionId: string, index: number): Promise<RawQuestion> {
  const session = await getTapinDatabase().sessions.get(sessionId);
  if (!session) throw new Error(`会话 ${sessionId} 不存在`);
  return session.items[index].question as unknown as RawQuestion;
}

async function pickAnswer(sessionId: string, index: number, correct: boolean) {
  const question = await rawQuestion(sessionId, index);
  if (question.inputMode === 'text') {
    const accept = question.accept || [];
    const answer = correct ? accept[0] || question.answerText || '' : '__wrong__';
    return { text: answer };
  }
  const optionId = correct
    ? String(question.answerId)
    : String((question.options || []).find((option) => option.id !== question.answerId)?.id);
  return { optionId };
}

function dataOf<T>(response: ApiResponse<T>): T {
  if (!response.success) throw new Error(`${response.error.code}: ${response.error.message}`);
  return response.data;
}

async function rawExtraQuestion(settlementId: string): Promise<RawQuestion> {
  const settlement = await getTapinDatabase().settlements.get(settlementId);
  const extra = settlement?.extra as { question?: RawQuestion } | undefined;
  if (!extra?.question) throw new Error(`结算 ${settlementId} 没有追加题`);
  return extra.question;
}

async function answerExtra(settlementId: string, correct: boolean) {
  const question = await rawExtraQuestion(settlementId);
  if (question.inputMode === 'text') {
    const accept = question.accept || [];
    return { text: correct ? accept[0] || question.answerText || '' : '__wrong__' };
  }
  const optionId = correct
    ? String(question.answerId)
    : String((question.options || []).find((option) => option.id !== question.answerId)?.id);
  return { optionId };
}

/** 完成一组全对的新词会话，得到满分（可进入 EXTRA）的结算。 */
async function completePerfectNewSession() {
  const service = createLocalReviewService();
  const started = dataOf(await service.start('ja', { mode: 'new', limit: 2 }));
  let settlement: ReviewSettlementView | null = null;
  for (let index = 0; index < started.session.items.length; index += 1) {
    const result = dataOf(
      await service.answer(started.session.id, index, {
        ...(await pickAnswer(started.session.id, index, true)),
        timeMs: 400
      })
    );
    settlement = result.settlement;
  }
  if (!settlement) throw new Error('期望全对会话自动结算');
  return { service, started, settlement };
}

beforeEach(async () => {
  vi.stubGlobal('window', { WF: makeWF() });
  const db = getTapinDatabase();
  await db.open();
  await clearAllTables(db);
  invalidateMigrationCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('本地复习服务', () => {
  it('新词模式：列表 → 开始 → 断点续答 → 全部答对自动结算', async () => {
    const service = createLocalReviewService();

    const list = dataOf(await service.list('ja', 'new'));
    expect(list.stats.newAvailable).toBe(4);
    expect(list.stats.learned).toBe(0);
    expect(list.words).toHaveLength(4);
    expect(list.words[0].primaryZh).toBe('水');

    const started = dataOf(await service.start('ja', { mode: 'new', limit: 2 }));
    expect(started.resumed).toBe(false);
    expect(started.session.kind).toBe('new');
    expect(started.session.items).toHaveLength(2);
    for (const item of started.session.items) {
      /* 新词保持每词单题，题型可能命中翻译输入题。 */
      if (item.question.mode === 'input') {
        expect(item.question.options).toHaveLength(0);
      } else {
        expect(item.question.options).toHaveLength(4);
      }
    }

    const resumed = dataOf(await service.start('ja', { mode: 'new', limit: 2 }));
    expect(resumed.resumed).toBe(true);
    expect(resumed.session.id).toBe(started.session.id);

    const first = dataOf(
      await service.answer(started.session.id, 0, {
        ...(await pickAnswer(started.session.id, 0, true)),
        timeMs: 1500
      })
    );
    expect(first.correct).toBe(true);
    expect(first.masteryBefore).toBe(0);
    expect(first.masteryAfter).toBe(18);
    expect(first.expGained).toBe(12);
    expect(first.finished).toBe(false);

    const second = dataOf(
      await service.answer(started.session.id, 1, {
        ...(await pickAnswer(started.session.id, 1, true)),
        timeMs: 900
      })
    );
    expect(second.correct).toBe(true);
    expect(second.correctAnswer).toBe((await rawQuestion(started.session.id, 1)).answerText);
    expect(second.finished).toBe(true);
    expect(second.settlement).not.toBeNull();
    expect(second.settlement?.grade).toBe('SSS');
    expect(second.settlement?.fullCombo).toBe(true);
    expect(second.settlement?.expGained).toBe(170);

    const db = getTapinDatabase();
    expect(await db.progress.count()).toBe(2);
    expect(await db.events.count()).toBe(2);
    expect(await db.settlements.count()).toBe(1);
    expect(await db.progress.get(started.session.items[0].wordId)).toMatchObject({
      state: 'learning',
      mastery: 18,
      formalAttempts: 1,
      formalCorrect: 1
    });
    expect((await db.state.get('exp'))?.value).toEqual({ ja: 194 });

    expect(dataOf(await service.active('ja'))).toBeNull();

    const learned = dataOf(await service.list('ja', 'new'));
    expect(learned.stats.learned).toBe(2);
    expect(learned.stats.newAvailable).toBe(2);

    const history = dataOf(await service.history('ja'));
    expect(history).toHaveLength(1);
    expect(history[0].totalCount).toBe(2);
    expect(history[0].fullCombo).toBe(true);
  });

  it('答错与跳过按真实规则记录，提前结束只结算已答题', async () => {
    const service = createLocalReviewService();
    const started = dataOf(await service.start('ja', { mode: 'new', limit: 3 }));
    expect(started.session.items).toHaveLength(3);

    const wrongPick = await pickAnswer(started.session.id, 0, false);
    const wrongRaw = await rawQuestion(started.session.id, 0);
    const wrongAnswerText =
      wrongRaw.inputMode === 'text'
        ? wrongPick.text
        : wrongRaw.options?.find((option) => option.id === wrongPick.optionId)?.text;
    const wrong = dataOf(
      await service.answer(started.session.id, 0, {
        ...wrongPick,
        hintUsed: true,
        timeMs: 500
      })
    );
    expect(wrong.correct).toBe(false);
    expect(wrong.masteryAfter).toBe(0);
    expect(wrong.expGained).toBe(3);
    expect(wrong.combo).toBe(0);
    expect(wrong.session.items[0].answerText).toBe(wrongAnswerText);

    const skipped = dataOf(await service.answer(started.session.id, 1, { skipped: true }));
    expect(skipped.skipped).toBe(true);
    expect(skipped.expGained).toBe(0);
    expect(skipped.session.items[1].answerText).toBe('跳过');

    const duplicate = await service.answer(started.session.id, 0, { skipped: true });
    expect(duplicate.success).toBe(false);

    const finished = dataOf(await service.finish(started.session.id));
    expect(finished.finishedAt).not.toBeNull();
    expect(finished.items).toHaveLength(2);
    expect(finished.settlement?.totalCount).toBe(2);
    expect(finished.settlement?.correctCount).toBe(0);
    expect(finished.settlement?.wrongCount).toBe(1);
    expect(finished.settlement?.skipped).toBe(1);

    const db = getTapinDatabase();
    expect(await db.progress.count()).toBe(2);
    expect(await db.settlements.count()).toBe(1);
  });

  it('笔记队列模式：仅复习队列词条，答完自动清空且普通模式不误删', async () => {
    const review = createLocalReviewService();
    const notes = createLocalNotesService();
    dataOf(await notes.enqueue('ja-n5-1', 'ja'));
    dataOf(await notes.enqueue('ja-n5-2', 'ja'));

    const list = dataOf(await review.list('ja', 'queue'));
    expect(list.stats.queue).toBe(2);
    expect(list.words.map((word) => word.wordId).sort()).toEqual(['ja-n5-1', 'ja-n5-2']);

    const started = dataOf(await review.start('ja', { mode: 'queue', limit: 2 }));
    expect(started.session.kind).toBe('review');
    /* 复习每个关键单词最多 3 种不同题型各学一次。 */
    const wordIds = started.session.items.map((item) => item.wordId);
    expect([...new Set(wordIds)].sort()).toEqual(['ja-n5-1', 'ja-n5-2']);
    for (const wordId of ['ja-n5-1', 'ja-n5-2']) {
      const types = started.session.items
        .filter((item) => item.wordId === wordId)
        .map((item) => item.question.type);
      expect(types.length).toBeGreaterThan(0);
      expect(types.length).toBeLessThanOrEqual(3);
      expect(new Set(types).size).toBe(types.length);
    }

    for (let index = 0; index < started.session.items.length; index += 1) {
      dataOf(
        await review.answer(started.session.id, index, {
          ...(await pickAnswer(started.session.id, index, true)),
          timeMs: 1200
        })
      );
    }

    expect(await getTapinDatabase().studyQueue.count()).toBe(0);
    expect(dataOf(await notes.queue())).toEqual([]);

    dataOf(await notes.enqueue('ja-n5-3', 'ja'));
    const normal = dataOf(await review.start('ja', { mode: 'new', limit: 1 }));
    expect(normal.session.kind).toBe('new');
    dataOf(
      await review.answer(normal.session.id, 0, {
        ...(await pickAnswer(normal.session.id, 0, true)),
        timeMs: 800
      })
    );
    dataOf(await review.finish(normal.session.id));
    expect(await getTapinDatabase().studyQueue.count()).toBe(1);
  });

  it('复习题量按掌握度分配：熟练词少考，薄弱词多角度', async () => {
    await ensureLocalDatabase();
    const db = getTapinDatabase();
    const notes = createLocalNotesService();
    dataOf(await notes.enqueue('ja-n5-1', 'ja'));
    dataOf(await notes.enqueue('ja-n5-2', 'ja'));

    const strong = createProgress('ja-n5-1', 'ja');
    strong.state = 'mastered';
    strong.mastery = 92;
    strong.streak = 3;
    strong.wrongStreak = 0;
    strong.formalWrong = 0;
    await db.progress.put(strong);

    const weak = createProgress('ja-n5-2', 'ja');
    weak.state = 'learning';
    weak.mastery = 30;
    weak.streak = 0;
    weak.wrongStreak = 2;
    weak.formalWrong = 1;
    weak.wrongTypes = { reverse: 3 };
    await db.progress.put(weak);

    const started = dataOf(await createLocalReviewService().start('ja', { mode: 'queue', limit: 2 }));
    const strongItems = started.session.items.filter((item) => item.wordId === 'ja-n5-1');
    const weakItems = started.session.items.filter((item) => item.wordId === 'ja-n5-2');

    expect(strongItems).toHaveLength(1);
    expect(weakItems).toHaveLength(3);
    expect(weakItems[0].question.type).toBe('reverse');
    expect(new Set(weakItems.map((item) => item.question.type)).size).toBe(3);
    const questionIds = started.session.items.map((item) => item.question.id);
    expect(new Set(questionIds).size).toBe(questionIds.length);
  });

  it('站内知识库例句进入复习题目，生成带译文的填空题', async () => {
    vi.stubGlobal('window', { WF: makeKnowledgeWF() });
    const notes = createLocalNotesService();
    dataOf(await notes.enqueue('ja-n5-1', 'ja'));
    dataOf(await notes.enqueue('ja-n5-2', 'ja'));

    const started = dataOf(
      await createLocalReviewService().start('ja', { mode: 'queue', limit: 2 })
    );
    const water = started.session.items.filter((item) => item.wordId === 'ja-n5-1');
    expect(water.length).toBeGreaterThan(0);
    /* 词条本身没有例句时，题目改用知识库中带译文的辨析例句。 */
    expect(water.every((item) => item.question.exampleText === '毎日水を飲む。')).toBe(true);

    const cloze = water.find((item) => item.question.type === 'cloze');
    expect(cloze).toBeTruthy();
    expect(cloze?.question.prompt).toBe('毎日＿＿＿＿を飲む。');
    expect(cloze?.question.hint).toContain('每天喝水');
    expect(cloze?.question.options).toHaveLength(4);
  });

  it('智能辅助出题只后台预取中文释义干扰项，不阻塞会话创建', async () => {
    const suggest = vi.fn(async (request: AiDistractorRequest) =>
      ok('ai', {
        lang: request.lang,
        spelling: request.spelling,
        provider: 'test',
        model: 'test-model',
        distractors: ['河水', '湖面', '海洋'],
        cached: false
      })
    );
    const service = createLocalReviewService({ ai: fakeAi(suggest) });

    const started = dataOf(await service.start('ja', { mode: 'new', limit: 2 }));
    expect(started.session.items.length).toBeGreaterThan(0);

    await vi.waitFor(() => expect(suggest).toHaveBeenCalledTimes(2));
    const request = suggest.mock.calls[0][0] as AiDistractorRequest;
    expect(request.lang).toBe('ja');
    expect(['水', '火']).toContain(request.spelling);
    expect(request.definition).toMatch(/[\u4e00-\u9fff]/);
    expect(request.definition).not.toMatch(/[\u3041-\u30ff]/);
  });

  it('AI 未配置时静默回退本地题库，并在退避期内不再请求', async () => {
    const suggest = vi.fn(async () => fail('ai', 'AI_NOT_CONFIGURED', '未配置 AI'));
    const service = createLocalReviewService({ ai: fakeAi(suggest) });

    const started = dataOf(await service.start('ja', { mode: 'new', limit: 2 }));
    expect(started.session.items.length).toBeGreaterThan(0);
    await vi.waitFor(() => expect(suggest).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const list = dataOf(await service.list('ja', 'new'));
    expect(list.words).toHaveLength(4);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(suggest).toHaveBeenCalledTimes(2);
  });

  it('非法语言返回明确错误码', async () => {
    const service = createLocalReviewService();
    const response = await service.list('zh', 'new');

    expect(response.success).toBe(false);
    if (response.success) return;
    expect(response.error.code).toBe('REVIEW_INVALID_LANG');
  });

  it('满分新词结算进入 EXTRA：答对后突破 101% 并记录成长', async () => {
    const { service, started, settlement } = await completePerfectNewSession();

    expect(settlement.score).toBe(100);
    expect(settlement.grade).toBe('SSS');
    expect(settlement.extraEligible).toBe(true);
    expect(settlement.extraStatus).toBe('available');

    const prepared = dataOf(await service.prepareExtra(settlement.id));
    expect(prepared.status).toBe('ready');
    expect(prepared.settled).toBe(false);
    expect(prepared.question.audio).toBe(false);
    expect(prepared.question.mode === 'choice' ? prepared.question.options.length > 1 : true).toBe(true);
    expect(started.session.items.map((item) => item.wordId)).not.toContain(prepared.wordId);
    expect(prepared.difficulty).toBe('N5');

    const repeated = dataOf(await service.prepareExtra(settlement.id));
    expect(repeated.wordId).toBe(prepared.wordId);
    expect(repeated.question.id).toBe(prepared.question.id);

    const submitted = dataOf(
      await service.submitExtra(settlement.id, {
        ...(await answerExtra(settlement.id, true)),
        timeMs: 800
      })
    );
    expect(submitted.status).toBe('success');
    expect(submitted.correct).toBe(true);
    expect(submitted.bonus).toBe(1);
    expect(submitted.finalScore).toBe(101);
    expect(submitted.finalGrade).toBe('SSS+');
    expect(submitted.expGained).toBe(60);
    expect(submitted.settlement.extraStatus).toBe('success');
    expect(submitted.settlement.extraBonus).toBe(1);

    const db = getTapinDatabase();
    expect(await db.progress.get(prepared.wordId)).toMatchObject({ mastery: 3, extraSeen: true });
    const extraEvents = (await db.events.toArray()).filter((event) => event.type === 'extra');
    expect(extraEvents).toHaveLength(1);
    expect(extraEvents[0]).toMatchObject({
      kind: 'extra',
      correct: true,
      source: 'extra_challenge',
      masteryBefore: 0,
      masteryAfter: 3
    });

    const duplicate = await service.submitExtra(settlement.id, { skipped: true });
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.code).toBe('EXTRA_ALREADY_SETTLED');

    const history = dataOf(await service.history('ja'));
    expect(history[0]).toMatchObject({ score: 101, grade: 'SSS+', extraStatus: 'success' });
  });

  it('EXTRA 答错保留正式成绩，不发放追加奖励', async () => {
    const { service, settlement } = await completePerfectNewSession();
    const prepared = dataOf(await service.prepareExtra(settlement.id));

    const submitted = dataOf(
      await service.submitExtra(settlement.id, await answerExtra(settlement.id, false))
    );
    expect(submitted.status).toBe('failed');
    expect(submitted.correct).toBe(false);
    expect(submitted.bonus).toBe(0);
    expect(submitted.finalScore).toBe(100);
    expect(submitted.finalGrade).toBe('SSS');
    expect(submitted.expGained).toBe(0);
    expect(submitted.settlement.extraStatus).toBe('failed');

    const db = getTapinDatabase();
    expect(await db.progress.get(prepared.wordId)).toBeUndefined();
    const extraEvents = (await db.events.toArray()).filter((event) => event.type === 'extra');
    expect(extraEvents[0]).toMatchObject({ correct: false, masteryAfter: 0 });
  });

  it('EXTRA 放弃按跳过处理，保持原评级', async () => {
    const { service, settlement } = await completePerfectNewSession();
    const prepared = dataOf(await service.prepareExtra(settlement.id));

    const submitted = dataOf(await service.submitExtra(settlement.id, { skipped: true }));
    expect(submitted.status).toBe('skipped');
    expect(submitted.skipped).toBe(true);
    expect(submitted.correct).toBeNull();
    expect(submitted.bonus).toBe(0);
    expect(submitted.finalScore).toBe(100);
    expect(submitted.finalGrade).toBe('SSS');
    expect(submitted.expGained).toBe(0);

    const db = getTapinDatabase();
    expect(await db.progress.get(prepared.wordId)).toBeUndefined();
    expect((await db.events.toArray()).some((event) => event.type === 'extra' && event.skipped)).toBe(
      true
    );
  });

  it('关闭 EXTRA 开关时无资格，且不能准备追加题', async () => {
    await ensureLocalDatabase();
    await setState(getTapinDatabase(), STATE_KEYS.settings, { extraStageEnabled: false });
    const { service, settlement } = await completePerfectNewSession();

    expect(settlement.score).toBe(100);
    expect(settlement.extraEligible).toBe(false);
    expect(settlement.extraStatus).toBe('locked');

    const prepared = await service.prepareExtra(settlement.id);
    expect(prepared.success).toBe(false);
    if (!prepared.success) expect(prepared.error.code).toBe('EXTRA_NOT_ELIGIBLE');
  });

  it('leech 词即使掌握度较高也进入薄弱队列，并展示间隔天数', async () => {
    await ensureLocalDatabase();
    const db = getTapinDatabase();
    const row = createProgress('ja-n5-1', 'ja');
    row.state = 'learning';
    row.mastery = 90;
    row.formalAttempts = 6;
    row.formalCorrect = 2;
    row.formalWrong = 4;
    row.wrongStreak = 4;
    row.leech = true;
    row.intervalDays = 1;
    row.dueAt = Date.now() + 86_400_000;
    await db.progress.put(row);

    const service = createLocalReviewService();
    const weak = dataOf(await service.list('ja', 'weak'));

    expect(weak.stats.weak).toBe(1);
    expect(weak.words[0]).toMatchObject({
      wordId: 'ja-n5-1',
      leech: true,
      intervalDays: 1
    });
    expect(weak.words[0].mastery).toBe(90);
  });
});
