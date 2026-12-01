/* 词书服务本地适配器：包装旧 Store / Dict / JaSeg / Syn，
 * 页面只拿到结构化视图，不接触旧运行时全局对象。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  LibraryCustomExport,
  LibraryCustomImportResult,
  LibraryCustomWord,
  LibraryCustomWordAddResult,
  LibraryCustomWordInput,
  LibraryDictCard,
  LibraryDictPhase,
  LibraryEntryRow,
  LibraryExampleToken,
  LibraryExampleView,
  LibraryFilterId,
  LibraryFilterOption,
  LibraryGrammarCard,
  LibraryHiddenWord,
  LibraryHome,
  LibraryPosOption,
  LibraryRecentWord,
  LibraryRelationGroup,
  LibraryService,
  LibraryTagGroup,
  LibraryWordDetail,
  LibraryWordList,
  LibraryWordQuery
} from '../../application/contracts/library';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  getLegacyWF,
  type LegacyDictMeta,
  type LegacySegment,
  type LegacyWF,
  type LegacyWord
} from '../legacy/types';
import { guardAsync, num, strings, text } from './guard';
import { repairGroups } from './sentence-analysis';
import { createProgress } from '@tapin/core/review/progress-policy';
import { getTapinDatabase } from './db/database';
import { findCustomWordDuplicate, listCustomWords } from './db/custom-words';
import { ensureLocalDatabase } from './db/ready';
import {
  getActiveLang,
  getPlan,
  getState,
  setActiveLang as persistActiveLang,
  STATE_KEYS
} from './db/state-repository';
import { getProgress, listDueProgress, listProgress } from './db/progress-repository';
import type { CustomWordRecord, Lang, ProgressRecord } from './db/schema';

const MODULE = 'library';
const PAGE = 80;
const POS_LIMIT = 12;

const FILTERS: Array<{ id: LibraryFilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'new', label: '未学' },
  { id: 'learning', label: '学习中' },
  { id: 'mastered', label: '已掌握' },
  { id: 'seen', label: '学过' },
  { id: 'starred', label: '重点' },
  { id: 'hidden', label: '隐藏' }
];

const RELATION_LABELS: Record<string, string> = {
  synonym: '近义词',
  antonym: '反义词',
  related: '相关词',
  form: '词形变化',
  variant: '变体',
  collocation: '搭配',
  translation: '译词'
};

function primaryDef(word: unknown): string {
  const wn = getLegacyWF();
  const senses = asRecord(word).senses;
  const first = Array.isArray(senses) && senses.length ? senses[0] : null;
  if (!first) return '';
  const sense = first as Record<string, unknown>;
  if (wn.U) return text(wn.U.zhDef(sense, text(sense.defEn)));
  return text(sense.defZh) || text(sense.def);
}

function dictPhase(stats: { total: number; learned: number; mastered: number }): LibraryDictPhase {
  if (!stats || !stats.total) return 'empty';
  if (stats.mastered >= stats.total) return 'done';
  if (stats.learned > 0) return 'doing';
  return 'new';
}

type ProgressMap = Map<string, ProgressRecord>;

function toLang(lang: string): Lang {
  return lang === 'en' ? 'en' : 'ja';
}

function dayKeyOf(at: number): string {
  const date = new Date(at || Date.now());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Dexie progress 是新学习引擎的唯一进度来源。 */
async function loadProgress(lang: string): Promise<ProgressMap> {
  const db = getTapinDatabase();
  await ensureLocalDatabase();
  const rows = await listProgress(db, lang);
  return new Map(rows.map((row) => [row.wordId, row]));
}

async function patchProgress(wordId: string, patch: Partial<ProgressRecord>): Promise<void> {
  const wn = getLegacyWF();
  const db = getTapinDatabase();
  await ensureLocalDatabase();
  const word = wn.Store.word(wordId);
  const current: ProgressRecord =
    (await getProgress(db, wordId)) ??
    (createProgress(wordId, toLang(text(word?.lang))) as ProgressRecord);
  await db.progress.put({ ...current, ...patch });
}

function dictStats(meta: LegacyDictMeta, progress: ProgressMap): {
  total: number;
  learned: number;
  mastered: number;
  unlearned: number;
  rate: number;
} {
  const wn = getLegacyWF();
  let total = 0;
  let learned = 0;
  let mastered = 0;
  wn.Store.wordsOfDict(meta.id).forEach((word) => {
    const row = progress.get(word.id);
    if (row?.hidden) return; // 与旧 dictStats 一致：隐藏词不计入词书总量
    total += 1;
    if (row && row.state !== 'new') learned += 1;
    if (row?.state === 'mastered') mastered += 1;
  });
  return {
    total,
    learned,
    mastered,
    unlearned: Math.max(0, total - learned),
    rate: total ? Math.round((mastered / total) * 100) : 0
  };
}

function toCard(meta: LegacyDictMeta, progress: ProgressMap): LibraryDictCard {
  const stats = dictStats(meta, progress);
  return {
    id: meta.id,
    name: text(meta.name) || meta.id,
    lang: text(meta.lang),
    kind: text(meta.kind) || '未分级',
    level: text(meta.level),
    desc: text(meta.desc),
    source: text(meta.source),
    license: text(meta.license),
    total: stats.total,
    learned: stats.learned,
    mastered: stats.mastered,
    unlearned: stats.unlearned,
    rate: stats.rate,
    phase: dictPhase(stats)
  };
}

function toRow(word: LegacyWord, progress: ProgressMap): LibraryEntryRow {
  const row = progress.get(word.id);
  return {
    id: word.id,
    spelling: text(word.spelling),
    kana: text(word.kana),
    romaji: text(word.romaji),
    pos: text(word.pos),
    level: text(word.level),
    def: primaryDef(word),
    state: text(row?.state) || 'new',
    starred: Boolean(row?.starred),
    hidden: Boolean(row?.hidden)
  };
}

function matchesFilter(row: LibraryEntryRow, filter: LibraryFilterId): boolean {
  if (filter === 'hidden') return row.hidden;
  if (row.hidden) return false;
  if (filter === 'starred') return row.starred;
  if (filter === 'new') return row.state === 'new';
  if (filter === 'seen') return row.state !== 'new';
  if (filter === 'all') return true;
  return row.state === filter;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function toCustomWord(word: LegacyWord | CustomWordRecord): LibraryCustomWord {
  const example = asRecord(word.example);
  return {
    id: text(word.id),
    lang: text(word.lang),
    spelling: text(word.spelling),
    kana: text(word.kana),
    ipa: text(word.ipa),
    pos: text(word.pos),
    def: primaryDef(word),
    example: text(example.text),
    trans: text(example.trans),
    level: text(word.level),
    reviewStatus: text(word.reviewStatus) || 'unreviewed'
  };
}

function tokenView(groups: LegacySegment[]): LibraryExampleToken[] {
  const wn = getLegacyWF();
  const seg = wn.JaSeg;
  return groups.map((group, index) => {
    const info = seg ? seg.infoOfGroup(group) : null;
    return {
      index,
      surface: text(group.surface),
      start: num(group.start),
      end: num(group.end),
      kind: text(group.kind) || 'other',
      pos: text(info?.pos) || text(group.pos),
      meaning: text(info?.meaning) || text(group.meaning),
      note: text(info?.note) || text(group.note)
    };
  });
}

function exampleView(word: LegacyWord): { example: LibraryExampleView | null; grammar: LibraryGrammarCard[]; basics: Array<{ surface: string; meaning: string }> } {
  const source = word.example;
  if (!source || !text(source.text)) return { example: null, grammar: [], basics: [] };

  const wn = getLegacyWF();
  const sentence = text(source.text);
  const seg = wn.JaSeg;
  let groups: LegacySegment[] = [];
  if (seg) {
    const tokens = seg.tokenize(sentence, text(word.lang) || 'ja');
    groups = seg.group(tokens, sentence);
  }
  if (!groups.length) {
    groups = [{ surface: sentence, start: 0, end: sentence.length, kind: 'other' }];
  }
  // 先修复「…た + ち」「名词 + たち」等拆分，再定位词条与生成逐词视图。
  const displayGroups = repairGroups(groups);
  const targetIndex = seg ? seg.findTarget(displayGroups, word) : -1;

  let grammar: LibraryGrammarCard[] = [];
  let basics: Array<{ surface: string; meaning: string }> = [];
  if (seg && wn.AiGrammar) {
    try {
      const tokens = seg.tokenize(sentence, text(word.lang) || 'ja');
      const result = wn.AiGrammar.analyze(sentence, tokens, groups);
      grammar = (Array.isArray(result) ? result : []).map((card) => ({
        id: text(card.id),
        name: text(card.name),
        formation: text(card.formation),
        meaning: text(card.meaning),
        role: text(card.role),
        explanation: text(card.explanation),
        usage: text(card.usage),
        example: text(card.example),
        exampleTranslation: text(card.exampleTranslation),
        similar: strings(card.similar),
        mistakes: strings(card.mistakes),
        startGroup: num(card.startGroup, -1),
        endGroup: num(card.endGroup, -1)
      }));
      basics = (result.basics || []).map((card) => ({
        surface: text(card.surface),
        meaning: text(card.meaning)
      }));
    } catch {
      grammar = [];
      basics = [];
    }
  }

  return {
    example: {
      text: sentence,
      trans: text(source.trans),
      source: text(source.source),
      tokens: tokenView(displayGroups),
      targetIndex
    },
    grammar,
    basics
  };
}

export function createLocalLibraryService(): LibraryService {
  return {
    name: 'library',

    home(lang: string): Promise<ApiResponse<LibraryHome>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const db = getTapinDatabase();
        await ensureLocalDatabase();

        const progress = await listProgress(db, lang);
        const due = await listDueProgress(db, lang);
        const storedPlan = await getPlan(db, toLang(lang));
        const plan = storedPlan ?? wn.Store.plan(lang);
        const streak = await getState<Record<string, { days?: number }>>(db, STATE_KEYS.streak);
        const settlements = await db.settlements.toArray();
        const events = await db.events.where('lang').equals(lang).toArray();
        const sessions = await db.sessions.toArray();
        const dict = wn.Store.dict(text(plan?.dictId));

        const todayKey = dayKeyOf(Date.now());
        const answeredWords = new Set<string>();
        const newWords = new Set<string>();
        let answered = 0;
        let correct = 0;
        events.forEach((event) => {
          if (event.skipped) return;
          if (dayKeyOf(num(event.at)) !== todayKey) return;
          answered += 1;
          if (event.correct) correct += 1;
          answeredWords.add(text(event.wordId));
          if (text(event.kind) === 'new') newWords.add(text(event.wordId));
        });

        const days = new Set<string>();
        events.forEach((event) => {
          if (!event.skipped) days.add(dayKeyOf(num(event.at)));
        });
        sessions.forEach((session) => {
          if (text(session.lang) !== lang || !session.finishedAt) return;
          if (!session.items.some((item) => item.submitted)) return;
          days.add(text(session.date) || dayKeyOf(num(session.startAt)));
        });

        let maxCombo = 0;
        settlements.forEach((item) => {
          if (text(item.lang) !== lang || item.settled === false) return;
          maxCombo = Math.max(maxCombo, num(item.maxCombo));
        });

        // 与旧 stats 一致：已学/掌握统计包含隐藏词，隐藏只影响词书与抽词。
        const learned = progress.filter((row) => row.state !== 'new').length;
        const mastered = progress.filter((row) => row.state === 'mastered').length;

        // 近期学习：按最近学习时间倒序取真实学过的词，供首页横向入口展示。
        const recent = progress
          .filter((row) => num(row.lastStudiedAt) > 0)
          .sort((a, b) => num(b.lastStudiedAt) - num(a.lastStudiedAt))
          .slice(0, 12)
          .map((row): LibraryRecentWord | null => {
            const word = wn.Store.word(text(row.wordId));
            if (!word || text(word.lang) !== lang) return null;
            return {
              wordId: text(row.wordId),
              spelling: text(word.spelling),
              kana: text(word.kana),
              primaryZh: primaryDef(word),
              level: text(word.level)
            };
          })
          .filter((item): item is LibraryRecentWord => item !== null);

        return ok<LibraryHome>(MODULE, {
          lang,
          streak: num(streak?.[lang]?.days),
          learned,
          mastered,
          totalWords: wn.Store.wordsOfLang(lang).length,
          days: days.size,
          maxCombo,
          due: due.length,
          today: {
            answered,
            correct,
            words: answeredWords.size,
            newWords: newWords.size,
            goal: num(plan?.dailyNew) + num(plan?.dailyReview)
          },
          recent,
          plan: {
            dictId: text(plan?.dictId),
            dictName: text(dict?.name) || text(plan?.dictId),
            dailyNew: num(plan?.dailyNew, 10),
            dailyReview: num(plan?.dailyReview, 5),
            paused: Boolean(plan?.paused)
          }
        });
      });
    },

    activeLang(): Promise<ApiResponse<{ lang: string }>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        return ok(MODULE, { lang: await getActiveLang(db) });
      });
    },

    setActiveLang(lang: string): Promise<ApiResponse<{ lang: string }>> {
      if (lang !== 'ja' && lang !== 'en') {
        return Promise.resolve(fail(MODULE, 'LIBRARY_LANG_INVALID', `不支持的语言：${lang}`));
      }
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        await persistActiveLang(db, lang);
        return ok(MODULE, { lang });
      });
    },

    dicts(lang: string): Promise<ApiResponse<LibraryDictCard[]>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const metas = (wn.DICTS || []).filter((meta) => text(meta.lang) === lang);
        const progress = await loadProgress(lang);
        return ok<LibraryDictCard[]>(MODULE, metas.map((meta) => toCard(meta, progress)));
      });
    },

    dictWords(query: LibraryWordQuery): Promise<ApiResponse<LibraryWordList>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const words = wn.Store.wordsOfDict(query.dictId);
        const dictMeta = wn.Store.dict(query.dictId);
        const lang = text(dictMeta?.lang) || text(words[0]?.lang);
        const progress = lang ? await loadProgress(lang) : new Map<string, ProgressRecord>();
        const rows = words.map((word) => toRow(word, progress));
        const filter = query.filter || 'all';
        const pos = text(query.pos);
        const offset = Math.max(0, num(query.offset));
        const limit = Math.max(1, num(query.limit, PAGE));

        const filters: LibraryFilterOption[] = FILTERS.map((item) => ({
          id: item.id,
          label: item.label,
          count: rows.filter((row) => matchesFilter(row, item.id)).length
        }));

        const byFilter = rows.filter((row) => matchesFilter(row, filter));
        const posCount = new Map<string, number>();
        byFilter.forEach((row) => {
          if (!row.pos) return;
          posCount.set(row.pos, (posCount.get(row.pos) || 0) + 1);
        });
        const posOptions: LibraryPosOption[] = Array.from(posCount.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, POS_LIMIT)
          .map(([id, count]) => ({ id, label: id, count }));

        const filtered = pos ? byFilter.filter((row) => row.pos === pos) : byFilter;
        const slice = filtered.slice(offset, offset + limit);

        return ok<LibraryWordList>(MODULE, {
          dict: dictMeta ? toCard(dictMeta, progress) : null,
          filter,
          pos,
          rows: slice,
          total: filtered.length,
          hasMore: offset + slice.length < filtered.length,
          nextOffset: offset + slice.length,
          filters,
          posOptions
        });
      });
    },

    detail(wordId: string): Promise<ApiResponse<LibraryWordDetail | null>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const word = wn.Store.word(wordId);
        if (!word) return ok<LibraryWordDetail | null>(MODULE, null);

        const progress =
          (await getProgress(getTapinDatabase(), wordId)) ??
          (createProgress(wordId, toLang(text(word.lang))) as ProgressRecord);
        const dictNames = (word.dicts || []).map((id) => {
          if (id === 'user-custom') return '个人词库';
          const meta = (wn.DICTS || []).find((item) => item.id === id);
          return text(meta?.name) || id;
        });

        const info: Array<{ label: string; value: string }> = [
          { label: '词性', value: text(word.pos) || '—' },
          { label: '等级', value: text(word.level) || '—' }
        ];
        if (num(word.freq) > 0) info.push({ label: '词频', value: String(num(word.freq)) });
        info.push({ label: '词条 ID', value: word.id });
        if (text(word.sourceId)) info.push({ label: '来源', value: text(word.sourceId) });
        if (text(word.license)) info.push({ label: '授权', value: text(word.license) });
        if (dictNames.length) info.push({ label: '词典', value: dictNames.join('、') });

        const tags: LibraryTagGroup[] = [
          { label: '词形', items: strings(word.forms) },
          { label: '近义词', items: strings(word.synonyms) },
          { label: '反义词', items: strings(word.antonyms) },
          { label: '搭配', items: strings(word.collocations) },
          { label: '易混词', items: strings(word.confusables) }
        ].filter((group) => group.items.length > 0);

        let relations: LibraryRelationGroup[] = [];
        try {
          const rel = wn.Dict.relations(wordId);
          const groups = rel.success && rel.data ? rel.data.groups || {} : {};
          relations = Object.entries(groups)
            .map(([id, edges]) => ({
              id,
              label: RELATION_LABELS[id] || id,
              items: (edges || [])
                .filter((edge) => edge.resolved !== false && text(edge.label))
                .map((edge) => ({
                  entryId: text(edge.entryId),
                  label: text(edge.label),
                  resolved: edge.resolved !== false
                }))
            }))
            .filter((group) => group.items.length > 0);
        } catch {
          relations = [];
        }

        const readings = strings(word.readings).length
          ? [
              { kana: text(word.kana), romaji: text(word.romaji) },
              ...strings(word.readings)
                .filter((kana) => kana !== text(word.kana))
                .map((kana) => ({ kana, romaji: '' }))
            ].filter((item) => item.kana)
          : [];

        const senseGroups = (Array.isArray(word.senseGroups) ? word.senseGroups : [])
          .map((group) => ({
            label: text(group[0]),
            items: Array.isArray(group[1]) ? group[1].filter((item): item is string => typeof item === 'string') : []
          }))
          .filter((group) => group.items.length > 0);

        let synonym = null as LibraryWordDetail['synonym'];
        if (wn.Syn) {
          try {
            const display = wn.Syn.displayFor(word, 3);
            if (display) {
              const toLink = (link: typeof display.current) => ({
                word: text(link.w),
                core: text(link.core),
                scene: text(link.scene),
                register: text(link.register),
                wordId: text(link.wordId),
                note: text(link.note),
                collocations: strings(link.collocations),
                avoid: strings(link.avoid)
              });
              synonym = {
                id: text(display.id),
                head: text(display.head),
                level: text(display.level),
                current: toLink(display.current),
                others: (display.others || []).map(toLink),
                total: num(display.total),
                canExpand: Boolean(display.canExpand),
                contrasts: (display.contrasts || []).map((item) => ({
                  a: text(item.a),
                  b: text(item.b),
                  can: text(item.can),
                  cannot: text(item.cannot)
                })),
                examples: (display.examples || []).map((item) => ({
                  text: text(item.text),
                  trans: text(item.trans)
                })),
                pitfalls: strings(display.pitfalls)
              };
            }
          } catch {
            synonym = null;
          }
        }

        const example = exampleView(word);

        return ok<LibraryWordDetail | null>(MODULE, {
          word: {
            id: word.id,
            lang: text(word.lang),
            spelling: text(word.spelling),
            kana: text(word.kana),
            romaji: text(word.romaji),
            ipa: text(word.ipa),
            level: text(word.level),
            pos: text(word.pos),
            freq: num(word.freq),
            dictNames
          },
          progress: {
            state: text(progress.state) || 'new',
            mastery: num(progress.mastery),
            streak: num(progress.streak),
            starred: Boolean(progress.starred),
            hidden: Boolean(progress.hidden),
            subjective: num(progress.subjective),
            formalAttempts: num(progress.formalAttempts),
            formalCorrect: num(progress.formalCorrect),
            notifAttempts: num(progress.notifAttempts),
            notifCorrect: num(progress.notifCorrect),
            dueAt: num(progress.dueAt),
            intervalDays: num(progress.intervalDays)
          },
          senses: (Array.isArray(word.senses) ? word.senses : []).map((raw) => {
            const sense = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
            return {
              pos: text(sense.pos),
              def: wn.U ? text(wn.U.zhDef(sense, text(sense.defEn))) : text(sense.defZh) || text(sense.def)
            };
          }),
          info,
          tags,
          relations,
          readings,
          senseGroups,
          synonym,
          example: example.example,
          grammar: example.grammar,
          grammarBasics: example.basics,
          custom: Boolean(word.custom)
        });
      });
    },

    hiddenWords(lang: string): Promise<ApiResponse<LibraryHiddenWord[]>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const progress = (await listProgress(db, lang))
          .filter((row) => row.hidden)
          .sort((a, b) => num(b.hiddenAt) - num(a.hiddenAt));
        const rows: LibraryHiddenWord[] = [];
        progress.forEach((row) => {
          const word = wn.Store.word(row.wordId);
          if (!word) return;
          rows.push({
            id: word.id,
            lang: text(word.lang),
            spelling: text(word.spelling),
            kana: text(word.kana),
            romaji: text(word.romaji),
            def: primaryDef(word)
          });
        });
        return ok<LibraryHiddenWord[]>(MODULE, rows);
      });
    },

    restoreHidden(wordId: string): Promise<ApiResponse<{ wordId: string }>> {
      return guardAsync(MODULE, async () => {
        await patchProgress(wordId, { hidden: false, hiddenAt: 0 });
        return ok(MODULE, { wordId });
      });
    },

    setHidden(wordId: string, hidden: boolean): Promise<ApiResponse<{ wordId: string; hidden: boolean }>> {
      return guardAsync(MODULE, async () => {
        await patchProgress(
          wordId,
          hidden ? { hidden: true, hiddenAt: Date.now() } : { hidden: false, hiddenAt: 0 }
        );
        return ok(MODULE, { wordId, hidden });
      });
    },

    setStarred(wordId: string, starred: boolean): Promise<ApiResponse<{ wordId: string; starred: boolean }>> {
      return guardAsync(MODULE, async () => {
        await patchProgress(wordId, { starred });
        return ok(MODULE, { wordId, starred });
      });
    },

    setSubjective(wordId: string, level: number): Promise<ApiResponse<{ wordId: string; level: number }>> {
      if (!Number.isInteger(level) || level < 0 || level > 4) {
        return Promise.resolve(fail(MODULE, 'LIBRARY_LEVEL_INVALID', `主观评级必须是 0-4：${level}`));
      }
      return guardAsync(MODULE, async () => {
        await patchProgress(wordId, { subjective: level });
        return ok(MODULE, { wordId, level });
      });
    },

    customWords(): Promise<ApiResponse<LibraryCustomWord[]>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const words = await listCustomWords(db);
        return ok<LibraryCustomWord[]>(MODULE, words.map((word) => toCustomWord(word)));
      });
    },

    addCustomWord(input: LibraryCustomWordInput): Promise<ApiResponse<LibraryCustomWordAddResult>> {
      const draft = customWordDraft(input);
      if (!draft.spelling) {
        return Promise.resolve(
          ok<LibraryCustomWordAddResult>(MODULE, { ok: false, reason: 'invalid' })
        );
      }
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        return ok<LibraryCustomWordAddResult>(MODULE, await addCustomWordRecord(wn, draft));
      });
    },

    removeCustomWord(wordId: string): Promise<ApiResponse<{ removed: boolean }>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const existing = await db.customWords.get(wordId);
        await db.customWords.delete(wordId);
        const legacyRemoved = wn.Store.removeCustomWord(wordId);
        if (legacyRemoved) reindexDict(wn);
        return ok(MODULE, { removed: Boolean(existing) || legacyRemoved });
      });
    },

    exportCustom(): Promise<ApiResponse<LibraryCustomExport>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const records = await listCustomWords(db);
        const words = records.map((word) => {
          const example = asRecord(word.example);
          return {
            lang: text(word.lang),
            spelling: text(word.spelling),
            kana: text(word.kana),
            ipa: text(word.ipa),
            pos: text(word.pos),
            def: primaryDef(word),
            example: text(example.text),
            trans: text(example.trans),
            level: text(word.level)
          };
        });
        return ok<LibraryCustomExport>(MODULE, {
          filename: `tapin-custom-${wn.Store.todayKey()}.json`,
          payload: {
            app: 'TAPIN',
            kind: 'custom-words',
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            words
          }
        });
      });
    },

    importCustom(raw: unknown): Promise<ApiResponse<LibraryCustomImportResult>> {
      const items = customImportItems(raw);
      if (!items) {
        return Promise.resolve(
          fail(MODULE, 'LIBRARY_IMPORT_FORMAT', '无法识别的 JSON 结构：需要词条数组或含 words 的对象')
        );
      }
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const result: LibraryCustomImportResult = { added: 0, duplicate: 0, invalid: 0, total: items.length };
        for (const item of items) {
          const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const draft = customWordDraft(record);
          if (!draft.spelling) {
            result.invalid += 1;
            continue;
          }
          const added = await addCustomWordRecord(wn, draft, false);
          if (added.ok) result.added += 1;
          else if (added.reason === 'duplicate') result.duplicate += 1;
          else result.invalid += 1;
        }
        if (result.added > 0) reindexDict(wn);
        return ok<LibraryCustomImportResult>(MODULE, result);
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        const wn = getLegacyWF();
        const checkedAt = new Date().toISOString();
        const dicts = (wn.DICTS || []).length;
        const words = wn.Store.allWords().length;
        const ready = Boolean(wn.Store && wn.Dict);
        // 自定义词以 Dexie 为准；本地库不可用时回退旧运行时计数并标记降级。
        let custom = wn.Store.customWords().length;
        let databaseReady = true;
        try {
          await ensureLocalDatabase();
          custom = await getTapinDatabase().customWords.count();
        } catch {
          databaseReady = false;
        }
        const state: ServiceHealth['state'] = !databaseReady
          ? 'degraded'
          : ready && dicts > 0 && words > 0
            ? 'ok'
            : 'unavailable';
        return ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state,
          mode: 'local',
          detail: databaseReady
            ? `词书 ${dicts} 部，词条 ${words} 条`
            : '本地数据库不可用，已按旧运行时数据报告',
          checkedAt,
          metrics: {
            dicts,
            words,
            custom,
            synReady: Boolean(wn.Syn)
          }
        });
      });
    }
  };
}

interface CustomWordDraft {
  lang: string;
  spelling: string;
  kana: string;
  ipa: string;
  pos: string;
  def: string;
  example: string;
  trans: string;
  level: string;
}

function customWordDraft(input: {
  lang?: unknown;
  spelling?: unknown;
  kana?: unknown;
  ipa?: unknown;
  pos?: unknown;
  def?: unknown;
  example?: unknown;
  trans?: unknown;
  level?: unknown;
}): CustomWordDraft {
  return {
    lang: text(input.lang) || 'ja',
    spelling: text(input.spelling).trim(),
    kana: text(input.kana),
    ipa: text(input.ipa),
    pos: text(input.pos),
    def: text(input.def),
    example: text(input.example),
    trans: text(input.trans),
    level: text(input.level)
  };
}

/** 新增自定义词：旧 Store 负责去重与生成 id，成功后立即镜像到 Dexie，并重建辞书索引。 */
export async function addCustomWordRecord(
  wn: LegacyWF,
  draft: CustomWordDraft,
  reindex = true
): Promise<LibraryCustomWordAddResult> {
  if (!draft.spelling) return { ok: false, reason: 'invalid' };
  const db = getTapinDatabase();
  await ensureLocalDatabase();
  const duplicate = await findCustomWordDuplicate(db, draft.lang, draft.spelling, draft.kana);
  if (duplicate) return { ok: false, reason: 'duplicate', duplicateOf: duplicate.id };
  const result = wn.Store.addCustomWord(draft);
  if (!result.ok || !result.word) {
    const isDuplicate = result.reason === 'duplicate';
    return {
      ok: false,
      reason: isDuplicate ? 'duplicate' : 'invalid',
      duplicateOf: isDuplicate && result.word ? result.word.id : undefined
    };
  }
  const word = result.word;
  try {
    await db.customWords.put({
      ...word,
      id: String(word.id),
      lang: text(word.lang) || draft.lang,
      spelling: text(word.spelling) || draft.spelling,
      createdAt: Date.now()
    });
  } catch (err) {
    try {
      wn.Store.removeCustomWord(word.id);
    } catch {
      /* 回滚旧运行时失败时不掩盖 Dexie 写入错误 */
    }
    throw err;
  }
  if (reindex) reindexDict(wn);
  return { ok: true, word: toCustomWord(word) };
}

/** 自定义词变化后重建辞书索引；索引失败不影响已成功写入的词条。 */
export function reindexDict(wn: LegacyWF): boolean {
  try {
    wn.Dict.reindex();
    return true;
  } catch {
    /* 词条已写入，索引可下次启动时重建 */
    return false;
  }
}

function customImportItems(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (Array.isArray(record.words)) return record.words;
  const db = record.db;
  if (db && typeof db === 'object' && Array.isArray((db as Record<string, unknown>).customWords)) {
    return (db as Record<string, unknown>).customWords as unknown[];
  }
  return null;
}
