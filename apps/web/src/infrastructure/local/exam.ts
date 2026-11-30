/* JLPT 素材本地适配器（并入 N1–N5 辞书）。
 * 数据来自旧应用已装载的 JLPT_EXAM 派生语料与词库考试关联元数据；
 * 只读，不新增 Dexie 表，不写入正式学习统计。
 */

import type {
  ExamGrammarList,
  ExamGrammarRow,
  ExamLevelStat,
  ExamLicenseRef,
  ExamOverview,
  ExamPracticeQuestion,
  ExamPracticeQuery,
  ExamPracticeSet,
  ExamService,
  ExamSourceList,
  ExamSourceRow,
  ExamTotals,
  ExamTypeStat,
  ExamWordList,
  ExamWordQuery,
  ExamWordRow
} from '../../application/contracts/exam';
import { EXAM_LEVELS, examLevelLabel } from '@tapin/core/exam';
import type { QuestionWord } from '@tapin/core/questions';
import { make } from '@tapin/core/questions';
import { fail, ok, type ApiResponse } from '../../shared/api';
import type { LegacyStore, LegacyWF, LegacyWord } from '../legacy/types';
import { getLegacyWF } from '../legacy/types';

const MODULE = 'exam';

const TYPE_FALLBACK: Record<string, string> = {
  meaning: '释义',
  reverse: '反向释义',
  reading: '读音',
  spelling: '拼写',
  cloze: '例句填空',
  context_fill: '语境填空',
  grammar_fill: '语法填空',
  sentence_order: '句子排序',
  text_grammar: '篇章语法',
  usage: '用法'
};

const MATERIAL_STATUS: Record<string, string> = {
  parsed: '已解析',
  'needs-ocr': '待 OCR',
  reference: '参考'
};

interface CorpusWordMeta {
  levels?: string[];
  types?: string[];
  roles?: { stem?: number; answer?: number; option?: number };
  count?: number;
  questions?: number;
  materials?: string[];
}

interface CorpusLevelStat {
  questions?: number;
  words?: number;
  grammar?: number;
  materials?: number;
}

interface CorpusTypeStat {
  zh?: string;
  questions?: number;
  words?: number;
  grammar?: number;
}

interface CorpusMaterial {
  id: string;
  sourceId?: string;
  name?: string;
  level?: string;
  year?: number | null;
  section?: string;
  questions?: number;
  answered?: number;
  status?: string;
  bytes?: number;
}

interface CorpusLicense {
  name?: string;
  type?: string;
  usage?: string;
  redistributeText?: boolean;
}

interface CorpusSource {
  id: string;
  license?: string | CorpusLicense;
  name?: string;
}

interface CorpusGrammarLink {
  id: string;
  name?: string;
  level?: string;
  count?: number;
  questions?: number;
  levels?: string[];
  types?: string[];
}

interface CorpusGrammarCandidate {
  pattern: string;
  count?: number;
  levels?: string[];
  types?: string[];
  reviewStatus?: string;
  confidence?: string;
}

interface CorpusGrammar {
  links?: CorpusGrammarLink[];
  candidates?: CorpusGrammarCandidate[];
}

interface CorpusStats {
  totals: ExamTotals;
  byLevel: Record<string, CorpusLevelStat>;
  byType: Record<string, CorpusTypeStat>;
  disclaimer?: string;
}

interface ExamCorpus {
  meta: {
    generatedAt?: string;
    pipeline?: string;
    version?: string;
    policy?: {
      sourceLicense?: string;
      usage?: string;
      redistributeText?: boolean;
      note?: string;
      answerPriority?: string[];
    };
    disclaimer?: string;
  };
  stats: CorpusStats;
  materials?: CorpusMaterial[];
  sources?: CorpusSource[];
  grammar?: CorpusGrammar;
}

interface ExamWF extends LegacyWF {
  JLPT_EXAM?: ExamCorpus;
  LEVEL_ORDER?: Record<string, string[]>;
}

function readCorpus(wf: LegacyWF): ExamCorpus | null {
  const corpus = (wf as ExamWF).JLPT_EXAM;
  return corpus && corpus.stats && corpus.stats.totals ? corpus : null;
}

function metaOf(word: LegacyWord): CorpusWordMeta | null {
  const meta = word.exam as CorpusWordMeta | undefined;
  return meta && Array.isArray(meta.levels) ? meta : null;
}

function examWords(wf: LegacyWF): LegacyWord[] {
  const store: LegacyStore = wf.Store;
  if (typeof store.examWords === 'function') {
    return store.examWords({ lang: 'ja' }) || [];
  }
  return (store.wordsOfLang('ja') || []).filter((word) => !!metaOf(word));
}

function definitionOf(word: LegacyWord): string {
  const sense = word.senses && word.senses[0];
  if (!sense) return '';
  const zh = sense.defZh;
  if (typeof zh === 'string' && zh.trim()) return zh;
  const def = sense.def;
  return typeof def === 'string' ? def : '';
}

function typeLabels(corpus: ExamCorpus | null, types: string[]): string[] {
  return types.map((type) => corpus?.stats.byType?.[type]?.zh || TYPE_FALLBACK[type] || type);
}

function toWordRow(word: LegacyWord, corpus: ExamCorpus | null): ExamWordRow {
  const meta = metaOf(word) as CorpusWordMeta;
  const levels = meta.levels || [];
  const types = meta.types || [];
  const roles = meta.roles || {};
  return {
    id: word.id,
    spelling: word.spelling || '',
    kana: word.kana || '',
    pos: word.pos || '',
    zh: definitionOf(word),
    level: word.level || levels[0] || '',
    levels,
    types,
    typeLabels: typeLabels(corpus, types),
    count: meta.count || 0,
    questions: meta.questions || 0,
    roles: {
      stem: roles.stem || 0,
      answer: roles.answer || 0,
      option: roles.option || 0
    }
  };
}

function levelIn(levels: string[] | undefined, level?: string): boolean {
  if (!level || level === 'ALL') return true;
  if (!levels || levels.length === 0) return false;
  return levels.indexOf(level) >= 0;
}

function levelRank(level?: string): number {
  const index = EXAM_LEVELS.indexOf((level || '') as (typeof EXAM_LEVELS)[number]);
  return index < 0 ? EXAM_LEVELS.length : index;
}

function shuffle<T>(list: T[]): T[] {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function createExamService(wf: LegacyWF = getLegacyWF()): ExamService {
  function overview(): Promise<ApiResponse<ExamOverview>> {
    const corpus = readCorpus(wf);
    if (!corpus) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_CORPUS_MISSING', 'JLPT 派生语料尚未装载，无法展示专项数据。')
      );
    }
    const totals = corpus.stats.totals;
    const levels: ExamLevelStat[] = EXAM_LEVELS.map((level) => {
      const row = corpus.stats.byLevel[level] || {};
      return {
        level,
        questions: row.questions || 0,
        words: row.words || 0,
        grammar: row.grammar || 0,
        materials: row.materials || 0
      };
    });
    const types: ExamTypeStat[] = Object.keys(corpus.stats.byType || {})
      .map((id) => {
        const row = corpus.stats.byType[id] || {};
        return {
          id,
          label: row.zh || TYPE_FALLBACK[id] || id,
          questions: row.questions || 0,
          words: row.words || 0,
          grammar: row.grammar || 0
        };
      })
      .sort((a, b) => b.questions - a.questions);
    const policy = corpus.meta.policy || {};
    return Promise.resolve(
      ok<ExamOverview>(MODULE, {
        version: corpus.meta.version || '',
        generatedAt: corpus.meta.generatedAt || '',
        pipeline: corpus.meta.pipeline || '',
        disclaimer: corpus.stats.disclaimer || corpus.meta.disclaimer || '',
        policy: {
          sourceLicense: policy.sourceLicense || '',
          usage: policy.usage || '',
          redistributeText: !!policy.redistributeText,
          note: policy.note || '',
          answerPriority: policy.answerPriority || []
        },
        totals,
        levels,
        types,
        loadedWords: examWords(wf).length
      })
    );
  }

  function words(query: ExamWordQuery = {}): Promise<ApiResponse<ExamWordList>> {
    const corpus = readCorpus(wf);
    if (!corpus) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_CORPUS_MISSING', 'JLPT 派生语料尚未装载，无法查询考试词频。')
      );
    }
    const loaded = examWords(wf);
    const keyword = (query.keyword || '').trim().toLowerCase();
    const filtered = loaded.filter((word) => {
      const meta = metaOf(word);
      if (!meta) return false;
      if (!levelIn(meta.levels, query.level)) return false;
      if (query.type && query.type !== 'ALL' && (meta.types || []).indexOf(query.type) < 0) {
        return false;
      }
      if (!keyword) return true;
      const haystack = [
        word.spelling || '',
        word.kana || '',
        definitionOf(word)
      ].join(' ').toLowerCase();
      return haystack.indexOf(keyword) >= 0;
    });
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 300);
    return Promise.resolve(
      ok<ExamWordList>(MODULE, {
        total: filtered.length,
        loaded: loaded.length,
        rows: filtered.slice(0, limit).map((word) => toWordRow(word, corpus))
      })
    );
  }

  function grammar(level?: string): Promise<ApiResponse<ExamGrammarList>> {
    const corpus = readCorpus(wf);
    if (!corpus) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_CORPUS_MISSING', 'JLPT 派生语料尚未装载，无法查询语法事实。')
      );
    }
    const links = corpus.grammar?.links || [];
    const candidates = corpus.grammar?.candidates || [];
    const rows: ExamGrammarRow[] = [];
    links.forEach((link) => {
      const levels = link.levels && link.levels.length ? link.levels : link.level ? [link.level] : [];
      if (!levelIn(levels, level)) return;
      rows.push({
        id: link.id,
        name: link.name || link.id,
        level: link.level || levels[0] || '',
        count: link.count || 0,
        questions: link.questions || 0,
        levels,
        typeLabels: typeLabels(corpus, link.types || []),
        status: 'linked'
      });
    });
    candidates.forEach((candidate) => {
      const levels = candidate.levels || [];
      if (!levelIn(levels, level)) return;
      rows.push({
        id: `candidate:${candidate.pattern}`,
        name: candidate.pattern,
        level: levels[0] || '',
        count: candidate.count || 0,
        questions: 0,
        levels,
        typeLabels: typeLabels(corpus, candidate.types || []),
        status: 'candidate',
        confidence: candidate.confidence
      });
    });
    rows.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'linked' ? -1 : 1;
      return b.count - a.count;
    });
    return Promise.resolve(
      ok<ExamGrammarList>(MODULE, {
        linked: links.length,
        candidates: candidates.length,
        rows
      })
    );
  }

  function sources(level?: string): Promise<ApiResponse<ExamSourceList>> {
    const corpus = readCorpus(wf);
    if (!corpus) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_CORPUS_MISSING', 'JLPT 派生语料尚未装载，无法查询资料来源。')
      );
    }
    const licenseOf: Record<string, ExamLicenseRef> = {};
    (corpus.sources || []).forEach((source) => {
      const license = source.license;
      if (typeof license === 'string') {
        licenseOf[source.id] = { name: license, type: '', usage: '', redistributeText: false };
        return;
      }
      if (license && typeof license === 'object') {
        licenseOf[source.id] = {
          name: license.name || '',
          type: license.type || '',
          usage: license.usage || '',
          redistributeText: !!license.redistributeText
        };
      }
    });
    const all = corpus.materials || [];
    const rows: ExamSourceRow[] = all
      .filter((material) => levelIn(material.level ? [material.level] : [], level))
      .map((material) => ({
        id: material.id,
        name: material.name || material.id,
        level: material.level || '',
        year: material.year || null,
        section: material.section || '',
        status: material.status || '',
        statusLabel: MATERIAL_STATUS[material.status || ''] || material.status || '未知',
        questions: material.questions || 0,
        answered: material.answered || 0,
        bytes: material.bytes || 0,
        license: licenseOf[material.sourceId || ''] || null
      }))
      .sort((a, b) => {
        const rank = levelRank(a.level) - levelRank(b.level);
        if (rank !== 0) return rank;
        return (b.year || 0) - (a.year || 0);
      });
    return Promise.resolve(
      ok<ExamSourceList>(MODULE, {
        rows,
        parsed: all.filter((item) => item.status === 'parsed').length,
        needsOcr: all.filter((item) => item.status === 'needs-ocr').length,
        reference: all.filter((item) => item.status === 'reference').length
      })
    );
  }

  function practice(query: ExamPracticeQuery = {}): Promise<ApiResponse<ExamPracticeSet>> {
    const corpus = readCorpus(wf);
    if (!corpus) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_CORPUS_MISSING', 'JLPT 派生语料尚未装载，无法生成专项练习。')
      );
    }
    const level = query.level && query.level !== 'ALL' ? query.level : 'ALL';
    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 20);
    const pool = examWords(wf).filter((word) => {
      const meta = metaOf(word);
      return !!meta && levelIn(meta.levels, level) && !!definitionOf(word);
    });
    if (pool.length < 4) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_PRACTICE_EMPTY', '当前等级没有足够的考试关联词条，无法生成专项练习。')
      );
    }
    const ranked = pool
      .slice()
      .sort((a, b) => (metaOf(b)?.count || 0) - (metaOf(a)?.count || 0))
      .slice(0, 120);
    const candidates = shuffle(ranked);
    const questionPool = pool as unknown as QuestionWord[];
    const sessionId = `exam-${Date.now().toString(36)}`;
    const picked: ExamPracticeQuestion[] = [];
    const used = new Set<string>();
    for (let i = 0; i < candidates.length && picked.length < limit; i += 1) {
      const word = candidates[i];
      if (used.has(word.id)) continue;
      const attempts = ['meaning', 'reverse', 'cloze'];
      for (let t = 0; t < attempts.length; t += 1) {
        const question = make(
          attempts[t],
          word as unknown as QuestionWord,
          questionPool,
          { sessionId, index: picked.length, kind: 'exam' },
          { levelOrder: (wf as ExamWF).LEVEL_ORDER, random: Math.random }
        );
        if (!question || question.audio || question.mode !== 'choice') continue;
        if (!question.options || question.options.length !== 4) continue;
        if (!question.answerId) continue;
        const meta = metaOf(word);
        picked.push({
          id: question.id,
          wordId: word.id,
          spelling: word.spelling || '',
          kana: word.kana || '',
          level: word.level || (meta?.levels || [])[0] || '',
          type: question.type,
          typeLabel: question.typeLabel || TYPE_FALLBACK[question.type] || question.type,
          prompt: question.prompt || word.spelling || '',
          promptSub: question.promptSub || '',
          question: question.question || '',
          options: question.options,
          answerId: question.answerId,
          answerText: question.answerText || ''
        });
        used.add(word.id);
        break;
      }
    }
    if (picked.length === 0) {
      return Promise.resolve(
        fail(MODULE, 'EXAM_PRACTICE_EMPTY', '题型引擎未能从当前考试词条生成可用题目。')
      );
    }
    return Promise.resolve(
      ok<ExamPracticeSet>(MODULE, {
        id: sessionId,
        title: `${examLevelLabel(level)}专项练习`,
        level,
        levelLabel: examLevelLabel(level),
        count: picked.length,
        generatedAt: Date.now(),
        disclaimer: corpus?.stats.disclaimer || '',
        note: '题目由现有题型引擎基于已采集的考试词频即时生成，只用于专项练习，不写入正式掌握度与复习排期。',
        questions: picked
      })
    );
  }

  return {
    name: 'exam',
    overview,
    words,
    grammar,
    sources,
    practice
  };
}
