/* JLPT 素材本地适配器测试（并入 N1–N5 辞书）。
 * 使用最小假 WF 验证真实派生数据的映射、筛选与练习生成，确认只读。
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { ExamTotals } from '../../application/contracts/exam';
import { resetNearCache } from '@tapin/core/questions';
import type { LegacyStore, LegacyWF, LegacyWord } from '../legacy/types';
import { createExamService } from './exam';

const totals: ExamTotals = {
  sources: 2,
  materials: 2,
  materialsParsed: 1,
  materialsNeedsOcr: 1,
  materialsReference: 0,
  questions: 20,
  answersVerified: 20,
  words: 6,
  existingWords: 5,
  newWords: 1,
  newWordsWithZh: 1,
  newWordsImported: 1,
  newWordsPending: 0,
  grammarBank: 2,
  grammarMatched: 2,
  grammarCandidates: 1,
  collocations: 3,
  answerConflicts: 0,
  crossMaterialWords: 1,
  missingRate: 0.01
};

function word(
  id: string,
  spelling: string,
  kana: string,
  level: string,
  defZh: string,
  count: number,
  types: string[],
  example?: string
): LegacyWord {
  return {
    id,
    lang: 'ja',
    spelling,
    kana,
    level,
    pos: '名词',
    senses: [{ defZh }],
    example: example ? { text: example, trans: `${defZh}的例句` } : null,
    exam: {
      levels: [level],
      types,
      roles: { stem: count, answer: 1, option: 2 },
      count,
      questions: count,
      materials: ['m1']
    }
  } as LegacyWord;
}

const words: LegacyWord[] = [
  word('w1', '猫', 'ねこ', 'N5', '猫', 9, ['meaning', 'cloze'], '猫が好きです。'),
  word('w2', '犬', 'いぬ', 'N5', '狗', 8, ['meaning', 'cloze'], '犬が走ります。'),
  word('w3', '鳥', 'とり', 'N5', '鸟', 7, ['meaning'], ''),
  word('w4', '魚', 'さかな', 'N5', '鱼', 6, ['meaning'], ''),
  word('w5', '本', 'ほん', 'N4', '书', 5, ['reading'], ''),
  word('w6', '水', 'みず', 'N4', '水', 4, ['reading'], '')
];

function fakeWF(withCorpus = true): LegacyWF {
  const store = {
    examWords(filter?: { lang?: string }) {
      if (filter?.lang && filter.lang !== 'ja') return [];
      return words.slice().sort((a, b) => {
        const left = (a.exam as { count?: number } | undefined)?.count || 0;
        const right = (b.exam as { count?: number } | undefined)?.count || 0;
        return right - left;
      });
    },
    db() {
      throw new Error('专项服务不允许访问学习数据库');
    }
  } as unknown as LegacyStore;
  const wf: Record<string, unknown> = { Store: store };
  if (withCorpus) {
    wf.JLPT_EXAM = {
      meta: {
        version: '1.0.0',
        generatedAt: '2026-11-20',
        pipeline: 'test',
        policy: {
          sourceLicense: 'CC-BY-4.0',
          usage: '仅派生统计',
          redistributeText: false,
          note: '不展示原文',
          answerPriority: ['answer', 'stem']
        },
        disclaimer: '派生语料'
      },
      stats: {
        totals,
        byLevel: {
          N5: { questions: 12, words: 4, grammar: 1, materials: 1 },
          N4: { questions: 8, words: 2, grammar: 1, materials: 1 }
        },
        byType: {
          meaning: { zh: '释义', questions: 9, words: 4, grammar: 0 },
          reading: { zh: '读音', questions: 8, words: 2, grammar: 0 },
          cloze: { zh: '例句填空', questions: 3, words: 2, grammar: 0 }
        },
        disclaimer: '仅派生事实'
      },
      materials: [
        {
          id: 'm1',
          sourceId: 's1',
          name: 'N5 真题',
          level: 'N5',
          year: 2024,
          section: '文字',
          questions: 12,
          answered: 12,
          status: 'parsed',
          bytes: 1024
        },
        {
          id: 'm2',
          sourceId: 's2',
          name: 'N4 真题',
          level: 'N4',
          year: null,
          section: '阅读',
          questions: 8,
          answered: 8,
          status: 'needs-ocr',
          bytes: 2048
        }
      ],
      sources: [
        {
          id: 's1',
          license: {
            name: 'CC-BY-4.0',
            type: 'open',
            usage: 'attribute',
            redistributeText: true
          }
        },
        /* 兼容旧格式：字符串许可会被规范化为结构化对象 */
        { id: 's2', license: 'CC-BY-NC-4.0' }
      ],
      grammar: {
        links: [
          {
            id: 'g1',
            name: '〜ている',
            level: 'N5',
            count: 4,
            questions: 4,
            levels: ['N5'],
            types: ['cloze']
          },
          {
            id: 'g2',
            name: '〜ながら',
            level: 'N4',
            count: 2,
            questions: 2,
            levels: ['N4'],
            types: ['cloze']
          }
        ],
        candidates: [
          { pattern: '〜っぽい', count: 1, levels: ['N4'], types: ['cloze'], confidence: 'low' }
        ]
      }
    };
  }
  return wf as unknown as LegacyWF;
}

beforeEach(() => {
  resetNearCache();
});

describe('JLPT 素材本地适配器', () => {
  it('概览返回真实统计、等级、题型与许可策略', async () => {
    const service = createExamService(fakeWF());
    const response = await service.overview();
    expect(response.success).toBe(true);
    if (!response.success) return;
    expect(response.data.totals.questions).toBe(20);
    expect(response.data.levels.map((row) => row.level)).toEqual(['N1', 'N2', 'N3', 'N4', 'N5']);
    expect(response.data.levels.find((row) => row.level === 'N5')).toMatchObject({
      questions: 12,
      words: 4
    });
    expect(response.data.types[0]).toMatchObject({ id: 'meaning', label: '释义', questions: 9 });
    expect(response.data.policy).toMatchObject({
      sourceLicense: 'CC-BY-4.0',
      redistributeText: false
    });
    expect(response.data.disclaimer).toBe('仅派生事实');
    expect(response.data.loadedWords).toBe(6);
  });

  it('语料缺失时返回明确错误，而不是伪造统计', async () => {
    const service = createExamService(fakeWF(false));
    const overview = await service.overview();
    expect(overview.success).toBe(false);
    if (overview.success) return;
    expect(overview.error.code).toBe('EXAM_CORPUS_MISSING');
    const practice = await service.practice();
    expect(practice.success).toBe(false);
  });

  it('词频列表支持等级、题型与关键词筛选，并按考试频次排序', async () => {
    const service = createExamService(fakeWF());
    const all = await service.words();
    expect(all.success).toBe(true);
    if (!all.success) return;
    expect(all.data.total).toBe(6);
    expect(all.data.loaded).toBe(6);
    expect(all.data.rows[0]).toMatchObject({
      id: 'w1',
      spelling: '猫',
      zh: '猫',
      level: 'N5',
      count: 9,
      typeLabels: ['释义', '例句填空']
    });

    const n4 = await service.words({ level: 'N4' });
    expect(n4.success && n4.data.rows.map((row) => row.id)).toEqual(['w5', 'w6']);

    const reading = await service.words({ type: 'reading' });
    expect(reading.success && reading.data.rows.map((row) => row.id)).toEqual(['w5', 'w6']);

    const keyword = await service.words({ keyword: '狗' });
    expect(keyword.success && keyword.data.rows.map((row) => row.id)).toEqual(['w2']);

    const limited = await service.words({ limit: 2 });
    expect(limited.success && limited.data.rows).toHaveLength(2);
  });

  it('语法列表合并已关联语法与候选，并按等级过滤', async () => {
    const service = createExamService(fakeWF());
    const all = await service.grammar();
    expect(all.success).toBe(true);
    if (!all.success) return;
    expect(all.data.linked).toBe(2);
    expect(all.data.candidates).toBe(1);
    expect(all.data.rows.map((row) => row.status)).toEqual(['linked', 'linked', 'candidate']);
    expect(all.data.rows[0]).toMatchObject({ name: '〜ている', level: 'N5', questions: 4 });

    const n4 = await service.grammar('N4');
    expect(n4.success && n4.data.rows.map((row) => row.name)).toEqual(['〜ながら', '〜っぽい']);
  });

  it('来源列表带出版权与解析状态，并按等级过滤', async () => {
    const service = createExamService(fakeWF());
    const all = await service.sources();
    expect(all.success).toBe(true);
    if (!all.success) return;
    expect(all.data).toMatchObject({ parsed: 1, needsOcr: 1, reference: 0 });
    /* 来源按等级由高到低排列：N4 在 N5 之前 */
    expect(all.data.rows[0]).toMatchObject({
      id: 'm2',
      name: 'N4 真题',
      statusLabel: '待 OCR',
      license: { name: 'CC-BY-NC-4.0', redistributeText: false }
    });
    expect(all.data.rows[1]).toMatchObject({
      id: 'm1',
      name: 'N5 真题',
      statusLabel: '已解析',
      license: { name: 'CC-BY-4.0', redistributeText: true }
    });

    const n4 = await service.sources('N4');
    expect(n4.success && n4.data.rows.map((row) => row.id)).toEqual(['m2']);
  });

  it('专项练习基于真实词条生成四选一题目，只读不写库', async () => {
    const service = createExamService(fakeWF());
    const response = await service.practice({ level: 'N5', limit: 2 });
    expect(response.success).toBe(true);
    if (!response.success) return;
    expect(response.data.count).toBe(2);
    expect(response.data.title).toBe('N5专项练习');
    expect(response.data.note).toContain('不写入');
    expect(response.data.questions).toHaveLength(2);
    response.data.questions.forEach((question) => {
      expect(question.options).toHaveLength(4);
      expect(question.options.some((option) => option.id === question.answerId)).toBe(true);
      expect(question.answerText.length).toBeGreaterThan(0);
      expect(['meaning', 'reverse', 'cloze']).toContain(question.type);
    });
  });

  it('等级没有足够词条时给出可识别错误', async () => {
    const service = createExamService(fakeWF());
    const response = await service.practice({ level: 'N1' });
    expect(response.success).toBe(false);
    if (response.success) return;
    expect(response.error.code).toBe('EXAM_PRACTICE_EMPTY');
  });
});
