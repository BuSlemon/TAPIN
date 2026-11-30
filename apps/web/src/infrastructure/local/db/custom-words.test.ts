/* 自定义词对齐测试：Dexie 为可信来源，旧运行时集合作为缓存被回填或清理。 */

import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { LegacyStore, LegacyWord } from '../../legacy/types';
import { clearLegacyCustomWords, listCustomWords, reconcileCustomWords, replaceLegacyCustomWords } from './custom-words';
import { TapinDatabase } from './database';

let seq = 0;
const opened: TapinDatabase[] = [];

function createDb(): TapinDatabase {
  const db = new TapinDatabase(`tapin-test-custom-words-${Date.now()}-${seq++}`);
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

function word(id: string, extra: Partial<LegacyWord> = {}): LegacyWord {
  return { id, lang: 'ja', spelling: id, ...extra };
}

/** 只实现对齐逻辑用到的三个入口，其余方法在测试中不会被调用。 */
function fakeStore(initial: LegacyWord[] = []): { store: LegacyStore; current: () => LegacyWord[]; imports: () => number } {
  let custom = initial.slice();
  let imports = 0;
  const store = {
    customWords: () => custom.slice(),
    db: () => ({ schemaVersion: 2 }),
    importData: (raw: unknown) => {
      const parsed = JSON.parse(String(raw)) as { db: { customWords: LegacyWord[] } };
      custom = parsed.db.customWords.slice();
      imports += 1;
      return { ok: true };
    }
  } as unknown as LegacyStore;
  return { store, current: () => custom.slice(), imports: () => imports };
}

describe('listCustomWords', () => {
  it('按 createdAt 升序，缺失 createdAt 的迁移词排在最前并按 id 兜底', async () => {
    const db = createDb();
    await db.customWords.bulkPut([
      { id: 'newer', lang: 'ja', spelling: '新しい', createdAt: 20 },
      { id: 'older', lang: 'ja', spelling: '古い', createdAt: 10 },
      { id: 'migrated-b', lang: 'ja', spelling: 'b' },
      { id: 'migrated-a', lang: 'ja', spelling: 'a' }
    ]);

    const ids = (await listCustomWords(db)).map((item) => item.id);
    expect(ids).toEqual(['migrated-a', 'migrated-b', 'older', 'newer']);
  });
});

describe('replaceLegacyCustomWords', () => {
  it('集合一致时不写旧运行时', () => {
    const { store, imports } = fakeStore([word('custom-1')]);
    const replaced = replaceLegacyCustomWords(store, [
      { id: 'custom-1', lang: 'ja', spelling: 'custom-1' }
    ]);
    expect(replaced).toBe(false);
    expect(imports()).toBe(0);
  });

  it('集合不同时整体重建旧运行时缓存', () => {
    const { store, current, imports } = fakeStore([word('custom-1')]);
    const replaced = replaceLegacyCustomWords(store, [
      { id: 'custom-2', lang: 'ja', spelling: 'custom-2' }
    ]);
    expect(replaced).toBe(true);
    expect(imports()).toBe(1);
    expect(current().map((item) => item.id)).toEqual(['custom-2']);
  });
});

describe('reconcileCustomWords', () => {
  it('旧运行时独有的词并入 Dexie，已包含合并集的缓存不重写', async () => {
    const db = createDb();
    await db.customWords.put({ id: 'shared', lang: 'ja', spelling: 'shared' });
    const { store, current, imports } = fakeStore([word('shared'), word('legacy-only')]);

    const result = await reconcileCustomWords(db, store);

    expect(result.adopted).toBe(1);
    // 旧运行时索引本就包含合并后的两道词，无需重复写入。
    expect(result.injected).toBe(false);
    expect(imports()).toBe(0);
    expect(await db.customWords.get('legacy-only')).toMatchObject({ lang: 'ja', spelling: 'legacy-only' });
    expect(current().map((item) => item.id).sort()).toEqual(['legacy-only', 'shared']);
  });

  it('Dexie 独有的词（恢复备份）回填旧运行时缓存', async () => {
    const db = createDb();
    await db.customWords.put({ id: 'restored', lang: 'ja', spelling: 'restored' });
    const { store, current } = fakeStore([]);

    const result = await reconcileCustomWords(db, store);

    expect(result.adopted).toBe(0);
    expect(result.injected).toBe(true);
    expect(current().map((item) => item.id)).toEqual(['restored']);
  });

  it('两侧一致时不写入并报告未重建', async () => {
    const db = createDb();
    await db.customWords.put({ id: 'same', lang: 'ja', spelling: 'same' });
    const { store, imports } = fakeStore([word('same')]);

    const result = await reconcileCustomWords(db, store);

    expect(result).toEqual({ adopted: 0, injected: false });
    expect(imports()).toBe(0);
  });
});

describe('clearLegacyCustomWords', () => {
  it('清空旧运行时缓存', () => {
    const { store, current } = fakeStore([word('custom-1')]);
    expect(clearLegacyCustomWords(store)).toBe(true);
    expect(current()).toEqual([]);
  });

  it('缓存已空时不重复写入', () => {
    const { store, imports } = fakeStore([]);
    expect(clearLegacyCustomWords(store)).toBe(false);
    expect(imports()).toBe(0);
  });
});
