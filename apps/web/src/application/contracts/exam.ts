/* JLPT 素材契约（并入 N1–N5 辞书展示）。
 * 只暴露派生事实：词频、语法命中、来源元数据与专项练习；
 * 题干、选项、阅读与听力原文不入库、不展示。
 */

import type { ApiResponse } from '../../shared/api';

export interface ExamTotals {
  sources: number;
  materials: number;
  materialsParsed: number;
  materialsNeedsOcr: number;
  materialsReference: number;
  questions: number;
  answersVerified: number;
  words: number;
  existingWords: number;
  newWords: number;
  newWordsWithZh: number;
  newWordsImported: number;
  newWordsPending: number;
  grammarBank: number;
  grammarMatched: number;
  grammarCandidates: number;
  collocations: number;
  answerConflicts: number;
  crossMaterialWords: number;
  missingRate: number;
}

export interface ExamLicensePolicy {
  sourceLicense: string;
  usage: string;
  redistributeText: boolean;
  note: string;
  answerPriority: string[];
}

export interface ExamLevelStat {
  level: string;
  questions: number;
  words: number;
  grammar: number;
  materials: number;
}

export interface ExamTypeStat {
  id: string;
  label: string;
  questions: number;
  words: number;
  grammar: number;
}

export interface ExamOverview {
  version: string;
  generatedAt: string;
  pipeline: string;
  disclaimer: string;
  policy: ExamLicensePolicy;
  totals: ExamTotals;
  levels: ExamLevelStat[];
  types: ExamTypeStat[];
  /** 当前运行时实际装载、可用于练习的考试关联词条数。 */
  loadedWords: number;
}

export interface ExamWordRow {
  id: string;
  spelling: string;
  kana: string;
  pos: string;
  zh: string;
  level: string;
  levels: string[];
  types: string[];
  typeLabels: string[];
  count: number;
  questions: number;
  roles: { stem: number; answer: number; option: number };
}

export interface ExamWordQuery {
  level?: string;
  type?: string;
  keyword?: string;
  limit?: number;
}

export interface ExamWordList {
  total: number;
  loaded: number;
  rows: ExamWordRow[];
}

export interface ExamGrammarRow {
  id: string;
  name: string;
  level: string;
  count: number;
  questions: number;
  levels: string[];
  typeLabels: string[];
  status: 'linked' | 'candidate';
  confidence?: string;
}

export interface ExamGrammarList {
  linked: number;
  candidates: number;
  rows: ExamGrammarRow[];
}

/* 来源许可：真实语料中 license 是结构化对象，不能当作字符串渲染。 */
export interface ExamLicenseRef {
  name: string;
  type: string;
  usage: string;
  redistributeText: boolean;
}

export interface ExamSourceRow {
  id: string;
  name: string;
  level: string;
  year: number | null;
  section: string;
  status: string;
  statusLabel: string;
  questions: number;
  answered: number;
  bytes: number;
  license: ExamLicenseRef | null;
}

export interface ExamSourceList {
  rows: ExamSourceRow[];
  parsed: number;
  needsOcr: number;
  reference: number;
}

export interface ExamPracticeQuery {
  level?: string;
  limit?: number;
}

export interface ExamPracticeQuestion {
  id: string;
  wordId: string;
  spelling: string;
  kana: string;
  level: string;
  type: string;
  typeLabel: string;
  prompt: string;
  promptSub: string;
  question: string;
  options: Array<{ id: string; text: string }>;
  answerId: string;
  answerText: string;
}

export interface ExamPracticeSet {
  id: string;
  title: string;
  level: string;
  levelLabel: string;
  count: number;
  generatedAt: number;
  disclaimer: string;
  note: string;
  questions: ExamPracticeQuestion[];
}

export interface ExamService {
  name: 'exam';
  overview(): Promise<ApiResponse<ExamOverview>>;
  words(query?: ExamWordQuery): Promise<ApiResponse<ExamWordList>>;
  grammar(level?: string): Promise<ApiResponse<ExamGrammarList>>;
  sources(level?: string): Promise<ApiResponse<ExamSourceList>>;
  practice(query?: ExamPracticeQuery): Promise<ApiResponse<ExamPracticeSet>>;
}
