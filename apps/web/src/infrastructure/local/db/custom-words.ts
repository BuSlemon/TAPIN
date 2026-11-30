/* 自定义词库：Dexie 为唯一可信来源，旧运行时只作为词条索引缓存。
 *
 * 旧 Store 仍负责词条索引、去重与 id 生成，因此新增词必须经由它写入；
 * 写入成功后立即镜像到 Dexie。启动、恢复备份与重置时按 Dexie 集合回填或清理
 * 旧运行时缓存，避免备份/知识库读到过期快照。
 */

import type { LegacyStore, LegacyWord } from '../../legacy/types';
import type { TapinDatabase } from './database';
import type { CustomWordRecord } from './schema';

export interface CustomWordReconcileResult {
  /** 旧运行时独有、已并入 Dexie 的条数（修复旧版本写入缺口）。 */
  adopted: number;
  /** 是否重建了旧运行时词条索引缓存。 */
  injected: boolean;
}

/** 稳定排序：新词按创建时间，迁移词缺少 createdAt 时按 id 兜底。 */
function sortCustomWords(words: CustomWordRecord[]): CustomWordRecord[] {
  return words.sort((left, right) => {
    const a = typeof left.createdAt === 'number' ? left.createdAt : 0;
    const b = typeof right.createdAt === 'number' ? right.createdAt : 0;
    if (a !== b) return a - b;
    return String(left.id).localeCompare(String(right.id));
  });
}

export async function listCustomWords(db: TapinDatabase): Promise<CustomWordRecord[]> {
  return sortCustomWords(await db.customWords.toArray());
}

function sameIds(left: Array<{ id: string }>, right: Array<{ id: string }>): boolean {
  if (left.length !== right.length) return false;
  const ids = new Set(left.map((word) => String(word.id)));
  return right.every((word) => ids.has(String(word.id)));
}

/**
 * 用给定集合替换旧运行时的自定义词缓存。
 * 通过旧 Store 的导入入口重建 WORD_MAP / ALL_WORDS / DICT_WORDS 与搜索索引，
 * 保证恢复备份或重置后无需刷新页面即可生效；集合一致时不做任何写入。
 */
export function replaceLegacyCustomWords(
  store: LegacyStore,
  words: CustomWordRecord[]
): boolean {
  const current = store.customWords();
  if (sameIds(current, words)) return false;
  const legacy = store.db();
  const payload = {
    app: 'TAPIN',
    schemaVersion: legacy.schemaVersion,
    db: { ...legacy, customWords: words }
  };
  store.importData(JSON.stringify(payload));
  return true;
}

/**
 * 启动时对齐两侧数据：
 * 1. 旧运行时独有的词（旧版本直接写入 localStorage）并入 Dexie，避免升级丢词；
 * 2. Dexie 独有的词（恢复备份）回填旧运行时索引，保证可搜索、可学习。
 */
export async function reconcileCustomWords(
  db: TapinDatabase,
  store: LegacyStore
): Promise<CustomWordReconcileResult> {
  const dexieWords = await listCustomWords(db);
  const legacyWords = store.customWords() as LegacyWord[];
  const dexieIds = new Set(dexieWords.map((word) => String(word.id)));
  const legacyOnly = legacyWords.filter((word) => !dexieIds.has(String(word.id)));
  const adopted: CustomWordRecord[] = legacyOnly.map((word) => ({
    ...word,
    id: String(word.id),
    lang: typeof word.lang === 'string' && word.lang ? word.lang : 'ja',
    spelling: typeof word.spelling === 'string' ? word.spelling : ''
  }));
  if (adopted.length) await db.customWords.bulkPut(adopted);
  const merged = sortCustomWords([...dexieWords, ...adopted]);
  const injected = replaceLegacyCustomWords(store, merged);
  return { adopted: legacyOnly.length, injected };
}

/** 重置数据时清空旧运行时缓存；失败会抛错，由调用方决定是否继续。 */
export function clearLegacyCustomWords(store: LegacyStore): boolean {
  return replaceLegacyCustomWords(store, []);
}

/** Dexie 侧的重复检查：旧运行时索引可能尚未包含恢复后的词。 */
export async function findCustomWordDuplicate(
  db: TapinDatabase,
  lang: string,
  spelling: string,
  kana: string
): Promise<CustomWordRecord | null> {
  const normalized = lang === 'en' ? spelling.trim().toLowerCase() : spelling.trim();
  const words = await listCustomWords(db);
  return (
    words.find((word) => {
      const wordLang = typeof word.lang === 'string' ? word.lang : 'ja';
      if (wordLang !== lang) return false;
      const rawSpelling = typeof word.spelling === 'string' ? word.spelling : '';
      const wordNormalized =
        typeof word.normalizedSpelling === 'string'
          ? word.normalizedSpelling
          : wordLang === 'en'
            ? rawSpelling.toLowerCase()
            : rawSpelling;
      const wordKana = typeof word.kana === 'string' ? word.kana : '';
      return wordNormalized === normalized || (Boolean(kana) && wordKana === kana);
    }) || null
  );
}
