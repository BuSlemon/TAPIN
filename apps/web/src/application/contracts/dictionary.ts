/* 辞书服务契约。
 * 结构对齐既有 WF.Dict 响应，未来接后端时由 remote 适配器实现同一契约。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export type MatchConfidence = 'high' | 'medium' | 'low';

/** 词条类型：区分标准词、专名、俚语、方言、热梗等，决定页面徽章与学习池准入。 */
export type DictionaryEntryType =
  | 'standard'
  | 'proper-noun'
  | 'slang'
  | 'dialect'
  | 'meme'
  | 'pop-culture'
  | 'neologism'
  | 'loanword'
  | 'scenario'
  | 'abbreviation';

/** 匹配层级：full 完整命中，prefix 前后缀补全，fuzzy 纠错，related 关联补充。 */
export type DictionaryMatchTier = 'full' | 'prefix' | 'fuzzy' | 'related';

export type DictionaryProviderState =
  | 'idle'
  | 'loading'
  | 'ok'
  | 'empty'
  | 'error'
  | 'timeout'
  | 'unavailable'
  | 'canceled';

/** 义项下的短语 / 固定搭配。 */
export interface DictionaryPhrase {
  text: string;
  translation?: string;
  /** 所属义项 id，便于页面按义项归组展示。 */
  senseId?: string;
}

export interface DictionarySense {
  /** 义项稳定 id：优先使用数据源字段，缺省时适配器按 entryId + 序号生成。 */
  senseId?: string;
  pos: string;
  /** 原始语言释义（旧数据通常为日文 / 英文原文）。 */
  def: string;
  defZh: string;
  /** 英文释义，兼容旧数据的 defEn 字段。 */
  defEn?: string;
  /** 用法说明。 */
  usage?: string;
  /** 该义项下的短语 / 搭配。 */
  phrases?: DictionaryPhrase[];
  /** 该义项下的例句。 */
  examples?: DictionaryExample[];
  /** 该义项下的常用搭配纯文本。 */
  collocations?: string[];
}

export interface DictionaryAlias {
  text: string;
  type: string;
  lang?: string;
}

export interface DictionarySourceRef {
  url: string;
  title: string;
  publisher: string;
  retrievedAt: string;
  verified: boolean;
}

export interface DictionaryExample {
  text: string;
  translation: string;
  lang?: string;
}

export interface DictionaryEntry {
  entryId: string;
  lang: string;
  headword: string;
  /** 归一化词形：检索与学习引擎按此聚合同词形条目，缺省时回退 headword。 */
  lemma?: string;
  kana: string;
  romaji: string;
  levels: string[];
  /** 词条所属辞书 id 列表：同一单词可属于多个辞书，用于按辞书分类配色。 */
  dictIds?: string[];
  primaryZh: string;
  shortDef: string;
  senses: DictionarySense[];
  /** 以下为扩展元数据：旧词条可能缺省，页面必须容忍空值。 */
  entryType?: DictionaryEntryType;
  aliases?: DictionaryAlias[];
  pinyin?: string[];
  domain?: string;
  register?: string;
  regions?: string[];
  connotation?: string;
  offensivenessRisk?: string;
  usageScenes?: string[];
  memeStatus?: string;
  dictionaryOnly?: boolean;
  verified?: boolean;
  unverified?: boolean;
  lastVerifiedAt?: string;
  sourceRefs?: DictionarySourceRef[];
  /** 首条例句：兼容旧数据的单数 example 字段。 */
  example?: DictionaryExample;
  examples?: DictionaryExample[];
  collocations?: string[];
  /** 词形变化：活用形、复数、时态等。 */
  forms?: string[];
  /** 其他读音。 */
  readings?: string[];
  synonyms?: string[];
  antonyms?: string[];
  /** 语法说明（旧数据为纯文本）。 */
  grammar?: string;
  /** 音标（英语等）。 */
  ipa?: string;
  updatedAt?: string;
  reviewStatus?: string;
}

export interface DictionaryHit {
  entry: DictionaryEntry;
  score: number;
  confidence: MatchConfidence;
  matched: string;
  reasons: string[];
  tier?: DictionaryMatchTier;
  channel?: string;
}

export interface DictionarySuggestion {
  entry: DictionaryEntry;
  score: number;
  matched: string;
  channel: string;
  /** 补全命中的层级：完整 / 前缀 / 纠错 / 关联，页面据此排序与标注。 */
  tier?: DictionaryMatchTier;
  /** 命中原因：与检索结果同一套通道解释，页面据此展示「为什么命中」。 */
  reasons?: string[];
}

export interface DictionarySearchResult {
  query: string;
  detected: string;
  total: number;
  offset: number;
  limit: number;
  results: DictionaryHit[];
  degraded: boolean;
  notes: string[];
  codes: string[];
  /** 引擎给出的中文提示（如纯数字未命中），空态优先展示，避免暴露内部代码。 */
  notice?: string;
  took: number;
  /** 完整命中数量与最佳层级：上层据此决定是否继续联网检索。 */
  fullTotal?: number;
  hasFullMatch?: boolean;
  bestTier?: DictionaryMatchTier;
}

export interface DictionarySearchOptions {
  limit?: number;
  offset?: number;
  lang?: string;
  /** 仅作偏好时 false；需要严格限定语言时传 true。 */
  langStrict?: boolean;
}

export interface DictionaryStats {
  entries: number;
  dictionaries: number;
  byLang: Record<string, number>;
  quality: Record<string, number>;
  relations: { built: boolean; entries: number; edges: number };
  version: string;
  byType?: Record<string, number>;
  aliases?: number;
  withSources?: number;
  unverified?: number;
}

/** 联网候选：只作为候选展示，用户确认后才写入个人词典。 */
export interface DictionaryCandidate {
  id: string;
  provider: string;
  title: string;
  subtitle: string;
  summary: string;
  url: string;
  kind: string;
  lang: string;
  fetchedAt: number;
  ttl: number;
  verified: boolean;
  sources: DictionarySourceRef[];
  matchedBy: string;
  /** 同一候选在多个检索源出现时标记为交叉验证。 */
  crossChecked?: boolean;
  /** 已导入个人词典时记录词条 id，页面据此显示为已收藏。 */
  importedEntryId?: string;
}

export interface DictionaryProviderStatus {
  id: string;
  label: string;
  state: DictionaryProviderState;
  detail: string;
  ms: number;
}

export interface DictionaryCandidateResult {
  query: string;
  candidates: DictionaryCandidate[];
  providers: DictionaryProviderStatus[];
  degraded: boolean;
  fromCache: boolean;
  /** 缓存已过期但仍可用于展示（联网失败或离线时）。 */
  stale?: boolean;
  notes: string[];
  codes: string[];
  took: number;
}

export interface DictionaryCandidateOptions {
  limit?: number;
  /** 强制刷新，忽略 TTL 缓存。 */
  force?: boolean;
  /** 只读本地缓存，不发起网络请求（Search-as-you-type 的缓存阶段）。 */
  cacheOnly?: boolean;
  timeoutMs?: number;
  lang?: string;
  /** 输入变化时取消在途联网请求。 */
  signal?: AbortSignal;
}

export interface DictionaryImportResult {
  ok: boolean;
  entryId: string;
  reason: 'added' | 'duplicate' | 'invalid';
  reindexed: boolean;
}

/** 来源网页正文块：服务端已完成正文抽取，前端只负责按类型渲染。 */
export type WebPageBlockType = 'heading' | 'paragraph' | 'list' | 'quote' | 'code';

export interface WebPageBlock {
  type: WebPageBlockType;
  /** heading 专用：原始标题层级 1-6，前端统一降级为 h3/h4。 */
  level?: number;
  /** list 专用：true 为有序列表。 */
  ordered?: boolean;
  /** 纯文本；list 块一条即一项。 */
  text: string;
}

/** GET /api/web/page 成功响应中的 page 字段。 */
export interface WebPageDoc {
  requestedUrl: string;
  url: string;
  title: string;
  siteName: string;
  byline?: string;
  lang?: string;
  /** 抓取完成时间（毫秒时间戳）。 */
  fetchedAt: number;
  truncated: boolean;
  charCount: number;
  blocks: WebPageBlock[];
}

/** 网页读取失败码：与服务端 /api/web/page 契约一致。 */
export type WebPageErrorCode =
  | 'INVALID_URL'
  | 'BLOCKED_HOST'
  | 'FETCH_FAILED'
  | 'TIMEOUT'
  | 'TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'EMPTY_CONTENT'
  | 'HTTP_ERROR';

/** 来源网页读取失败：message 已是可直接展示的中文提示。 */
export class WebPageError extends Error {
  readonly code: WebPageErrorCode;

  constructor(code: WebPageErrorCode, message: string) {
    super(message);
    this.name = 'WebPageError';
    this.code = code;
  }
}

export interface ReadWebPageOptions {
  /** 页面卸载或用户返回时取消在途请求。 */
  signal?: AbortSignal;
}

export interface DictionaryService {
  readonly name: 'dictionary';
  search(query: string, options?: DictionarySearchOptions): Promise<ApiResponse<DictionarySearchResult>>;
  suggest(query: string, limit?: number): Promise<ApiResponse<DictionarySuggestion[]>>;
  entry(id: string): Promise<ApiResponse<DictionaryEntry | null>>;
  stats(): Promise<ApiResponse<DictionaryStats>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
  /** 联网候选检索：离线或网络不可用时返回降级结果，不伪造数据。 */
  searchOnline?(query: string, options?: DictionaryCandidateOptions): Promise<ApiResponse<DictionaryCandidateResult>>;
  /** 把候选写入个人词典并重建索引；重复写入返回 duplicate。 */
  importCandidate?(candidate: DictionaryCandidate): Promise<ApiResponse<DictionaryImportResult>>;
  /** 读取来源网页正文（服务端代理抓取并结构化）；失败抛出 WebPageError。 */
  readWebPage(input: { url: string }, options?: ReadWebPageOptions): Promise<WebPageDoc>;
}
