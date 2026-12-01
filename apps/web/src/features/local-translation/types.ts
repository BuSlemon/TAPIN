/**
 * 本地翻译能力契约。
 * 该模块只依赖自身类型与注入的适配器，不引用应用的 services / React，
 * 便于后续整体迁移或替换为其他离线翻译实现。
 */

export type TranslationConfidence = 'high' | 'medium' | 'low';

/** 译文来源：命中语料原句 / 语料近似句 / 本地专有名词 / 本地词典逐词拼译 / 在线机翻 / 无结果。 */
export type TranslationKind =
  | 'corpus-exact'
  | 'corpus-approx'
  | 'proper-noun'
  | 'gloss'
  | 'machine'
  | 'none';

export interface LocalSegment {
  surface: string;
  base: string;
  reading: string;
  pos: string;
  meaning: string;
}

export interface LocalSearchHit {
  id: string;
  headword: string;
  kana: string;
  romaji: string;
  definition: string;
  pos: string;
  confidence: TranslationConfidence;
  score: number;
  matched: string;
  reasons: string[];
  /** 词条所属辞书 id（用于按辞书分类配色）；旧词条可能缺省。 */
  dictId?: string;
}

export interface LocalWord {
  id: string;
  headword: string;
  kana: string;
  romaji: string;
  definition: string;
  pos: string;
  confidence: TranslationConfidence;
  matched: string;
  reasons: string[];
  source: 'local' | 'suggestion';
  dictId?: string;
}

export interface LocalTranslationResult {
  query: string;
  /** 实际识别的输入语言；中文输入走反向翻译。 */
  lang: 'ja' | 'en' | 'zh';
  /** 译文语言：日/英输入译成中文，中文输入译成日语或英语。 */
  target: 'ja' | 'en' | 'zh';
  text: string;
  kind: TranslationKind;
  note: string;
  words: LocalWord[];
  took: number;
}

/** 应用侧注入的离线能力：语料、分词、辞书检索。 */
export interface LocalTranslationAdapters {
  /** 读取 SENT_ZH 之类整句译文；无命中返回空串。 */
  sentenceTranslation(lang: string, sentence: string): string;
  /** 当前语言可用的语料原句键（调用方负责缓存）。 */
  sentenceKeys(lang: string): string[];
  /** 中文译文反查原句：入参已 normalize，无命中返回空串。 */
  reverseSentence(target: 'ja' | 'en', zh: string): string;
  /** 中文译文反查可用的键（已 normalize，调用方负责缓存）。 */
  reverseSentenceKeys(target: 'ja' | 'en'): string[];
  /** 分词；无分词器时应退化为按空白/标点切分。 */
  segment(text: string, lang: string): LocalSegment[];
  search(query: string, lang: string, limit: number): Promise<LocalSearchHit[]>;
  suggest(query: string, lang: string, limit: number): Promise<LocalSearchHit[]>;
  /** 本地结果不可用时才调用的在线机翻；失败返回空串，不影响本地结果。 */
  machineTranslation?(
    input: string,
    source: 'ja' | 'en' | 'zh',
    target: 'ja' | 'en' | 'zh'
  ): Promise<string>;
}

export type TranslationLang = 'auto' | 'ja' | 'en';
