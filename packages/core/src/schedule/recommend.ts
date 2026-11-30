/* 智能自由学习决策引擎（阶段 4 从 js/recommend.js 原样迁入，唯一权威实现）。
 * 六个维度：记忆状态 / 近期状态 / 时间习惯 / 当日状态 / 兴趣主题 / 长期能力。
 * 只输出一个主推荐和少量替代方案；数量与难度都只是建议，用户可随时修改。
 * 本模块不访问 Dexie / 旧运行时，数据由基础设施层通过 RecommendSource 注入。
 */

import { reviewWeight, type SrsProgress } from '../srs';

const DAY = 86_400_000;

export interface RecommendMood {
  id: string;
  name: string;
  hint: string;
}

export const MOODS: readonly RecommendMood[] = [
  { id: 'light', name: '轻松一点', hint: '少量熟悉词与简单题' },
  { id: 'good', name: '状态不错', hint: '新词与复习均衡' },
  { id: 'challenge', name: '想挑战一下', hint: '更难一点，随时可退' },
  { id: 'review', name: '只想复习', hint: '今天不加新词' },
  { id: 'new', name: '想学点新东西', hint: '以新词为主' },
  { id: 'numb', name: '不想动脑', hint: '只做简单的旧词' }
];

export const DIFF_NAME: Record<string, string> = { easy: '轻松', normal: '适中', hard: '进阶' };

export interface RecommendWord {
  id: string;
  spelling?: string;
  level?: string;
  dicts?: string[];
  example?: { text?: string; [key: string]: unknown } | null;
  synonyms?: unknown[];
  antonyms?: unknown[];
  confusables?: unknown[];
  [key: string]: unknown;
}

export interface RecommendProgress extends SrsProgress {
  wordId: string;
}

export interface RecommendEvent {
  lang?: string;
  at?: number;
  correct?: boolean;
  skipped?: boolean;
  ms?: number;
  type?: string;
  source?: string;
}

export interface RecommendSession {
  lang?: string;
  startAt?: number;
  items?: Array<{ submitted?: boolean; wordId?: string }>;
  maxCombo?: number;
  cfg?: RecommendCfg;
}

export interface RecommendDict {
  id: string;
  name?: string;
  lang?: string;
  kind?: string;
  desc?: string;
}

export interface RecommendPlan {
  dictId?: string;
  [key: string]: unknown;
}

export interface RecommendCfg {
  type?: string;
  title?: string;
  reason?: string;
  resume?: boolean;
  count?: number;
  mix?: 'mix' | 'new' | 'review' | 'wrong' | 'explore';
  ratio?: { n?: number; r?: number; w?: number };
  scope?: '' | 'topic';
  dictId?: string;
  exclude?: Record<string, 1>;
  rich?: '' | 'relation' | 'scene';
  difficulty?: 'easy' | 'normal' | 'hard';
  forceTypes?: string[];
  order?: 'random';
  kbQuiz?: string;
  kbQuizSet?: boolean;
}

/** 推荐引擎的数据源：由基础设施层把真实进度、事件、会话与词库注入。 */
export interface RecommendSource {
  lang: string;
  now?: number;
  mood?: string;
  plan: RecommendPlan | null;
  progress: RecommendProgress[];
  events: RecommendEvent[];
  sessions: RecommendSession[];
  interest?: Record<string, number>;
  freeStats?: { pauses?: number; adds?: number; cuts?: number } | null;
  recLog?: Array<{ lang?: string; type?: string; at?: number }>;
  dicts?: RecommendDict[];
  wordOf: (id: string) => RecommendWord | null | undefined;
  wordsOfDict: (dictId: string) => RecommendWord[];
  progOf: (wordId: string) => RecommendProgress | null | undefined;
  dictOf?: (dictId: string) => RecommendDict | null | undefined;
  ttsAvailable?: boolean;
  kb?: { count: number; dictId: string; dictName?: string } | null;
  syn?: { id: string; title: string; note: string; count: number; favorites?: number } | null;
  kbQuiz?: { count: number; label?: string } | null;
}

export interface RecommendTypeStat {
  bucket: string;
  total: number;
  correct: number;
  accuracy: number;
}

export interface RecommendContext {
  lang: string;
  now: number;
  mood: string;
  plan: RecommendPlan;
  memory: {
    learned: number;
    due: number;
    overdue: number;
    longUnseen: number;
    mastered: number;
    wrong: RecommendProgress[];
    wrongCount: number;
    scene: number;
    newAvailable: number;
  };
  recent: {
    acc: number | null;
    answered: number;
    avgMs: number;
    typical: number;
    dailyTypical: number;
    maxCombo: number;
    activeDays: number;
    pauses: number;
    adds: number;
    cuts: number;
    lastAt: number;
  };
  time: {
    hours: number[];
    peakHour: number;
    peakN: number;
    currentHour: number;
    acceptedAtHour: number;
  };
  interest: Record<string, number>;
  ability: {
    typeStats: RecommendTypeStat[];
    levels: Record<string, number>;
    trend: number | null;
  };
}

export interface RecommendComp {
  new: number;
  review: number;
  wrong: number;
}

export interface RecommendPickedItem {
  wordId: string;
  kind: 'new' | 'review';
  wrong?: boolean;
}

export interface RecommendPickResult {
  items: RecommendPickedItem[];
  comp: RecommendComp;
}

export interface RecommendModel {
  source: RecommendSource;
  lang: string;
  ctx: RecommendContext;
  now: number;
  learned: RecommendProgress[];
  byRisk: RecommendProgress[];
  byMastery: RecommendProgress[];
  byWeak: RecommendProgress[];
  wrong: RecommendProgress[];
  news: RecommendWord[];
  newsAsc: RecommendWord[];
  newsDesc: RecommendWord[];
  dictId: string;
}

export interface RecommendForecast {
  total: number;
  newCount: number;
  reviewCount: number;
  wrongCount: number;
  eta: number;
  basis: string[];
  mood: string;
  base: number;
}

export interface RecommendProposal {
  id: string;
  type: string;
  title: string;
  reason: string;
  why: string;
  count: number;
  eta: number;
  difficulty: string;
  comp: RecommendComp;
  score: number;
  cfg: RecommendCfg;
}

export interface RecommendDeck {
  lang: string;
  ctx: RecommendContext;
  mood: string;
  forecast: RecommendForecast;
  primary: RecommendProposal | null;
  alternates: RecommendProposal[];
  all: RecommendProposal[];
}

export interface RecommendTopic extends RecommendDict {
  score: number;
  newCount: number;
  reviewCount: number;
  total: number;
}

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

function median(arr: number[]): number {
  if (!arr || !arr.length) return 0;
  const a = arr.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export function moodName(id: string): string {
  for (const mood of MOODS) if (mood.id === id) return mood.name;
  return '';
}

function isLearned(p: RecommendProgress | null | undefined): boolean {
  return !!(p && p.state && p.state !== 'new');
}

function dayKey(at: number): string {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function bucketOf(type: string | undefined): string {
  if (type === 'listen-word' || type === 'listening') return 'listening';
  if (type === 'spell' || type === 'typing') return 'spelling';
  if (type === 'synonym' || type === 'antonym' || type === 'confusable' || type === 'relation') {
    return 'relation';
  }
  if (type === 'cloze' || type === 'context') return 'cloze';
  return 'meaning';
}

function pct(n: number): string {
  return Math.round(n * 100) + '%';
}

/** 六维上下文：与旧 js/recommend.js:context 口径一致。 */
export function buildRecommendContext(source: RecommendSource): RecommendContext {
  const now = source.now === undefined ? Date.now() : source.now;
  const lang = source.lang;
  const plan = source.plan || {};
  const learned: RecommendProgress[] = [];
  const wrong: RecommendProgress[] = [];
  let due = 0;
  let overdue = 0;
  let longUnseen = 0;
  let scene = 0;
  let mastered = 0;

  source.progress.forEach((p) => {
    if (!isLearned(p) || p.hidden) return;
    const word = source.wordOf(p.wordId);
    if (!word) return;
    learned.push(p);
    if (p.state === 'mastered') mastered++;
    if (!p.dueAt || p.dueAt <= now) due++;
    if (p.dueAt && p.dueAt < now - DAY) overdue++;
    if (now - (p.lastStudiedAt || (p as { firstLearnedAt?: number }).firstLearnedAt || 0) > 14 * DAY) {
      longUnseen++;
    }
    if ((p.formalWrong || 0) + (p.notifWrong || 0) > 0) wrong.push(p);
    if (word.example && word.example.text) scene++;
  });
  wrong.sort((a, b) => (b.formalWrong || 0) - (a.formalWrong || 0));

  const events = source.events.filter((e) => e.lang === lang && !e.skipped);
  const recentFrom = now - 7 * DAY;
  const recentEvs = events.filter((e) => (e.at || 0) >= recentFrom);
  let correct = 0;
  const corpusMs: number[] = [];
  recentEvs.forEach((e) => {
    if (e.correct) correct++;
    if ((e.ms || 0) > 0) corpusMs.push(e.ms as number);
  });

  const sessions = source.sessions
    .filter((s) => s && s.lang === lang && s.startAt)
    .sort((a, b) => (b.startAt || 0) - (a.startAt || 0));
  const sizes: number[] = [];
  sessions.slice(0, 10).forEach((s) => {
    const n = (s.items || []).filter((it) => it.submitted).length;
    if (n > 0) sizes.push(n);
  });
  let lastAt = sessions.length ? sessions[0].startAt || 0 : 0;
  events.forEach((e) => {
    if ((e.at || 0) > lastAt) lastAt = e.at || 0;
  });
  let maxCombo = 0;
  sessions.slice(0, 10).forEach((s) => {
    if ((s.maxCombo || 0) > maxCombo) maxCombo = s.maxCombo as number;
  });

  const hourCount: number[] = new Array(24).fill(0);
  events.forEach((e) => {
    if ((e.at || 0) >= now - 30 * DAY) hourCount[new Date(e.at as number).getHours()]++;
  });
  let peakHour = -1;
  let peakN = 0;
  for (let i = 0; i < 24; i += 1) {
    if (hourCount[i] > peakN) {
      peakN = hourCount[i];
      peakHour = i;
    }
  }

  const typeMap: Record<string, RecommendTypeStat> = {};
  events.forEach((e) => {
    const bucket = bucketOf(e.type);
    const t = typeMap[bucket] || (typeMap[bucket] = { bucket, total: 0, correct: 0, accuracy: 0 });
    t.total++;
    if (e.correct) t.correct++;
  });
  const typeStats = Object.keys(typeMap).map((key) => {
    const t = typeMap[key];
    t.accuracy = t.total ? t.correct / t.total : 0;
    return t;
  });
  typeStats.sort((a, b) => a.accuracy - b.accuracy);

  const days: Record<string, number> = {};
  events.forEach((e) => {
    if ((e.at || 0) >= now - 14 * DAY) days[dayKey(e.at as number)] = 1;
  });
  const recentDays: Record<string, number> = {};
  recentEvs.forEach((e) => {
    const key = dayKey(e.at as number);
    recentDays[key] = (recentDays[key] || 0) + 1;
  });
  const recentCounts = Object.keys(recentDays).map((key) => recentDays[key]);

  const newAvailable = countNew(source, plan.dictId || '');
  const freeStats = source.freeStats || {};

  return {
    lang,
    now,
    mood: source.mood || '',
    plan,
    memory: {
      learned: learned.length,
      due,
      overdue,
      longUnseen,
      mastered,
      wrong,
      wrongCount: wrong.length,
      scene,
      newAvailable
    },
    recent: {
      acc: recentEvs.length ? correct / recentEvs.length : null,
      answered: recentEvs.length,
      avgMs: corpusMs.length ? median(corpusMs) : 0,
      typical: sizes.length ? Math.round(median(sizes)) : 0,
      dailyTypical: recentCounts.length ? Math.round(median(recentCounts)) : 0,
      maxCombo,
      activeDays: Object.keys(days).length,
      pauses: freeStats.pauses || 0,
      adds: freeStats.adds || 0,
      cuts: freeStats.cuts || 0,
      lastAt
    },
    time: {
      hours: hourCount,
      peakHour: peakN >= 3 ? peakHour : -1,
      peakN,
      currentHour: new Date().getHours(),
      acceptedAtHour: acceptedAtHour(source, lang, new Date().getHours())
    },
    interest: source.interest || {},
    ability: {
      typeStats,
      levels: levelDistribution(source, learned),
      trend: trendOf(events, now)
    }
  };
}

function countNew(source: RecommendSource, dictId: string): number {
  return source.wordsOfDict(dictId).filter((word) => {
    const p = source.progOf(word.id);
    return !p || (p.state === 'new' && !p.hidden);
  }).length;
}

function levelDistribution(
  source: RecommendSource,
  learned: RecommendProgress[]
): Record<string, number> {
  const out: Record<string, number> = {};
  learned.forEach((p) => {
    const word = source.wordOf(p.wordId);
    const level = (word && word.level) || '未分级';
    out[level] = (out[level] || 0) + 1;
  });
  return out;
}

function trendOf(events: RecommendEvent[], now: number): number | null {
  const acc = (from: number, to: number): number | null => {
    const list = events.filter((e) => (e.at || 0) >= from && (e.at || 0) < to);
    if (list.length < 5) return null;
    const correct = list.filter((e) => e.correct).length;
    return correct / list.length;
  };
  const a = acc(now - 7 * DAY, now);
  const b = acc(now - 14 * DAY, now - 7 * DAY);
  return a !== null && b !== null ? a - b : null;
}

function acceptedAtHour(source: RecommendSource, lang: string, hour: number): number {
  let n = 0;
  (source.recLog || []).forEach((record) => {
    if (record.lang !== lang || record.type !== 'start') return;
    const h = new Date(record.at || 0).getHours();
    if (Math.abs(h - hour) <= 1) n++;
  });
  return n;
}

/** 候选池：学到什么程度、风险多高、哪些是错词、当前词书还有哪些新词。 */
export function buildRecommendModel(source: RecommendSource): RecommendModel {
  const ctx = buildRecommendContext(source);
  const now = ctx.now;
  const learned: RecommendProgress[] = [];
  source.progress.forEach((p) => {
    if (!isLearned(p) || p.hidden) return;
    if (!source.wordOf(p.wordId)) return;
    learned.push(p);
  });
  const risk: Record<string, number> = {};
  const mastery: Record<string, number> = {};
  const weak: Record<string, number> = {};
  learned.forEach((p) => {
    risk[p.wordId] = riskOf(p);
    mastery[p.wordId] = p.mastery || 0;
    weak[p.wordId] = (p.formalWrong || 0) * 10 + (100 - (p.mastery || 0)) * 0.4;
  });
  const byRisk = learned.slice().sort((a, b) => risk[b.wordId] - risk[a.wordId]);
  const byMastery = learned.slice().sort((a, b) => mastery[b.wordId] - mastery[a.wordId]);
  const byWeak = learned.slice().sort((a, b) => weak[b.wordId] - weak[a.wordId]);
  const wrong = learned
    .filter((p) => (p.formalWrong || 0) > 0)
    .sort((a, b) => (b.formalWrong || 0) - (a.formalWrong || 0));
  const dictId = ctx.plan.dictId || '';
  const news = newWordsOf(source, dictId);

  return {
    source,
    lang: source.lang,
    ctx,
    now,
    learned,
    byRisk,
    byMastery,
    byWeak,
    wrong,
    news,
    newsAsc: sortWords(news, 'easy', false),
    newsDesc: sortWords(news, 'hard', false),
    dictId
  };
}

function riskOf(progress: RecommendProgress): number {
  try {
    return reviewWeight(progress, Date.now());
  } catch {
    return 100 - (progress.mastery || 0);
  }
}

function newWordsOf(
  source: RecommendSource,
  dictId: string,
  exclude?: Record<string, 1>
): RecommendWord[] {
  const out: RecommendWord[] = [];
  source.wordsOfDict(dictId).forEach((word) => {
    if (exclude && exclude[word.id]) return;
    const p = source.progOf(word.id);
    if (!p) {
      out.push(word);
      return;
    }
    if (p.state === 'new' && !p.hidden) out.push(word);
  });
  return out;
}

function inDict(word: RecommendWord | null | undefined, dictId: string): boolean {
  return !!(word && word.dicts && word.dicts.indexOf(dictId) >= 0);
}

function hasRelation(word: RecommendWord | null | undefined): boolean {
  return !!(
    word &&
    ((word.synonyms && word.synonyms.length) ||
      (word.antonyms && word.antonyms.length) ||
      (word.confusables && word.confusables.length))
  );
}

function sortWords(
  list: RecommendWord[],
  difficulty: string | undefined,
  random: boolean,
  rand: () => number = Math.random
): RecommendWord[] {
  const arr = list.slice();
  if (random) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }
  if (difficulty === 'easy') {
    arr.sort((a, b) => (a.spelling || '').length - (b.spelling || '').length);
  } else if (difficulty === 'hard') {
    arr.sort((a, b) => (b.spelling || '').length - (a.spelling || '').length);
  }
  return arr;
}

function richOk(word: RecommendWord | null | undefined, rich: string): boolean {
  if (!rich) return true;
  if (!word) return false;
  if (rich === 'relation') return hasRelation(word);
  if (rich === 'scene') return !!(word.example && word.example.text);
  return true;
}

function filterProgress(
  list: RecommendProgress[],
  source: RecommendSource,
  rich: string
): RecommendProgress[] {
  if (!rich) return list;
  return list.filter((p) => richOk(source.wordOf(p.wordId), rich));
}

/** 按候选池挑选词条：预算、回填、交错顺序与旧实现一致。 */
export function pickFromModel(
  model: RecommendModel,
  cfg: RecommendCfg = {},
  random: () => number = Math.random
): RecommendPickResult {
  const source = model.source;
  const wordOf = source.wordOf;
  const count = clamp(Math.round(cfg.count || 10), 1, 60);
  const mix = cfg.mix || 'mix';
  const scoped = cfg.scope === 'topic';
  const dictId = cfg.dictId || model.dictId;
  const exclude = cfg.exclude || {};
  const rich = cfg.rich || '';
  const difficulty = cfg.difficulty || 'normal';

  let learned = model.learned;
  if (scoped) {
    learned = learned.filter((p) => inDict(wordOf(p.wordId), dictId));
  }
  let riskList: RecommendProgress[];
  let masteryList: RecommendProgress[];
  let weakList: RecommendProgress[];
  let wrongList: RecommendProgress[];
  if (!scoped && dictId === model.dictId) {
    riskList = model.byRisk;
    masteryList = model.byMastery;
    weakList = model.byWeak;
    wrongList = model.wrong;
  } else {
    riskList = learned
      .slice()
      .sort((a, b) => riskOf(b) - riskOf(a));
    masteryList = learned.slice().sort((a, b) => (b.mastery || 0) - (a.mastery || 0));
    weakList = learned.slice().sort((a, b) => {
      const wa = (a.formalWrong || 0) * 10 + (100 - (a.mastery || 0)) * 0.4;
      const wb = (b.formalWrong || 0) * 10 + (100 - (b.mastery || 0)) * 0.4;
      return wb - wa;
    });
    wrongList = weakList.filter((p) => (p.formalWrong || 0) > 0);
  }
  let reviewSource =
    difficulty === 'easy' ? masteryList : difficulty === 'hard' ? weakList : riskList;
  reviewSource = filterProgress(reviewSource, source, rich);
  wrongList = filterProgress(wrongList, source, rich).filter((p) => !exclude[p.wordId]);

  let news: RecommendWord[];
  if (dictId === model.dictId) {
    news = difficulty === 'easy' ? model.newsAsc : difficulty === 'hard' ? model.newsDesc : model.news;
    if (exclude && Object.keys(exclude).length) {
      news = news.filter((w) => !exclude[w.id]);
    }
  } else {
    news = sortWords(newWordsOf(source, dictId, exclude), difficulty, false, random);
  }
  if (rich) news = news.filter((w) => richOk(w, rich));

  const budget = { n: 0, r: 0, w: 0 };
  if (mix === 'new') budget.n = count;
  else if (mix === 'review') budget.r = count;
  else if (mix === 'wrong') budget.w = count;
  else if (mix === 'explore') {
    budget.n = Math.round(count * 0.5);
    budget.r = count - budget.n;
  } else {
    const ratio = cfg.ratio || { n: 0.4, r: 0.4, w: 0.2 };
    budget.n = Math.round(count * (ratio.n || 0));
    budget.r = Math.round(count * (ratio.r || 0));
    budget.w = Math.max(0, count - budget.n - budget.r);
  }

  const groups: Record<'new' | 'review' | 'wrong', RecommendPickedItem[]> = {
    new: [],
    review: [],
    wrong: []
  };
  const seen: Record<string, 1> = {};
  const take = (list: Array<RecommendProgress | RecommendWord>, kind: 'new' | 'review' | 'wrong', n: number): number => {
    let added = 0;
    for (let i = 0; i < list.length && added < n; i += 1) {
      const entry = list[i] as RecommendProgress & RecommendWord;
      const id = entry.wordId || entry.id;
      if (!id || exclude[id]) continue;
      if (seen[id]) continue;
      seen[id] = 1;
      groups[kind].push(
        kind === 'new'
          ? { wordId: id, kind: 'new' }
          : { wordId: id, kind: 'review', wrong: kind === 'wrong' }
      );
      added++;
    }
    return added;
  };

  take(news, 'new', budget.n);
  take(reviewSource, 'review', budget.r);
  take(wrongList, 'wrong', budget.w);

  const order: Array<'new' | 'review' | 'wrong'> =
    mix === 'new'
      ? ['new']
      : mix === 'review'
        ? ['review']
        : mix === 'wrong'
          ? ['wrong']
          : ['review', 'new', 'wrong'];
  let guard = 0;
  while (groups.new.length + groups.review.length + groups.wrong.length < count && guard < 6) {
    guard++;
    const before = groups.new.length + groups.review.length + groups.wrong.length;
    for (const key of order) {
      const left = count - (groups.new.length + groups.review.length + groups.wrong.length);
      if (left <= 0) break;
      if (key === 'new') take(news, 'new', left);
      else if (key === 'review') take(reviewSource, 'review', left);
      else take(wrongList, 'wrong', left);
    }
    if (groups.new.length + groups.review.length + groups.wrong.length === before) break;
  }

  let out: RecommendPickedItem[];
  if (cfg.order === 'random' || mix === 'explore') {
    out = groups.new.concat(groups.review, groups.wrong);
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
  } else {
    out = [];
    const idx = { new: 0, review: 0, wrong: 0 };
    const total = groups.new.length + groups.review.length + groups.wrong.length;
    while (out.length < total) {
      let moved = false;
      (['new', 'review', 'wrong'] as const).forEach((key) => {
        if (out.length >= total) return;
        const group = groups[key];
        if (idx[key] < group.length) {
          out.push(group[idx[key]]);
          idx[key]++;
          moved = true;
        }
      });
      if (!moved) break;
    }
  }

  const comp: RecommendComp = { new: 0, review: 0, wrong: 0 };
  out.forEach((item) => {
    if (item.kind === 'new') comp.new++;
    else if (item.wrong) comp.wrong++;
    else comp.review++;
  });
  return { items: out, comp };
}

/** 动态学习量：按状态分配新词 / 复习 / 错词，数量不足时先补复习再补新词。 */
export function splitFor(
  ctx: RecommendContext,
  mood: string,
  total: number
): { n: number; r: number; w: number } {
  const d = { n: 0, r: 0, w: 0 };
  if (mood === 'review') d.r = total;
  else if (mood === 'new') {
    d.n = Math.round(total * 0.8);
    d.r = total - d.n;
  } else if (mood === 'numb') d.r = total;
  else if (mood === 'light') {
    d.r = Math.round(total * 0.7);
    d.w = total - d.r;
  } else if (mood === 'challenge') {
    d.n = Math.round(total * 0.4);
    d.r = Math.round(total * 0.35);
    d.w = total - d.n - d.r;
  } else {
    d.n = Math.round(total * 0.4);
    d.r = Math.round(total * 0.4);
    d.w = total - d.n - d.r;
  }
  const avail = {
    n: ctx.memory.newAvailable,
    r: ctx.memory.learned,
    w: ctx.memory.wrongCount
  };
  d.n = clamp(d.n, 0, avail.n);
  d.r = clamp(d.r, 0, avail.r);
  d.w = clamp(d.w, 0, avail.w);
  let left = total - (d.n + d.r + d.w);
  let guard = 0;
  while (left > 0 && guard < 80) {
    guard++;
    let added = false;
    (['r', 'n', 'w'] as const).forEach((key) => {
      if (left <= 0) return;
      if (d[key] < avail[key]) {
        d[key]++;
        left--;
        added = true;
      }
    });
    if (!added) break;
  }
  return d;
}

/** 学习量预测：与旧 forecast 一致，供计划页与推荐卡片共用。 */
export function forecast(
  source: RecommendSource,
  moodId?: string,
  ctx?: RecommendContext
): RecommendForecast {
  const context = ctx || buildRecommendContext(source);
  const mood = moodId === undefined ? context.mood || '' : moodId;
  const typical = context.recent.typical;
  const dailyTypical = context.recent.dailyTypical;
  const base = typical || dailyTypical || (context.memory.learned < 20 ? 8 : 10);
  let factor = 1;
  if (mood === 'light') factor = 0.6;
  else if (mood === 'numb') factor = 0.5;
  else if (mood === 'challenge') factor = 1.35;
  else if (mood === 'review') factor = 0.8;
  else if (mood === 'new') factor = 1.05;
  if (context.recent.adds >= 2 && context.recent.adds > context.recent.cuts) factor *= 1.08;
  else if (context.recent.cuts >= 2 && context.recent.cuts > context.recent.adds) factor *= 0.92;
  if (context.recent.acc !== null && context.recent.acc < 0.6) factor *= 0.9;
  else if (context.recent.acc !== null && context.recent.acc > 0.85) factor *= 1.05;
  let want = clamp(Math.round(base * factor), 3, 40);
  if (context.memory.learned < 10 && want > 10) want = 10;
  const d = splitFor(context, mood, want);
  const total = d.n + d.r + d.w;
  const sec = context.recent.avgMs ? clamp(context.recent.avgMs / 1000, 6, 40) : 12;
  const eta = Math.max(1, Math.round((total * sec) / 60));

  const basis: string[] = [];
  if (typical) basis.push(`你最近一轮通常学 ${typical} 个词`);
  else if (dailyTypical) basis.push(`最近几天平均每天答 ${dailyTypical} 题`);
  else basis.push('还没有固定习惯，先从少量开始');
  if (context.memory.due > 0) basis.push(`当前有 ${context.memory.due} 个词需要复习`);
  if (mood) basis.push(`今日状态：${moodName(mood)}`);
  return {
    total,
    newCount: d.n,
    reviewCount: d.r,
    wrongCount: d.w,
    eta,
    basis,
    mood,
    base
  };
}

export function topicDicts(source: RecommendSource): RecommendDict[] {
  return (source.dicts || []).filter(
    (dict) => dict.lang === source.lang && (dict.kind === '专题' || dict.kind === '考试')
  );
}

export function topicAvail(
  source: RecommendSource,
  dictId: string
): { new: number; review: number; total: number } {
  let n = 0;
  let r = 0;
  source.wordsOfDict(dictId).forEach((word) => {
    const p = source.progOf(word.id);
    if (!p || (p.state === 'new' && !p.hidden)) n++;
    else if (!p.hidden) r++;
  });
  return { new: n, review: r, total: n + r };
}

export function preferredTopic(source: RecommendSource): RecommendDict | null {
  const list = topicDicts(source);
  if (!list.length) return null;
  const ids: Record<string, 1> = {};
  list.forEach((dict) => {
    ids[dict.id] = 1;
  });
  const inter = source.interest || {};
  const affinity: Record<string, number> = {};
  source.progress.forEach((p) => {
    if (!isLearned(p) || p.hidden) return;
    const word = source.wordOf(p.wordId);
    if (!word || !word.dicts) return;
    word.dicts.forEach((dictId) => {
      if (!ids[dictId]) return;
      affinity[dictId] = (affinity[dictId] || 0) + 1 + (p.starred ? 3 : 0);
    });
  });
  let best: RecommendDict | null = null;
  let bestScore = -1;
  list.forEach((dict) => {
    const score = (inter[dict.id] || 0) * 4 + (affinity[dict.id] || 0);
    if (score > bestScore) {
      best = dict;
      bestScore = score;
    }
  });
  if (bestScore > 0) return best;
  const fallback = source.lang === 'ja' ? 'ja-daily' : 'cet4';
  for (const dict of list) if (dict.id === fallback) return dict;
  return list[0];
}

function typeAcc(ctx: RecommendContext, bucket: string): number | null {
  for (const stat of ctx.ability.typeStats) {
    if (stat.bucket === bucket) return stat.total >= 4 ? stat.accuracy : null;
  }
  return null;
}

function timeNote(ctx: RecommendContext): string {
  const peak = ctx.time.peakHour;
  const cur = ctx.time.currentHour;
  if (peak >= 0 && Math.abs(cur - peak) <= 1) {
    return `现在 ${cur} 点，是你过去常学习的时段（不代表现在有空，是否开始由你决定）`;
  }
  if (ctx.recent.lastAt && ctx.now - ctx.recent.lastAt >= 2 * DAY) {
    const d = Math.floor((ctx.now - ctx.recent.lastAt) / DAY);
    return `距上次学习 ${d} 天，先用少量词找回感觉`;
  }
  return '';
}

/** 15 类学习提案：分数只排序，不改变任何学习规则。 */
export function buildRecommendDeck(source: RecommendSource): RecommendDeck {
  const m = buildRecommendModel(source);
  const ctx = m.ctx;
  const mood = ctx.mood || '';
  const fc = forecast(source, mood, ctx);
  const acc = ctx.recent.acc;
  const accL = typeAcc(ctx, 'listening');
  const accS = typeAcc(ctx, 'spelling');
  const accR = typeAcc(ctx, 'relation');
  const due = ctx.memory.due;
  const wrongN = ctx.memory.wrongCount;
  const newN = ctx.memory.newAvailable;
  const learnedN = ctx.memory.learned;
  const dictName = (source.dictOf && source.dictOf(m.dictId)?.name) || '当前词书';
  const tNote = timeNote(ctx);
  const lastSess = ctx.recent.lastAt;
  const trend = ctx.ability.trend;
  const combo = ctx.recent.maxCombo || 0;
  const ttsOn = source.ttsAvailable !== false;

  const build = (o: {
    id: string;
    title: string;
    reason: string;
    why?: string;
    useTime?: boolean;
    cfg: RecommendCfg;
    score: number;
  }): RecommendProposal | null => {
    const cfg: RecommendCfg = { ...o.cfg };
    cfg.count = clamp(Math.round(cfg.count || fc.total || 8), 1, 60);
    const picked = pickFromModel(m, cfg);
    if (!picked.items.length) return null;
    const count = picked.items.length;
    const sec = ctx.recent.avgMs ? clamp(ctx.recent.avgMs / 1000, 6, 40) : 12;
    let why = o.why || '';
    if (tNote && o.useTime) why = why ? `${why}；${tNote}` : tNote;
    return {
      id: o.id,
      type: o.id,
      title: o.title,
      reason: o.reason,
      why,
      count,
      eta: Math.max(1, Math.round((count * sec) / 60)),
      difficulty: DIFF_NAME[cfg.difficulty || 'normal'],
      comp: picked.comp,
      score: o.score,
      cfg
    };
  };

  const list: RecommendProposal[] = [];
  const add = (proposal: RecommendProposal | null): void => {
    if (proposal) list.push(proposal);
  };

  add(
    build({
      id: 'easy',
      title: '轻松学习',
      reason:
        learnedN >= 3
          ? `从熟悉的词里抽 ${Math.max(3, Math.round(fc.total * 0.6))} 个，用简单题型热身`
          : '从最简单的词开始，先熟悉一下节奏',
      why:
        mood === 'numb' || mood === 'light'
          ? `你选了「${moodName(mood)}」，这次不安排难题`
          : '只用最基础的题型，答完就走，没有后续任务',
      cfg: {
        mix: learnedN >= 3 ? 'review' : 'new',
        difficulty: 'easy',
        forceTypes: ['meaning', 'reverse'],
        count: clamp(Math.round(fc.total * 0.6), 3, 20)
      },
      score:
        38 +
        (mood === 'numb' ? 35 : 0) +
        (mood === 'light' ? 26 : 0) -
        (mood === 'challenge' ? 20 : 0) +
        (learnedN >= 5 ? 8 : 0) +
        (trend !== null && trend < -0.05 ? 6 : 0)
    })
  );

  add(
    build({
      id: 'consolidate',
      title: '记忆巩固',
      reason: `复习 ${Math.max(3, Math.min(fc.total, learnedN))} 个最近学过、还没稳固的词`,
      why: '复习间隔按每个词自己的掌握度计算，不是统一天数',
      cfg: { mix: 'review', count: clamp(fc.total, 3, 20) },
      score:
        50 +
        (due > 0 ? 8 : 0) +
        (mood === 'good' ? 8 : 0) +
        (mood === 'review' ? 14 : 0) +
        (lastSess && ctx.now - lastSess >= 3 * DAY ? 6 : 0) +
        (trend !== null && trend < -0.05 ? 6 : 0)
    })
  );

  add(
    build({
      id: 'forgetting',
      title: '遗忘风险复习',
      reason:
        due > 0
          ? `有 ${due} 个词已经超过各自的复习间隔`
          : '挑出预计遗忘风险最高的几个词',
      why: '按真实答题记录与间隔模型排序，优先处理最容易忘的词',
      cfg: { mix: 'review', count: Math.min(learnedN, Math.max(4, Math.round(fc.total * 1.1))) },
      score:
        42 +
        Math.min(35, due * 3) +
        (mood === 'review' ? 20 : 0) +
        (ctx.memory.overdue > 0 ? 8 : 0)
    })
  );

  add(
    build({
      id: 'wrong',
      title: '错词专项',
      reason: `累计答错过的 ${wrongN} 个词，集中过一遍`,
      why: '只包含真实答错过的词，按错误次数排序',
      cfg: { mix: 'wrong', count: Math.min(wrongN, Math.max(3, Math.round(fc.total * 0.8))) },
      score: 34 + Math.min(30, wrongN * 4) + (mood === 'review' ? 12 : 0)
    })
  );

  add(
    build({
      id: 'new',
      title: '新词探索',
      reason: `「${dictName}」还有 ${newN} 个新词未开始`,
      why: '难度沿着当前词书顺序，不会突然跳到更高级',
      cfg: { mix: 'new', count: Math.min(newN, Math.max(3, fc.newCount || fc.total)) },
      score: 40 + (mood === 'new' ? 30 : 0) + (learnedN < 20 ? 12 : 0) + (newN > 0 ? 8 : 0)
    })
  );

  add(
    build({
      id: 'challenge',
      title: '难度挑战',
      reason:
        acc !== null
          ? `最近正确率 ${pct(acc)}，可以试一组更难的词与题型`
          : '试一组更难的词与题型',
      why: '这是可选提案，不会改变你的默认难度',
      useTime: true,
      cfg: {
        mix: 'mix',
        difficulty: 'hard',
        forceTypes: ['synonym', 'confusable', 'listen-word'],
        count: clamp(Math.max(6, Math.round(fc.total * 1.1)), 6, 24)
      },
      score:
        28 +
        (mood === 'challenge' ? 38 : 0) +
        (acc !== null && acc > 0.8 ? 10 : 0) -
        (mood === 'numb' ? 30 : 0) +
        (trend !== null && trend > 0.04 ? 6 : 0) +
        Math.min(5, Math.floor(combo / 10))
    })
  );

  if (ttsOn) {
    add(
      build({
        id: 'listening',
        title: '听力专项',
        reason:
          accL !== null
            ? `听力题正确率 ${pct(accL)}，专门练一组听音辨词`
            : '用听音辨词练一组，题量不多',
        why: '只改变题型，不改变你设定的学习范围',
        cfg: {
          mix: learnedN >= 5 ? 'review' : 'mix',
          forceTypes: ['listen-word', 'listen-meaning'],
          count: Math.max(3, Math.min(fc.total, learnedN + newN))
        },
        score: 34 + (accL !== null ? (1 - accL) * 40 : 8) + (mood === 'review' ? 6 : 0)
      })
    );
  }

  add(
    build({
      id: 'spelling',
      title: '拼写专项',
      reason:
        accS !== null ? `拼写题正确率 ${pct(accS)}，专门练一组拼写` : '用拼写题练一组，慢慢来',
      why: '拼写题会给出释义与读音，答错也不会扣任务',
      cfg: {
        mix: learnedN >= 5 ? 'review' : 'mix',
        forceTypes: ['spelling'],
        count: Math.max(3, Math.min(fc.total, learnedN + newN))
      },
      score: 33 + (accS !== null ? (1 - accS) * 40 : 8) + (mood === 'light' ? 2 : 0)
    })
  );

  add(
    build({
      id: 'relation',
      title: '词义辨析',
      reason: '把容易混淆、近义或反义的词放在一起辨析',
      why:
        accR !== null
          ? `辨析题正确率 ${pct(accR)}，值得单独练一小组`
          : '从词义关系入手，比孤立背词更稳',
      cfg: {
        mix: 'review',
        forceTypes: ['synonym', 'confusable'],
        rich: 'relation',
        count: Math.min(learnedN, Math.max(3, Math.round(fc.total * 0.8)))
      },
      score: 32 + (accR !== null ? (1 - accR) * 45 : 6) + (mood === 'review' ? 6 : 0)
    })
  );

  add(
    build({
      id: 'scene',
      title: '情景学习',
      reason: `用例句和真实场景记 ${Math.max(3, Math.min(fc.total, ctx.memory.scene))} 个词`,
      why: '只挑有例句的词，在句子里理解用法',
      cfg: {
        mix: 'review',
        forceTypes: ['cloze', 'context'],
        rich: 'scene',
        count: Math.min(ctx.memory.scene, Math.max(3, fc.total))
      },
      score: 34 + (mood === 'light' ? 6 : 0) + (mood === 'numb' ? 8 : 0)
    })
  );

  const topic = preferredTopic(source);
  if (topic) {
    const ta = topicAvail(source, topic.id);
    const tScore = (ctx.interest[topic.id] || 0) * 6;
    add(
      build({
        id: 'topic',
        title: `主题学习 · ${topic.name || topic.id}`,
        reason: `「${topic.name || topic.id}」词表里还有 ${ta.new} 个新词、${ta.review} 个已学词`,
        why: tScore > 0 ? '你最近主动选过这个主题' : '词表来自已登记、可追溯的现有词库',
        cfg: {
          mix: 'mix',
          scope: 'topic',
          dictId: topic.id,
          count: Math.min(ta.total, Math.max(3, fc.total))
        },
        score: 34 + Math.min(25, tScore) + (mood === 'good' ? 6 : 0) + (ta.new > 0 ? 4 : 0)
      })
    );
  }

  /* 知识库新增知识只进入可选提案池，不自动增加每日学习任务。 */
  if (source.kb && source.kb.count > 0) {
    add(
      build({
        id: 'kb-new',
        title: `知识库新词 · ${source.kb.dictName || '开放语料'}`,
        reason: `知识库新增 ${source.kb.count} 个已校验词汇`,
        why: '来自开放语料的知识条目，来源与校验状态可在知识库追溯',
        cfg: {
          mix: 'mix',
          scope: 'topic',
          dictId: source.kb.dictId,
          count: Math.min(source.kb.count, Math.max(3, Math.round(fc.total * 0.8)))
        },
        score: 36 + (mood === 'new' ? 12 : 0) + Math.min(8, source.kb.count)
      })
    );
  }
  if (source.syn && source.syn.count > 0) {
    list.push({
      id: 'kb-syn',
      type: 'kb-syn',
      title: `近义词辨析 · ${source.syn.title}`,
      reason: `对比 ${source.syn.note} 的实际用法差别`,
      why: '编辑整理并逐题校验；只作为可选练习，不写入每日学习任务',
      count: Math.min(6, source.syn.count),
      eta: Math.max(1, Math.round(Math.min(6, source.syn.count) * 0.5)),
      difficulty: '适中',
      comp: { new: 0, review: 0, wrong: 0 },
      score:
        33 + (mood === 'review' ? 6 : 0) + Math.min(10, (source.syn.favorites || 0) * 3),
      cfg: { kbQuiz: source.syn.id, count: Math.min(6, source.syn.count) }
    });
  }
  if (source.kbQuiz && source.kbQuiz.count > 0) {
    list.push({
      id: 'kb-quiz',
      type: 'kb-quiz',
      title: '知识库配套练习',
      reason: `${source.kbQuiz.label ? `${source.kbQuiz.label} 等 ` : ''}${source.kbQuiz.count} 道已校验题目`,
      why: '题目只关联知识库已验证条目，答完只记知识库统计',
      count: source.kbQuiz.count,
      eta: Math.max(1, Math.round(source.kbQuiz.count * 0.5)),
      difficulty: '适中',
      comp: { new: 0, review: 0, wrong: 0 },
      score: 31 + (mood === 'good' ? 4 : 0),
      cfg: { kbQuizSet: true, count: source.kbQuiz.count }
    });
  }

  add(
    build({
      id: 'mixed',
      title: '混合训练',
      reason: '新词、复习和错词按当前状态混合',
      why: fc.basis.slice(0, 2).join('；'),
      cfg: { mix: 'mix', count: fc.total || 8 },
      score:
        52 +
        (mood === 'good' ? 10 : 0) +
        (due > 0 ? 6 : 0) +
        (acc !== null ? 4 : 0) +
        Math.min(8, ctx.time.acceptedAtHour * 2)
    })
  );

  add(
    build({
      id: 'random',
      title: '随机学习',
      reason: '从当前词库随机抽一组，不设目标',
      why: '随机顺序能避免只记住固定位置，数量随时可改',
      cfg: { mix: 'explore', order: 'random', count: clamp(fc.total, 3, 20) },
      score:
        32 +
        (mood === 'numb' ? 10 : 0) +
        (mood === 'light' ? 6 : 0) +
        (learnedN < 10 ? 8 : 0) +
        Math.min(6, ctx.time.acceptedAtHour * 2)
    })
  );

  add(
    build({
      id: 'extreme',
      title: '极限挑战',
      reason: '高难度词与连续正确挑战，适合想突破时',
      why: '这是一次可选的挑战，不改变默认难度，也不会产生任务',
      cfg: {
        mix: 'mix',
        difficulty: 'hard',
        forceTypes: ['synonym', 'confusable', 'listen-word', 'spelling'],
        count: clamp(Math.max(15, fc.total + 5), 15, 30)
      },
      score:
        18 +
        (mood === 'challenge' ? 45 : 0) +
        (acc !== null && acc > 0.85 ? 12 : 0) +
        (learnedN > 30 ? 6 : 0) +
        (trend !== null && trend > 0.04 ? 6 : 0) +
        Math.min(6, Math.floor(combo / 8))
    })
  );

  add(
    build({
      id: 'explore',
      title: '自由探索',
      reason: '不计入任何任务，随便看看词库',
      why: '没有目标、没有进度压力，随时退出',
      cfg: { mix: 'explore', order: 'random', count: 8 },
      score: 26 + (learnedN < 5 ? 18 : 0) + (mood === 'numb' ? 6 : 0)
    })
  );

  list.sort((a, b) => b.score - a.score);
  return {
    lang: source.lang,
    ctx,
    mood,
    forecast: fc,
    primary: list[0] || null,
    alternates: list.slice(1, 6),
    all: list
  };
}

/** 与旧 Recommend.main 对应：只返回主推荐、替代方案与预测。 */
export function recommendMain(source: RecommendSource): {
  primary: RecommendProposal | null;
  alternates: RecommendProposal[];
  forecast: RecommendForecast;
  mood: string;
} {
  const deck = buildRecommendDeck(source);
  return {
    primary: deck.primary,
    alternates: deck.alternates,
    forecast: deck.forecast,
    mood: deck.mood
  };
}

export function topics(source: RecommendSource): RecommendTopic[] {
  const inter = source.interest || {};
  return topicDicts(source).map((dict) => {
    const avail = topicAvail(source, dict.id);
    return {
      ...dict,
      score: inter[dict.id] || 0,
      newCount: avail.new,
      reviewCount: avail.review,
      total: avail.total
    };
  });
}

export function missingTopics(lang: string): string[] {
  if (lang === 'ja') return ['娱乐', '文化'];
  return ['日常生活', '外贸', '旅游', '职场', '购物', '餐饮', '科技', '娱乐', '文化', '学术'];
}
