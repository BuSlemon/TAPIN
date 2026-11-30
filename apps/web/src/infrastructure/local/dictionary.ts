/* 辞书服务本地适配器：包装既有 WF.Dict，不复制检索/排序/解析逻辑。 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  DictionaryAlias,
  DictionaryCandidate,
  DictionaryCandidateOptions,
  DictionaryCandidateResult,
  DictionaryEntry,
  DictionaryEntryType,
  DictionaryExample,
  DictionaryHit,
  DictionaryImportResult,
  DictionaryMatchTier,
  DictionaryPhrase,
  DictionaryProviderState,
  DictionaryProviderStatus,
  DictionarySearchOptions,
  DictionarySearchResult,
  DictionaryService,
  DictionarySense,
  DictionarySourceRef,
  DictionaryStats,
  DictionarySuggestion,
  MatchConfidence,
  ReadWebPageOptions,
  WebPageDoc
} from '../../application/contracts/dictionary';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  getLegacyWF,
  type LegacyDictEntry,
  type LegacyDictEntryPayload,
  type LegacyDictHit
} from '../legacy/types';
import { guard, guardAsync, num, numberRecord, strings, text } from './guard';
import { addCustomWordRecord, reindexDict } from './library';
import { findCustomWordDuplicate } from './db/custom-words';
import { ensureLocalDatabase } from './db/ready';
import { getTapinDatabase, type TapinDatabase } from './db/database';
import type { DictProviderStateRecord } from './db/schema';
import {
  ONLINE_PROVIDERS,
  candidateKey,
  mergeOutcomes,
  searchOnlineProviders,
  type ProviderOutcome
} from '../online/dictionary-providers';
import { readWebPage as requestWebPage } from '../online/web-page';

const MODULE = 'dictionary';

const ENTRY_TYPES: DictionaryEntryType[] = [
  'standard',
  'proper-noun',
  'slang',
  'dialect',
  'meme',
  'pop-culture',
  'neologism',
  'loanword',
  'scenario',
  'abbreviation'
];

const TIERS: DictionaryMatchTier[] = ['full', 'prefix', 'fuzzy', 'related'];

function toPhrases(raw: unknown): DictionaryPhrase[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return { text: item.trim() };
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        text: text(record.text) || text(record.phrase),
        translation: text(record.translation) || text(record.trans) || undefined,
        senseId: text(record.senseId) || undefined
      };
    })
    .filter((item) => item.text);
}

function toSense(raw: unknown, entryId: string, index: number): DictionarySense {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const sense: DictionarySense = {
    pos: text(record.pos),
    /* 旧引擎把原文释义放在 raw 字段，兼容直接读取 def 的历史数据。 */
    def: text(record.def) || text(record.raw),
    defZh: text(record.defZh)
  };
  const senseId = text(record.senseId) || text(record.id);
  if (senseId) {
    sense.senseId = senseId;
  } else if (entryId) {
    sense.senseId = `${entryId}#s${index + 1}`;
  }
  const defEn = text(record.defEn);
  if (defEn) sense.defEn = defEn;
  const usage = text(record.usage);
  if (usage) sense.usage = usage;
  const phrases = toPhrases(record.phrases);
  if (phrases.length) sense.phrases = phrases;
  const examples = toExamples(record.examples ?? record.example);
  if (examples.length) sense.examples = examples;
  const collocations = strings(record.collocations);
  if (collocations.length) sense.collocations = collocations;
  return sense;
}

function toLevels(raw: LegacyDictEntry): string[] {
  const levels = strings(raw.levels);
  if (levels.length) return levels;
  const single = text(raw.level);
  return single ? [single] : [];
}

function toEntryType(value: unknown): DictionaryEntryType | undefined {
  return ENTRY_TYPES.indexOf(value as DictionaryEntryType) >= 0
    ? (value as DictionaryEntryType)
    : undefined;
}

function toTier(value: unknown): DictionaryMatchTier | undefined {
  return TIERS.indexOf(value as DictionaryMatchTier) >= 0
    ? (value as DictionaryMatchTier)
    : undefined;
}

function toAliases(raw: unknown): DictionaryAlias[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return { text: text(record.text), type: text(record.type) || 'alias', lang: text(record.lang) || undefined };
    })
    .filter((item) => item.text);
}

function toSources(raw: unknown): DictionarySourceRef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        url: text(record.url),
        title: text(record.title),
        publisher: text(record.publisher),
        retrievedAt: text(record.retrievedAt),
        verified: record.verified === true
      };
    })
    .filter((item) => item.url || item.title);
}

function toExamples(raw: unknown): DictionaryExample[] {
  /* 旧数据同时存在单数 example 对象与复数 examples 数组，统一归一化为数组。 */
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .map((item) => {
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        text: text(record.text) || text(record.jp) || text(record.ja),
        /* 旧引擎例句译文键名为 trans，新数据为 translation。 */
        translation: text(record.translation) || text(record.trans) || text(record.zh),
        lang: text(record.lang) || undefined
      };
    })
    .filter((item) => item.text);
}

export function toEntry(raw: LegacyDictEntry): DictionaryEntry {
  const entryId = text(raw.entryId) || text(raw.id);
  const headword = text(raw.headword) || text(raw.spelling);
  /* 旧引擎把首条例句放在单数 example 字段，需与复数 examples 合并而不是丢弃。 */
  const primaryExample = toExamples(raw.example);
  const examples = toExamples(raw.examples);
  const mergedExamples = primaryExample.length
    ? primaryExample.concat(
        examples.filter(
          (item) => !primaryExample.some((existing) => existing.text === item.text && existing.translation === item.translation)
        )
      )
    : examples;
  return {
    entryId,
    lang: text(raw.lang),
    headword,
    lemma: text(raw.lemma) || headword,
    kana: text(raw.kana) || text(raw.reading),
    romaji: text(raw.romaji),
    levels: toLevels(raw),
    dictIds: strings(raw.dictIds),
    primaryZh: text(raw.primaryZh),
    shortDef: text(raw.shortDef),
    senses: Array.isArray(raw.senses) ? raw.senses.map((sense, index) => toSense(sense, entryId, index)) : [],
    entryType: toEntryType(raw.entryType),
    aliases: toAliases(raw.aliases),
    pinyin: strings(raw.pinyin),
    domain: text(raw.domain),
    register: text(raw.register),
    regions: strings(raw.regions),
    connotation: text(raw.connotation),
    offensivenessRisk: text(raw.offensivenessRisk),
    usageScenes: strings(raw.usageScenes),
    memeStatus: text(raw.memeStatus),
    dictionaryOnly: raw.dictionaryOnly === true,
    verified: raw.verified === true,
    unverified: raw.unverified === true,
    lastVerifiedAt: text(raw.lastVerifiedAt),
    sourceRefs: toSources(raw.sourceRefs),
    example: primaryExample[0],
    examples: mergedExamples,
    collocations: strings(raw.collocations),
    forms: strings(raw.forms),
    readings: strings(raw.readings),
    synonyms: strings(raw.synonyms),
    antonyms: strings(raw.antonyms),
    grammar: text(raw.grammar),
    ipa: text(raw.ipa),
    updatedAt: text(raw.updatedAt),
    reviewStatus: text(raw.reviewStatus)
  };
}

function toConfidence(value: unknown): MatchConfidence {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'low';
}

/** 引擎 reasons 为 { channel, score, detail } 对象；旧格式为字符串，两种都要能展示。 */
function toReasons(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item;
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const channel = text(record.channel);
      const detail = text(record.detail);
      return channel && detail ? `${channel}: ${detail}` : channel || detail;
    })
    .filter(Boolean);
}

function toHit(raw: LegacyDictHit): DictionaryHit {
  return {
    entry: toEntry(raw.entry || {}),
    score: num(raw.score),
    confidence: toConfidence(raw.confidence),
    matched: text(raw.matched),
    reasons: toReasons(raw.reasons),
    tier: toTier(raw.tier),
    channel: text(raw.channel)
  };
}

function legacyError(module: string, res: { error?: { code?: string; message?: string } | null }): ApiResponse<never> {
  return fail(
    module,
    res.error?.code || 'DICTIONARY_ERROR',
    res.error?.message || '辞书引擎返回失败'
  );
}

/* ---------------- 联网候选：缓存、退避与个人词典导入 ---------------- */

const ONLINE_TTL_MS = 30 * 60 * 1000;
const ONLINE_MAX_CANDIDATES = 12;
const PROVIDER_STATES: DictionaryProviderState[] = [
  'idle',
  'loading',
  'ok',
  'empty',
  'error',
  'timeout',
  'unavailable',
  'canceled'
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function onlineCacheKey(query: string, lang: string): string {
  return `${lang || 'auto'}|${query.trim().toLowerCase()}`;
}

function parseCandidate(raw: unknown): DictionaryCandidate | null {
  const record = asRecord(raw);
  const title = text(record.title).trim();
  if (!title) return null;
  const provider = text(record.provider) || 'online';
  const url = text(record.url);
  return {
    id: text(record.id) || candidateKey(provider, title, url),
    provider,
    title,
    subtitle: text(record.subtitle),
    summary: text(record.summary),
    url,
    kind: text(record.kind),
    lang: text(record.lang) || 'ja',
    fetchedAt: num(record.fetchedAt),
    ttl: num(record.ttl, ONLINE_TTL_MS),
    verified: record.verified === true,
    sources: toSources(record.sources),
    matchedBy: text(record.matchedBy),
    crossChecked: record.crossChecked === true ? true : undefined,
    importedEntryId: text(record.importedEntryId) || undefined
  };
}

function parseProviderStatus(raw: unknown): DictionaryProviderStatus | null {
  const record = asRecord(raw);
  const id = text(record.id);
  if (!id) return null;
  const rawState = record.state as DictionaryProviderState;
  return {
    id,
    label: text(record.label) || id,
    state: PROVIDER_STATES.indexOf(rawState) >= 0 ? rawState : 'error',
    detail: text(record.detail),
    ms: num(record.ms)
  };
}

function offlineProviderStatuses(lang: string): DictionaryProviderStatus[] {
  return ONLINE_PROVIDERS.filter((meta) => meta.langs.indexOf(lang) >= 0).map((meta) => ({
    id: meta.id,
    label: meta.label,
    state: 'unavailable' as DictionaryProviderState,
    detail: '当前离线',
    ms: 0
  }));
}

function toProviderStatus(outcome: ProviderOutcome): DictionaryProviderStatus {
  return {
    id: outcome.id,
    label: outcome.label,
    state: outcome.state,
    detail: outcome.detail,
    ms: outcome.ms
  };
}

function kindToEntryType(kind: string): DictionaryEntryType | undefined {
  return ENTRY_TYPES.indexOf(kind as DictionaryEntryType) >= 0
    ? (kind as DictionaryEntryType)
    : undefined;
}

/** 缓存里的候选补上「已导入」标记，刷新页面后仍显示已收藏。 */
async function hydrateImported(
  db: TapinDatabase,
  candidates: DictionaryCandidate[]
): Promise<DictionaryCandidate[]> {
  if (!candidates.length) return [];
  try {
    const rows = await db.dictCandidates.bulkGet(candidates.map((item) => item.id));
    return candidates.map((item, index) => {
      const row = rows[index];
      return row && row.importedEntryId
        ? { ...item, importedEntryId: row.importedEntryId }
        : item;
    });
  } catch {
    return candidates;
  }
}

/** 记录每个检索源的成败与退避时间；连续失败 3 次后暂停一段时间。 */
async function persistProviderStates(
  db: TapinDatabase,
  outcomes: ProviderOutcome[],
  now: number
): Promise<void> {
  const rows = await db.dictProviderState.toArray();
  const previous = new Map<string, DictProviderStateRecord>(rows.map((row) => [row.id, row]));
  const updates: DictProviderStateRecord[] = outcomes.map((outcome) => {
    const prev = previous.get(outcome.id);
    const success = outcome.state === 'ok' || outcome.state === 'empty';
    const failCount = success ? 0 : (prev ? prev.failCount : 0) + 1;
    const disabledUntil =
      failCount >= 3
        ? now + Math.min(30 * 60 * 1000, Math.pow(2, failCount - 3) * 2 * 60 * 1000)
        : 0;
    const prevAvg = prev ? prev.avgMs : 0;
    const avgMs =
      outcome.ms > 0
        ? Math.round(prevAvg > 0 ? prevAvg * 0.7 + outcome.ms * 0.3 : outcome.ms)
        : prevAvg;
    return {
      id: outcome.id,
      label: outcome.label,
      state: outcome.state,
      failCount,
      successCount: success ? (prev ? prev.successCount : 0) + 1 : prev ? prev.successCount : 0,
      lastError: success ? '' : outcome.detail,
      lastOkAt: success ? now : prev ? prev.lastOkAt : 0,
      disabledUntil,
      avgMs,
      updatedAt: now
    };
  });
  await db.dictProviderState.bulkPut(updates);
}

export function createLocalDictionaryService(): DictionaryService {
  /**
   * 同一 query / 语言的在途联网检索：补全预览与实时结果可能几乎同时触发，
   * 后发起的调用复用前一次请求，避免重复访问外部来源。
   * 只登记不带 signal 的常规检索（force / cacheOnly 不参与），保持预览取消语义不变。
   */
  const onlineInFlight = new Map<string, Promise<ApiResponse<DictionaryCandidateResult>>>();

  return {
    name: 'dictionary',

    search(query: string, options: DictionarySearchOptions = {}): Promise<ApiResponse<DictionarySearchResult>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const res = wf.Dict.search(query, {
          limit: options.limit,
          offset: options.offset,
          lang: options.lang,
          langStrict: options.langStrict === true
        });
        if (!res.success || !res.data) return legacyError(MODULE, res);
        const data = res.data;
        const results = Array.isArray(data.results) ? data.results.map(toHit) : [];
        return ok(MODULE, {
          query: text(data.query) || query,
          detected: text(data.detected),
          total: num(data.total, results.length),
          offset: num(data.offset),
          limit: num(data.limit, results.length),
          results,
          degraded: data.degraded === true,
          notes: strings(data.notes),
          codes: strings(data.codes),
          notice: text(data.notice) || undefined,
          took: num(data.took),
          fullTotal: num(data.fullTotal, results.filter((hit) => hit.tier === 'full').length),
          hasFullMatch: data.hasFullMatch === true,
          bestTier: toTier(data.bestTier)
        }, res.meta?.requestId);
      });
    },

    suggest(query: string, limit?: number): Promise<ApiResponse<DictionarySuggestion[]>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const res = wf.Dict.suggest(query, { limit });
        if (!res.success) return legacyError(MODULE, res);
        const items = Array.isArray(res.data?.items) ? res.data.items : [];
        return ok(MODULE, items.map((item) => ({
          entry: toEntry(item.entry || {}),
          score: num(item.score),
          matched: text(item.matched),
          channel: text(item.channel),
          tier: toTier(item.tier),
          reasons: toReasons(item.reasons)
        })), res.meta?.requestId);
      });
    },

    entry(id: string): Promise<ApiResponse<DictionaryEntry | null>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const res = wf.Dict.entry(id);
        if (!res.success) return legacyError(MODULE, res);
        const data = res.data as unknown;
        if (!data) return ok(MODULE, null, res.meta?.requestId);
        /* 引擎返回 { entry, primary, relations } 包装；兼容直接返回词条的历史实现。 */
        const record = data as Record<string, unknown>;
        const wrapped = record.entry && typeof record.entry === 'object';
        const entry = toEntry((wrapped ? record.entry : data) as LegacyDictEntry);
        const primary = wrapped ? (record.primary as Record<string, unknown> | null | undefined) : null;
        if (primary && typeof primary === 'object') {
          const primaryZh = text(primary.text) || text(primary.defZh);
          if (!entry.primaryZh && primaryZh) entry.primaryZh = primaryZh;
          if (!entry.shortDef && primaryZh) entry.shortDef = primaryZh;
          if (!entry.senses.length) {
            const def = text(primary.def) || text(primary.raw) || primaryZh;
            if (def || primaryZh) {
              entry.senses = [
                {
                  senseId: entry.entryId ? `${entry.entryId}#s1` : undefined,
                  pos: text(primary.pos),
                  def,
                  defZh: primaryZh
                }
              ];
            }
          }
        }
        return ok(MODULE, entry, res.meta?.requestId);
      });
    },

    stats(): Promise<ApiResponse<DictionaryStats>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const res = wf.Dict.stats();
        if (!res.success || !res.data) return legacyError(MODULE, res);
        const data = res.data;
        const relations = (data.relations && typeof data.relations === 'object'
          ? data.relations
          : {}) as Record<string, unknown>;
        const versions = (data.versions && typeof data.versions === 'object'
          ? data.versions
          : {}) as Record<string, unknown>;
        return ok(MODULE, {
          entries: num(data.entries),
          dictionaries: Array.isArray(wf.DICTS) ? wf.DICTS.length : 0,
          byLang: numberRecord(data.byLang),
          quality: numberRecord(data.quality),
          relations: {
            built: relations.built === true,
            entries: num(relations.entries),
            edges: num(relations.edges)
          },
          version: [text(versions.engine), text(versions.api)].filter(Boolean).join(' / '),
          byType: numberRecord(data.byType),
          aliases: num(data.aliases),
          withSources: num(data.withSources),
          unverified: num(data.unverified)
        }, res.meta?.requestId);
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guard(MODULE, () => {
        const wf = getLegacyWF();
        const res = wf.Dict.health();
        const checkedAt = new Date().toISOString();
        if (!res.success || !res.data) {
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'unavailable',
            mode: 'local',
            detail: res.error?.message || '辞书引擎无响应',
            checkedAt
          }, res.meta?.requestId);
        }
        const data = res.data;
        const ready = data.ready === true;
        const lastError = text(data.lastError);
        const entries = num(data.entries);
        const latency = (data.latency && typeof data.latency === 'object'
          ? data.latency
          : {}) as Record<string, unknown>;
        const storage = (data.storage && typeof data.storage === 'object'
          ? data.storage
          : {}) as Record<string, unknown>;
        return ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state: !ready ? 'unavailable' : lastError ? 'degraded' : 'ok',
          mode: 'local',
          detail: ready
            ? `词条 ${entries}，初始化 ${num(data.initMs)}ms`
            : `索引未就绪${lastError ? `：${lastError}` : ''}`,
          checkedAt,
          metrics: {
            entries,
            initMs: num(data.initMs),
            requests: num(data.requests),
            avgLatency: num(latency.avg),
            storageAvailable: storage.available === true
          }
        }, res.meta?.requestId);
      });
    },

    searchOnline(
      query: string,
      options: DictionaryCandidateOptions = {}
    ): Promise<ApiResponse<DictionaryCandidateResult>> {
      const q = text(query).trim();
      const lang = text(options.lang) === 'en' ? 'en' : 'ja';
      const key = onlineCacheKey(q, lang);
      const shareable = Boolean(q) && !options.cacheOnly && !options.force;
      const pending = shareable ? onlineInFlight.get(key) : undefined;
      if (pending) return pending;

      const request = guardAsync(MODULE, async () => {
        if (!q) {
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: [],
            providers: [],
            degraded: false,
            fromCache: false,
            notes: ['请输入要联网检索的内容'],
            codes: ['EMPTY_QUERY'],
            took: 0
          });
        }
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const now = Date.now();
        const cached = await db.dictRemoteCache.get(key);
        const cachedCandidates = cached
          ? (Array.isArray(cached.candidates) ? cached.candidates : [])
              .map(parseCandidate)
              .filter((item): item is DictionaryCandidate => Boolean(item))
          : [];
        const cachedProviders = cached
          ? (Array.isArray(cached.providers) ? cached.providers : [])
              .map(parseProviderStatus)
              .filter((item): item is DictionaryProviderStatus => Boolean(item))
          : [];
        if (options.cacheOnly) {
          const stale = Boolean(cached && cached.expiresAt <= now);
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: await hydrateImported(db, cachedCandidates),
            providers: cachedProviders,
            degraded: false,
            fromCache: Boolean(cached),
            stale: stale || undefined,
            notes: [
              cached
                ? stale
                  ? '缓存已过期，仍可参考；可联网刷新'
                  : '来自本地缓存，30 分钟内有效'
                : '暂无缓存候选，可联网检索'
            ],
            codes: [cached ? (stale ? 'STALE_CACHE' : 'FROM_CACHE') : 'NO_CACHE'],
            took: 0
          });
        }
        if (!options.force && cached && cached.expiresAt > now) {
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: await hydrateImported(db, cachedCandidates),
            providers: cachedProviders,
            degraded: false,
            fromCache: true,
            notes: ['来自本地缓存，30 分钟内有效'],
            codes: ['FROM_CACHE'],
            took: 0
          });
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: await hydrateImported(db, cachedCandidates),
            providers: offlineProviderStatuses(lang),
            degraded: true,
            fromCache: Boolean(cached),
            notes: [
              cached
                ? '当前离线，展示上次缓存结果；联网后可强制刷新'
                : '当前离线，无法联网检索；本地检索仍可正常使用'
            ],
            codes: ['OFFLINE'],
            took: 0
          });
        }
        const stateRows = await db.dictProviderState.toArray();
        const disabled: Record<string, number> = {};
        stateRows.forEach((row) => {
          if (row.disabledUntil > now) disabled[row.id] = row.disabledUntil;
        });
        const started = Date.now();
        const outcomes = await searchOnlineProviders({
          query: q,
          lang,
          timeoutMs: options.timeoutMs,
          disabled,
          signal: options.signal
        });
        if (outcomes.some((item) => item.state === 'canceled')) {
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: await hydrateImported(db, cachedCandidates),
            providers: outcomes.map(toProviderStatus),
            degraded: false,
            fromCache: Boolean(cached),
            stale: cached ? true : undefined,
            notes: ['联网检索已取消，未写入缓存'],
            codes: ['CANCELED'],
            took: Date.now() - started
          });
        }
        const providers = outcomes.map(toProviderStatus);
        const merged = mergeOutcomes(outcomes)
          .map<DictionaryCandidate>((item) => ({
            id: candidateKey(item.provider, item.title, item.url),
            provider: item.provider,
            title: item.title,
            subtitle: item.subtitle,
            summary: item.summary,
            url: item.url,
            kind: item.kind,
            lang: item.lang,
            fetchedAt: started,
            ttl: ONLINE_TTL_MS,
            verified: false,
            sources: item.sources,
            matchedBy: item.matchedBy,
            crossChecked: item.crossChecked || undefined
          }))
          .slice(0, options.limit && options.limit > 0 ? options.limit : ONLINE_MAX_CANDIDATES);
        const took = Date.now() - started;
        const reachable = outcomes.some((item) => item.state === 'ok' || item.state === 'empty');
        const failed = outcomes.filter((item) => item.state === 'error' || item.state === 'timeout');
        if (!reachable) {
          return ok<DictionaryCandidateResult>(MODULE, {
            query: q,
            candidates: await hydrateImported(db, cachedCandidates),
            providers,
            degraded: true,
            fromCache: Boolean(cached),
            notes: [
              cached
                ? '联网检索失败，展示本地缓存结果'
                : '联网检索失败，暂无候选；本地检索仍可正常使用'
            ],
            codes: ['REMOTE_FAILED'],
            took
          });
        }
        const fetchedAt = Date.now();
        const expiresAt = fetchedAt + ONLINE_TTL_MS;
        const candidates = merged.map((item) => ({ ...item, fetchedAt, ttl: ONLINE_TTL_MS }));
        const existing = await db.dictCandidates.bulkGet(candidates.map((item) => item.id));
        const withImported = candidates.map((item, index) => {
          const row = existing[index];
          return row && row.importedEntryId
            ? { ...item, importedEntryId: row.importedEntryId }
            : item;
        });
        const crossCount = withImported.filter((item) => item.crossChecked).length;
        const notes: string[] = [];
        if (crossCount) notes.push(`${crossCount} 条候选已由多个来源交叉验证`);
        if (failed.length) {
          notes.push(`部分检索源不可用：${failed.map((item) => item.label).join('、')}`);
        }
        if (!withImported.length) {
          notes.push('各来源均无候选，可更换关键词或强制刷新');
        }
        await db.transaction(
          'rw',
          [db.dictRemoteCache, db.dictCandidates, db.dictProviderState],
          async () => {
            await db.dictRemoteCache.put({
              key,
              query: q,
              lang,
              candidates: withImported as unknown as Array<Record<string, unknown>>,
              providers: providers as unknown as Array<Record<string, unknown>>,
              fetchedAt,
              expiresAt
            });
            await db.dictCandidates.bulkPut(
              withImported.map((item) => ({
                id: item.id,
                queryKey: key,
                provider: item.provider,
                title: item.title,
                subtitle: item.subtitle,
                summary: item.summary,
                url: item.url,
                kind: item.kind,
                lang: item.lang,
                matchedBy: item.matchedBy,
                crossChecked: item.crossChecked === true,
                sources: item.sources as unknown as Array<Record<string, unknown>>,
                fetchedAt,
                expiresAt,
                importedEntryId: item.importedEntryId
              }))
            );
            await persistProviderStates(db, outcomes, fetchedAt);
          }
        );
        return ok<DictionaryCandidateResult>(MODULE, {
          query: q,
          candidates: withImported,
          providers,
          degraded: failed.length > 0,
          fromCache: false,
          notes,
          codes: failed.length ? ['PARTIAL_PROVIDERS'] : [],
          took
        });
      });

      if (shareable && !options.signal) {
        /* 只登记无 signal 的请求：预览带 signal 的调用可复用它，取消也不影响共享请求。 */
        onlineInFlight.set(key, request);
        const release = () => {
          if (onlineInFlight.get(key) === request) onlineInFlight.delete(key);
        };
        void request.then(release, release);
      }
      return request;
    },

    importCandidate(
      candidate: DictionaryCandidate
    ): Promise<ApiResponse<DictionaryImportResult>> {
      return guardAsync(MODULE, async () => {
        const title = text(candidate && candidate.title).trim();
        if (!title) {
          return ok<DictionaryImportResult>(MODULE, {
            ok: false,
            entryId: '',
            reason: 'invalid',
            reindexed: false
          });
        }
        const wn = getLegacyWF();
        const db = getTapinDatabase();
        await ensureLocalDatabase();
        const lang = text(candidate.lang) === 'en' ? 'en' : 'ja';
        /* 已有完整词条（基础词库或个人词典）时不再写入重复词条。 */
        const probe = wn.Dict.search(title, { limit: 5, lang });
        if (probe.success && probe.data && Array.isArray(probe.data.results)) {
          const exact = probe.data.results.find((hit) => {
            const entry = asRecord(hit.entry);
            const head = text(entry.headword).trim().toLowerCase();
            const tier = text(hit.tier);
            return (tier === 'full' || !tier) && head === title.toLowerCase();
          });
          if (exact) {
            const entry = asRecord(exact.entry);
            return ok<DictionaryImportResult>(MODULE, {
              ok: false,
              entryId: text(entry.entryId) || text(entry.id),
              reason: 'duplicate',
              reindexed: false
            });
          }
        }
        const duplicate = await findCustomWordDuplicate(db, lang, title, '');
        if (duplicate) {
          return ok<DictionaryImportResult>(MODULE, {
            ok: false,
            entryId: duplicate.id,
            reason: 'duplicate',
            reindexed: false
          });
        }
        const def = text(candidate.subtitle) || text(candidate.summary).slice(0, 160);
        const added = await addCustomWordRecord(
          wn,
          {
            lang,
            spelling: title,
            kana: '',
            ipa: '',
            pos: '',
            def,
            example: '',
            trans: '',
            level: ''
          },
          false
        );
        if (!added.ok || !added.word) {
          return ok<DictionaryImportResult>(MODULE, {
            ok: false,
            entryId: added.duplicateOf || '',
            reason: added.reason === 'duplicate' ? 'duplicate' : 'invalid',
            reindexed: false
          });
        }
        const entryId = added.word.id;
        const entryType = kindToEntryType(text(candidate.kind));
        const extra = {
          entryType,
          sourceRefs: candidate.sources,
          unverified: true,
          verified: false,
          reviewStatus: 'unreviewed',
          updatedAt: new Date().toISOString(),
          importedFrom: candidate.provider,
          importedUrl: candidate.url
        };
        const legacyWord = wn.Store.word(entryId);
        if (legacyWord) {
          Object.assign(legacyWord, extra);
          try {
            wn.Store.flush();
          } catch {
            /* 持久化失败不阻塞索引重建；下次写入会重新落盘 */
          }
          try {
            const row = await db.customWords.get(entryId);
            await db.customWords.put({
              ...(row || {}),
              ...extra,
              id: entryId,
              lang,
              spelling: title,
              sourceRefs: candidate.sources as unknown as Array<Record<string, unknown>>
            });
          } catch {
            /* Dexie 镜像失败时旧 Store 已保存词条 */
          }
        }
        const reindexed = reindexDict(wn);
        if (candidate.id) {
          try {
            const row = await db.dictCandidates.get(candidate.id);
            if (row) await db.dictCandidates.put({ ...row, importedEntryId: entryId });
          } catch {
            /* 候选标记失败不影响导入结果 */
          }
        }
        return ok<DictionaryImportResult>(MODULE, {
          ok: true,
          entryId,
          reason: 'added',
          reindexed
        });
      });
    },

    readWebPage(
      input: { url: string },
      options: ReadWebPageOptions = {}
    ): Promise<WebPageDoc> {
      return requestWebPage(input, options);
    }
  };
}
