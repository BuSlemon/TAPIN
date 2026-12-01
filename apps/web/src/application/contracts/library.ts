/* 词书 / 词表 / 词条 / 隐藏词 / 个人词库契约。
 * 页面只消费这里定义的结构化数据，不直接访问旧运行时；
 * 旧 Store 仍是词库、进度与个人词条的唯一数据来源。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export type LibraryFilterId = 'all' | 'new' | 'learning' | 'mastered' | 'seen' | 'starred' | 'hidden';
export type LibraryDictPhase = 'empty' | 'new' | 'doing' | 'done';

export interface LibraryDictCard {
  id: string;
  name: string;
  lang: string;
  kind: string;
  level: string;
  desc: string;
  source: string;
  license: string;
  total: number;
  learned: number;
  mastered: number;
  unlearned: number;
  rate: number;
  phase: LibraryDictPhase;
}

export interface LibraryEntryRow {
  id: string;
  spelling: string;
  kana: string;
  romaji: string;
  pos: string;
  level: string;
  def: string;
  state: string;
  starred: boolean;
  hidden: boolean;
}

export interface LibraryWordQuery {
  dictId: string;
  filter?: LibraryFilterId;
  pos?: string;
  offset?: number;
  limit?: number;
}

export interface LibraryFilterOption {
  id: LibraryFilterId;
  label: string;
  count: number;
}

export interface LibraryPosOption {
  id: string;
  label: string;
  count: number;
}

export interface LibraryWordList {
  dict: LibraryDictCard | null;
  filter: LibraryFilterId;
  pos: string;
  rows: LibraryEntryRow[];
  total: number;
  hasMore: boolean;
  nextOffset: number;
  filters: LibraryFilterOption[];
  posOptions: LibraryPosOption[];
}

export interface LibraryHomeToday {
  answered: number;
  correct: number;
  words: number;
  newWords: number;
  goal: number;
}

export interface LibraryRecentWord {
  wordId: string;
  spelling: string;
  kana: string;
  primaryZh: string;
  level: string;
}

export interface LibraryHome {
  lang: string;
  streak: number;
  learned: number;
  mastered: number;
  totalWords: number;
  days: number;
  maxCombo: number;
  due: number;
  today: LibraryHomeToday;
  recent: LibraryRecentWord[];
  plan: {
    dictId: string;
    dictName: string;
    dailyNew: number;
    dailyReview: number;
    paused: boolean;
  };
}

export interface LibraryWordInfo {
  id: string;
  lang: string;
  spelling: string;
  kana: string;
  romaji: string;
  ipa: string;
  level: string;
  pos: string;
  freq: number;
  dictNames: string[];
}

export interface LibraryWordProgress {
  state: string;
  mastery: number;
  streak: number;
  starred: boolean;
  hidden: boolean;
  subjective: number;
  formalAttempts: number;
  formalCorrect: number;
  notifAttempts: number;
  notifCorrect: number;
  dueAt: number;
  intervalDays: number;
}

export interface LibrarySenseView {
  pos: string;
  def: string;
}

export interface LibraryTagGroup {
  label: string;
  items: string[];
}

export interface LibraryRelationItem {
  entryId: string;
  label: string;
  resolved: boolean;
}

export interface LibraryRelationGroup {
  id: string;
  label: string;
  items: LibraryRelationItem[];
}

export interface LibraryReadingsView {
  kana: string;
  romaji: string;
}

export interface LibrarySenseGroup {
  label: string;
  items: string[];
}

export interface LibrarySynLink {
  word: string;
  core: string;
  scene: string;
  register: string;
  wordId: string;
  note: string;
  collocations: string[];
  avoid: string[];
}

export interface LibrarySynContrast {
  a: string;
  b: string;
  can: string;
  cannot: string;
}

export interface LibrarySynExample {
  text: string;
  trans: string;
}

export interface LibrarySynonymView {
  id: string;
  head: string;
  level: string;
  current: LibrarySynLink;
  others: LibrarySynLink[];
  total: number;
  canExpand: boolean;
  contrasts: LibrarySynContrast[];
  examples: LibrarySynExample[];
  pitfalls: string[];
}

export interface LibraryExampleToken {
  index: number;
  surface: string;
  start: number;
  end: number;
  kind: string;
  pos: string;
  meaning: string;
  note: string;
}

export interface LibraryExampleView {
  text: string;
  trans: string;
  source: string;
  tokens: LibraryExampleToken[];
  targetIndex: number;
}

export interface LibraryGrammarCard {
  id: string;
  name: string;
  formation: string;
  meaning: string;
  role: string;
  explanation: string;
  usage: string;
  example: string;
  exampleTranslation: string;
  similar: string[];
  mistakes: string[];
  startGroup: number;
  endGroup: number;
}

export interface LibraryWordDetail {
  word: LibraryWordInfo;
  progress: LibraryWordProgress;
  senses: LibrarySenseView[];
  info: Array<{ label: string; value: string }>;
  tags: LibraryTagGroup[];
  relations: LibraryRelationGroup[];
  readings: LibraryReadingsView[];
  senseGroups: LibrarySenseGroup[];
  synonym: LibrarySynonymView | null;
  example: LibraryExampleView | null;
  grammar: LibraryGrammarCard[];
  grammarBasics: Array<{ surface: string; meaning: string }>;
  custom: boolean;
}

export interface LibraryHiddenWord {
  id: string;
  lang: string;
  spelling: string;
  kana: string;
  romaji: string;
  def: string;
}

export interface LibraryCustomWord {
  id: string;
  lang: string;
  spelling: string;
  kana: string;
  ipa: string;
  pos: string;
  def: string;
  example: string;
  trans: string;
  level: string;
  reviewStatus: string;
}

export interface LibraryCustomWordInput {
  lang: string;
  spelling: string;
  kana?: string;
  ipa?: string;
  pos?: string;
  def?: string;
  example?: string;
  trans?: string;
  level?: string;
}

export interface LibraryCustomWordAddResult {
  ok: boolean;
  reason?: 'duplicate' | 'invalid';
  word?: LibraryCustomWord;
  duplicateOf?: string;
}

export interface LibraryCustomExport {
  filename: string;
  payload: unknown;
}

export interface LibraryCustomImportResult {
  added: number;
  duplicate: number;
  invalid: number;
  total: number;
}

export interface LibraryService {
  readonly name: 'library';

  home(lang: string): Promise<ApiResponse<LibraryHome>>;
  activeLang(): Promise<ApiResponse<{ lang: string }>>;
  setActiveLang(lang: string): Promise<ApiResponse<{ lang: string }>>;
  dicts(lang: string): Promise<ApiResponse<LibraryDictCard[]>>;
  dictWords(query: LibraryWordQuery): Promise<ApiResponse<LibraryWordList>>;
  detail(wordId: string): Promise<ApiResponse<LibraryWordDetail | null>>;
  hiddenWords(lang: string): Promise<ApiResponse<LibraryHiddenWord[]>>;
  restoreHidden(wordId: string): Promise<ApiResponse<{ wordId: string }>>;
  setHidden(wordId: string, hidden: boolean): Promise<ApiResponse<{ wordId: string; hidden: boolean }>>;
  setStarred(wordId: string, starred: boolean): Promise<ApiResponse<{ wordId: string; starred: boolean }>>;
  setSubjective(wordId: string, level: number): Promise<ApiResponse<{ wordId: string; level: number }>>;
  customWords(): Promise<ApiResponse<LibraryCustomWord[]>>;
  addCustomWord(input: LibraryCustomWordInput): Promise<ApiResponse<LibraryCustomWordAddResult>>;
  removeCustomWord(wordId: string): Promise<ApiResponse<{ removed: boolean }>>;
  exportCustom(): Promise<ApiResponse<LibraryCustomExport>>;
  importCustom(raw: unknown): Promise<ApiResponse<LibraryCustomImportResult>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
