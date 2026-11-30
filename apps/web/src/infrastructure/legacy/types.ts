/* 旧运行时的最小类型声明。
 * 只声明新适配器实际调用的成员，避免把整个旧实现类型化。
 */

export interface LegacyResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string } | null;
  meta?: { requestId?: string };
}

export interface LegacyDictEntry {
  entryId?: string;
  id?: string;
  lang?: string;
  headword?: string;
  spelling?: string;
  kana?: string;
  reading?: string;
  romaji?: string;
  levels?: string[];
  primaryZh?: string;
  shortDef?: string;
  senses?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

/** Dict.entry 的原始响应：词条本体、首义与关系图分开返回。 */
export interface LegacyDictEntryPayload {
  entry: LegacyDictEntry;
  primary?: Record<string, unknown> | null;
  relations?: unknown;
}

export interface LegacyDictHit {
  entry: LegacyDictEntry;
  score?: number;
  confidence?: 'high' | 'medium' | 'low';
  matched?: string;
  reasons?: string[];
  [key: string]: unknown;
}

export interface LegacySuggestionItem {
  entry: LegacyDictEntry;
  score?: number;
  matched?: string;
  channel?: string;
  tier?: string;
  reasons?: string[];
}

export interface LegacySuggestData {
  query?: string;
  items?: LegacySuggestionItem[];
  total?: number;
  [key: string]: unknown;
}

export interface LegacyDictSearchData {
  query?: string;
  detected?: string;
  total?: number;
  offset?: number;
  limit?: number;
  results?: LegacyDictHit[];
  degraded?: boolean;
  notes?: string[];
  codes?: string[];
  took?: number;
  [key: string]: unknown;
}

export interface LegacyGradeThreshold {
  grade: string;
  min: number;
  tone: string;
  note: string;
}

export interface LegacyScoringItem {
  wordId: string;
  submitted: boolean;
  skipped?: boolean;
  correct?: boolean;
  hintUsed?: boolean;
  question?: { type?: string; difficulty?: number } | null;
}

export interface LegacyScoringSession {
  kind?: string;
  items: LegacyScoringItem[];
  wrongCount?: number;
  skipCount?: number;
  hintCount?: number;
}

export interface LegacyGradeResult {
  score: number;
  grade: string;
  earned: number;
  total: number;
  breakdown: Array<Record<string, unknown>>;
}

export interface LegacyProgress {
  wordId?: string;
  mastery?: number;
  dueAt?: number;
  intervalDays?: number;
  streak?: number;
  formalWrong?: number;
  formalCorrect?: number;
  formalAttempts?: number;
  notifWrong?: number;
  notifCorrect?: number;
  notifAttempts?: number;
  wrongTypes?: Record<string, number>;
  lastStudiedAt?: number;
  lastReviewedAt?: number;
  lastNotifAt?: number;
  createdAt?: number;
  updatedAt?: number;
  starred?: boolean;
  hidden?: boolean;
  hiddenAt?: number;
  subjective?: number;
  state?: string;
  lang?: string;
  [key: string]: unknown;
}

export interface LegacyQuestion {
  id?: string;
  type: string;
  typeLabel?: string;
  wordId?: string;
  lang?: string;
  difficulty?: number;
  mode?: string;
  inputMode?: string | null;
  audio?: boolean;
  audioText?: string | null;
  promptKind?: string;
  prompt?: string;
  promptSub?: string;
  question?: string;
  options?: Array<{ id: string; text: string }>;
  answerId?: string;
  answerText?: string;
  accept?: string[];
  hint?: string | null;
  example?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface LegacyWordExample {
  text?: string;
  trans?: string;
  transEn?: string;
  source?: string;
  scene?: string;
  [key: string]: unknown;
}

export interface LegacyWord {
  id: string;
  lang?: string;
  spelling?: string;
  normalizedSpelling?: string;
  kana?: string | null;
  romaji?: string | null;
  ipa?: string | null;
  pitch?: number | null;
  level?: string;
  pos?: string;
  freq?: number;
  senses?: Array<Record<string, unknown>>;
  example?: LegacyWordExample | null;
  forms?: string[];
  synonyms?: string[];
  antonyms?: string[];
  collocations?: string[];
  confusables?: string[];
  grammar?: string;
  senseGroups?: Array<[string, string[]]>;
  readings?: string[];
  audio?: { text?: string; [key: string]: unknown } | null;
  dicts?: string[];
  sourceId?: string;
  license?: string;
  reviewStatus?: string;
  generatedByAI?: boolean;
  kbItemId?: string;
  zhSource?: string;
  custom?: boolean;
  [key: string]: unknown;
}

export interface LegacyDictMeta {
  id: string;
  name?: string;
  lang?: string;
  kind?: string;
  level?: string;
  desc?: string;
  source?: string;
  license?: string;
  version?: string;
  [key: string]: unknown;
}

export interface LegacyDictStats {
  total: number;
  learned: number;
  unlearned: number;
  mastered: number;
  rate: number;
}

export interface LegacyStatsToday {
  correct: number;
  wrong: number;
  total: number;
  newWords: number;
  reviewWords: number;
}

export interface LegacyStats {
  dayKey: string;
  streak: number;
  exp: number;
  rank: { name: string; color: string; exp: number; nextAt: number | null; pct: number };
  learnedCount: number;
  masteredCount: number;
  totalWords: number;
  todayFormal: LegacyStatsToday;
  maxCombo: number;
  [key: string]: unknown;
}

export interface LegacyPlan {
  lang: string;
  dictId: string;
  dailyNew: number;
  dailyReview: number;
  order: string;
  startDate: string;
  endDate: string;
  weekdays: number[];
  paused: boolean;
  updatedAt: number;
  [key: string]: unknown;
}

export interface LegacyTodayLearned {
  day?: string;
  answered?: number;
  correct?: number;
  words?: number;
  newWords?: number;
  [key: string]: unknown;
}

export interface LegacyCustomWordInput {
  lang?: string;
  spelling?: string;
  kana?: string;
  ipa?: string;
  pos?: string;
  def?: string;
  example?: string;
  trans?: string;
  level?: string;
}

export interface LegacyCustomWordResult {
  ok: boolean;
  reason?: string;
  word?: LegacyWord;
}

export interface LegacyExamWordFilter {
  lang?: string;
  level?: string;
  type?: string;
  role?: 'stem' | 'answer' | 'option';
  minCount?: number;
  limit?: number;
}

export interface LegacyStore {
  boot(): void;
  db(): Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  allWords(): LegacyWord[];
  wordsOfDict(dictId: string): LegacyWord[];
  wordsOfLang(lang: string): LegacyWord[];
  examWords?(filter?: LegacyExamWordFilter): LegacyWord[];
  word(id: string): LegacyWord | null;
  prog(wordId: string): LegacyProgress;
  progOrNull(wordId: string): LegacyProgress | null;
  dict(id: string): LegacyDictMeta | null;
  dictStats(dictId: string): LegacyDictStats;
  plan(lang: string): LegacyPlan;
  stats(lang?: string): LegacyStats;
  todayLearned(lang: string): LegacyTodayLearned;
  learningDays(lang?: string): number;
  todayKey(at?: number): string;
  activeLang(): string;
  setActiveLang(lang: string): string;
  hiddenWords(lang: string): LegacyProgress[];
  customWords(): LegacyWord[];
  addCustomWord(raw: LegacyCustomWordInput): LegacyCustomWordResult;
  removeCustomWord(wordId: string): boolean;
  setHidden(wordId: string, hidden: boolean): LegacyProgress;
  setStarred(wordId: string, starred: boolean): LegacyProgress;
  setSubjective(wordId: string, level: number): LegacyProgress;
  settings(): Record<string, unknown>;
  patchSettings(patch: Record<string, unknown>): Record<string, unknown>;
  flush(): void;
  exportData(): unknown;
  importData(raw: unknown): unknown;
  resetData(): void;
}

export interface LegacyRelationEdge {
  id?: string;
  type?: string;
  entryId?: string | null;
  headword?: string;
  reading?: string;
  lang?: string;
  label?: string;
  source?: string;
  confidence?: number;
  resolved?: boolean;
  [key: string]: unknown;
}

export interface LegacyRelationsData {
  entryId?: string;
  headword?: string;
  lang?: string;
  groups?: Record<string, LegacyRelationEdge[]>;
  counts?: Record<string, number>;
  [key: string]: unknown;
}

export interface LegacyDict {
  init(opts?: Record<string, unknown>): LegacyResponse<Record<string, unknown>>;
  ready?: boolean | (() => boolean);
  warmup?(): unknown;
  search(query: string, opts?: Record<string, unknown>): LegacyResponse<LegacyDictSearchData>;
  suggest(query: string, opts?: Record<string, unknown>): LegacyResponse<LegacySuggestData>;
  entry(id: string): LegacyResponse<LegacyDictEntryPayload | null>;
  relations(id: string, opts?: Record<string, unknown>): LegacyResponse<LegacyRelationsData | null>;
  stats(): LegacyResponse<Record<string, unknown>>;
  reindex(opts?: Record<string, unknown>): LegacyResponse<Record<string, unknown>>;
  health(): LegacyResponse<Record<string, unknown>>;
}

export interface LegacyGrade {
  THRESHOLDS: LegacyGradeThreshold[];
  HINT_FACTOR: number;
  gradeFor(score: number): string;
  toneFor(grade: string): string;
  compute(session: LegacyScoringSession): LegacyGradeResult;
  extraEligible(session: LegacyScoringSession, result: LegacyGradeResult): boolean;
}

export interface LegacySrs {
  reviewWeight(progress: LegacyProgress, word: LegacyWord): number;
  schedule(progress: LegacyProgress, word: LegacyWord): number;
  dueCount(lang: string, progressList: LegacyProgress[]): number;
}

export interface LegacyQuestions {
  build(word: LegacyWord, pool: LegacyWord[], opts?: Record<string, unknown>): LegacyQuestion | null;
  make?(type: string, word: LegacyWord, pool: LegacyWord[], opts: Record<string, unknown>): LegacyQuestion | null;
  checkInput?(question: LegacyQuestion, text: string): boolean;
  check?(question: LegacyQuestion, payload: Record<string, unknown>): boolean;
  normalizeText?(text: string): string;
}

/* ---------------- AI 情景训练相关（旧运行时工具） ---------------- */

export interface LegacyToken {
  t: string;
  kind: string;
  s: number;
  e: number;
  [key: string]: unknown;
}

export interface LegacySegment {
  surface: string;
  start: number;
  end: number;
  kind: string;
  word?: LegacyWord | null;
  base?: string;
  baseKana?: string;
  kanjiForm?: string;
  reading?: string;
  pos?: string;
  type?: string;
  note?: string;
  meaning?: string;
  infl?: Record<string, unknown> | null;
  tokens?: LegacyToken[];
  [key: string]: unknown;
}

export interface LegacySegmentInfo {
  surface: string;
  base: string;
  kanji: string;
  reading: string;
  pos: string;
  meaning: string;
  senses: Array<Record<string, unknown>>;
  level: string;
  dicts: string[];
  mastery: string;
  infl: Record<string, unknown> | null;
  type: string;
  note: string;
  [key: string]: unknown;
}

export interface LegacyGrammarCard {
  id: string;
  name: string;
  form?: string;
  surface: string;
  formation: string;
  meaning: string;
  role: string;
  category: string;
  level: string;
  position: string;
  start?: number;
  end?: number;
  startGroup: number;
  endGroup: number;
  explanation: string;
  usage: string;
  example: string;
  exampleTranslation: string;
  similar?: string[];
  confusables?: string[];
  mistakes?: string[];
  [key: string]: unknown;
}

export interface LegacySentenceSay {
  text: string;
  spans: Array<{ start: number; end: number; gi: number }>;
  [key: string]: unknown;
}

export interface LegacyJaSeg {
  tokenize(text: string, lang: string): LegacyToken[];
  group(tokens: LegacyToken[], src: string): LegacySegment[];
  findTarget(groups: LegacySegment[], word: LegacyWord): number;
  infoOfGroup(group: LegacySegment): LegacySegmentInfo | null;
  senseView(word: LegacyWord, opts?: Record<string, unknown>): unknown;
  primaryDef(word: LegacyWord, pos?: string): string;
  sayOf(group: LegacySegment): string;
  sentenceSay(
    text: string,
    mask?: (gi: number, group: LegacySegment) => string | null
  ): LegacySentenceSay;
}

export interface LegacyAiGrammar {
  analyze(
    src: string,
    tokens: LegacyToken[],
    groups: LegacySegment[]
  ): LegacyGrammarCard[] & { basics?: LegacyGrammarCard[] };
}

export interface LegacySpeechBoundary {
  charIndex: number;
  charLength: number;
  at: number;
  [key: string]: unknown;
}

export interface LegacySpeechHandle {
  stop(): void;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
}

export interface LegacySpeechHandlers {
  onStart?(): void;
  onBoundary?(rec: LegacySpeechBoundary): void;
  onEnd?(): void;
  onError?(reason: string): void;
  onUnavailable?(reason: string): void;
}

export interface LegacyAudio {
  ttsAvailable(lang: string): boolean;
  speak(text: string, lang: string): boolean;
  play(name: string, opts?: Record<string, unknown>): unknown;
  jaPron(text: string): string;
  readSentence(text: string, lang: string, handlers?: LegacySpeechHandlers): LegacySpeechHandle | null;
}

export interface LegacySynWordLink {
  w: string;
  core?: string;
  scene?: string;
  register?: string;
  collocations?: string[];
  avoid?: string[];
  note?: string;
  wordId?: string | null;
  [key: string]: unknown;
}

export interface LegacySynDisplay {
  id: string;
  head: string;
  level?: string;
  lang: string;
  current: LegacySynWordLink;
  others: LegacySynWordLink[];
  total: number;
  canExpand: boolean;
  contrasts?: Array<{ a: string; b: string; can?: string; cannot?: string; [key: string]: unknown }>;
  examples?: Array<{ text: string; trans?: string; focus?: string; [key: string]: unknown }>;
  pitfalls?: string[];
  source?: string | null;
  [key: string]: unknown;
}

export interface LegacySyn {
  displayFor(word: LegacyWord, limit?: number): LegacySynDisplay | null;
  isFav(id: string): boolean;
  toggleFav(id: string): boolean;
}

export interface LegacyU {
  zhDef(sense: unknown, fallback?: string): string;
  clamp(value: number, min: number, max: number): number;
  pct(value: number, total: number): number;
}

export interface LegacyWF {
  Store: LegacyStore;
  Dict: LegacyDict;
  Grade: LegacyGrade;
  SRS: LegacySrs;
  Questions?: LegacyQuestions;
  JaSeg?: LegacyJaSeg;
  AiGrammar?: LegacyAiGrammar;
  Audio?: LegacyAudio;
  Syn?: LegacySyn;
  U?: LegacyU;
  SENT_ZH?: Record<string, Record<string, string>>;
  DICTS?: LegacyDictMeta[];
  [key: string]: unknown;
}

declare global {
  interface Window {
    WF?: LegacyWF;
  }
}

export function getLegacyWF(): LegacyWF {
  const wf = window.WF;
  if (!wf || !wf.Store || !wf.Dict || !wf.Grade || !wf.SRS) {
    throw new Error('旧运行时尚未加载完成');
  }
  return wf;
}
