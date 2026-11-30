/* 本地笔记服务测试（P2）：真实 Dexie 事务、检索、标签、幂等保存与复习队列。 */

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KnowledgeHit } from '../../application/contracts/ai-chat';
import type { ApiResponse } from '../../shared/api';
import type { LegacyWF, LegacyWord } from '../legacy/types';
import { clearAllTables, getTapinDatabase } from './db/database';
import { invalidateMigrationCache } from './db/ready';
import { createLocalNotesService } from './notes';

const WORDS: LegacyWord[] = [
  {
    id: 'ja-n5-1',
    lang: 'ja',
    spelling: '水',
    kana: 'みず',
    romaji: 'mizu',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '水' }]
  },
  {
    id: 'ja-n5-2',
    lang: 'ja',
    spelling: '火',
    kana: 'ひ',
    romaji: 'hi',
    level: 'N5',
    pos: '名詞',
    senses: [{ defZh: '火' }]
  }
] as LegacyWord[];

function makeWF(): LegacyWF {
  const byId = new Map(WORDS.map((word) => [word.id, word]));
  return {
    Store: {
      boot: () => undefined,
      db: () => ({ schemaVersion: 2, activeLang: 'ja' }),
      allWords: () => WORDS,
      wordsOfDict: () => WORDS,
      wordsOfLang: (lang: string) => WORDS.filter((word) => word.lang === lang),
      word: (id: string) => byId.get(id) ?? null,
      dict: () => null,
      plan: () => null,
      settings: () => ({}),
      patchSettings: () => ({}),
      stats: () => ({}),
      flush: () => undefined,
      exportData: () => ({}),
      importData: (raw: unknown) => raw,
      resetData: () => undefined
    },
    Dict: {
      init: () => ({ success: true }),
      search: () => ({ success: true, data: { results: [] } }),
      suggest: () => ({ success: true, data: { items: [] } }),
      entry: () => ({ success: true, data: null }),
      stats: () => ({ success: true }),
      health: () => ({ success: true })
    },
    Grade: {
      THRESHOLDS: [],
      HINT_FACTOR: 0,
      gradeFor: () => {
        throw new Error('unused');
      },
      toneFor: () => {
        throw new Error('unused');
      },
      compute: () => {
        throw new Error('unused');
      },
      extraEligible: () => {
        throw new Error('unused');
      }
    },
    SRS: {
      reviewWeight: () => 0,
      schedule: () => ({}),
      dueCount: () => 0
    },
    DICTS: [{ id: 'jlpt-n5', lang: 'ja' }]
  } as unknown as LegacyWF;
}

function makeHit(overrides: Partial<KnowledgeHit> = {}): KnowledgeHit {
  return {
    entryId: 'ja-n5-1',
    lang: 'ja',
    spelling: '水',
    kana: 'みず',
    romaji: 'mizu',
    ipa: '',
    level: 'N5',
    pos: '名詞',
    primaryZh: '水',
    senses: [{ pos: '名詞', zh: '水', en: 'water' }],
    example: { text: '水を飲む。', trans: '喝水。', source: 'local' },
    dicts: ['jmdict'],
    source: 'local',
    score: 0.9,
    reasons: ['假名匹配'],
    ...overrides
  };
}

function dataOf<T>(response: ApiResponse<T>): T {
  if (!response.success) throw new Error(`${response.error.code}: ${response.error.message}`);
  return response.data;
}

beforeEach(async () => {
  vi.stubGlobal('window', { WF: makeWF() });
  const db = getTapinDatabase();
  await db.open();
  await clearAllTables(db);
  invalidateMigrationCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('本地笔记服务', () => {
  it('创建、检索、标签、更新与删除都走真实存储', async () => {
    const notes = createLocalNotesService();
    const created = dataOf(
      await notes.create({
        content: '今天学了水\n第二行',
        tags: [' 日语 ', '日语', '这是一个超过十二个字的标签名称'],
        links: [{ kind: 'entry', refId: 'ja-n5-1', label: '水', href: '/word/ja-n5-1' }]
      })
    );

    expect(created.title).toBe('今天学了水');
    expect(created.kind).toBe('manual');
    expect(created.tags).toHaveLength(2);
    expect(created.tags[0]).toBe('日语');
    expect(created.tags[1].length).toBeLessThanOrEqual(12);
    expect(created.links[0]).toMatchObject({ kind: 'entry', href: '/word/ja-n5-1' });

    expect(dataOf(await notes.list({ query: '第二行' }))).toHaveLength(1);
    expect(dataOf(await notes.list({ query: 'hello' }))).toHaveLength(0);
    expect(dataOf(await notes.list({ tag: '日语' }))).toHaveLength(1);
    expect(dataOf(await notes.list({ tag: '不存在' }))).toHaveLength(0);
    expect(dataOf(await notes.tags()).sort()).toEqual(['日语', created.tags[1]].sort());

    const updated = dataOf(
      await notes.update(created.id, { content: '更新后的正文', title: '' })
    );
    expect(updated.title).toBe('更新后的正文');

    const renamed = dataOf(await notes.update(created.id, { title: '新标题' }));
    expect(renamed.title).toBe('新标题');
    expect(renamed.content).toBe('更新后的正文');

    const stats = dataOf(await notes.stats());
    expect(stats.total).toBe(1);
    expect(stats.byKind.manual).toBe(1);
    expect(stats.queue).toBe(0);

    dataOf(await notes.remove(created.id));
    expect((await notes.get(created.id)).success).toBe(false);
    expect(dataOf(await notes.list())).toEqual([]);
    expect(await getTapinDatabase().noteLinks.count()).toBe(0);
  });

  it('AI 单词卡保存为真实 payload，且重复保存幂等', async () => {
    const notes = createLocalNotesService();
    const hit = makeHit();
    const first = dataOf(
      await notes.saveCard({
        card: { id: 'card-1', type: 'word', payload: hit },
        conversationId: 'c1',
        messageId: 'm1'
      })
    );

    expect(first.kind).toBe('word');
    expect(first.source).toBe('ai_card');
    expect(first.content).toContain('水');
    expect(first.content).toContain('水を飲む。');
    expect(first.duplicate).toBeUndefined();
    expect(first.links.some((link) => link.kind === 'entry' && link.href === '/word/ja-n5-1')).toBe(
      true
    );
    expect(first.links.some((link) => link.kind === 'aiCard')).toBe(true);
    expect(first.links.some((link) => link.kind === 'aiMessage')).toBe(true);
    expect(first.links.some((link) => link.kind === 'conversation')).toBe(true);

    const second = dataOf(
      await notes.saveCard({
        card: { id: 'card-1', type: 'word', payload: hit },
        conversationId: 'c1',
        messageId: 'm1'
      })
    );
    expect(second.duplicate).toBe(true);
    expect(second.id).toBe(first.id);
    expect(dataOf(await notes.stats()).total).toBe(1);
  });

  it('AI 助手消息保存为总结笔记，且重复保存幂等', async () => {
    const notes = createLocalNotesService();
    const first = dataOf(
      await notes.saveMessage({
        conversationId: 'c1',
        messageId: 'm2',
        content: '第一行摘要\n补充说明'
      })
    );
    expect(first.kind).toBe('summary');
    expect(first.source).toBe('ai_chat');
    expect(first.title).toBe('第一行摘要');
    expect(first.tags).toContain('AI 对话');
    expect(first.links.map((link) => link.kind).sort()).toEqual(['aiMessage', 'conversation']);

    const second = dataOf(
      await notes.saveMessage({
        conversationId: 'c1',
        messageId: 'm2',
        content: '第一行摘要\n补充说明'
      })
    );
    expect(second.duplicate).toBe(true);
    expect(second.id).toBe(first.id);
  });

  it('查词结果保存为辞书笔记，仅本地词库存在时给词条链接', async () => {
    const notes = createLocalNotesService();
    const first = dataOf(await notes.saveEntry({ hit: makeHit() }));
    expect(first.kind).toBe('word');
    expect(first.source).toBe('dictionary');
    expect(first.links[0]).toMatchObject({ kind: 'entry', href: '/word/ja-n5-1' });

    const duplicate = dataOf(await notes.saveEntry({ hit: makeHit() }));
    expect(duplicate.duplicate).toBe(true);

    const ghost = dataOf(await notes.saveEntry({ hit: makeHit({ entryId: 'ghost', spelling: '幽' }) }));
    expect(ghost.links[0].kind).toBe('entry');
    expect(ghost.links[0].href).toBeUndefined();
  });

  it('复习队列校验真实词条，去重、排序、移除与清空均可验证', async () => {
    const notes = createLocalNotesService();
    const bad = await notes.enqueue('missing');
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.code).toBe('NOTE_WORD_NOT_FOUND');

    const first = dataOf(await notes.enqueue('ja-n5-1', 'ja', 'n1'));
    expect(first).toMatchObject({ wordId: 'ja-n5-1', spelling: '水', primaryZh: '水', noteId: 'n1' });
    const duplicate = dataOf(await notes.enqueue('ja-n5-1', 'ja'));
    expect(duplicate.addedAt).toBe(first.addedAt);
    const second = dataOf(await notes.enqueue('ja-n5-2'));
    expect(second.spelling).toBe('火');

    expect(dataOf(await notes.stats()).queue).toBe(2);
    expect(dataOf(await notes.queue('ja')).map((item) => item.wordId)).toEqual([
      'ja-n5-1',
      'ja-n5-2'
    ]);

    expect(dataOf(await notes.dequeue('ja-n5-1')).removed).toBe(true);
    expect(dataOf(await notes.dequeue('ja-n5-1')).removed).toBe(false);
    expect(dataOf(await notes.clearQueue())).toEqual({ removed: 1 });
    expect(dataOf(await notes.queue())).toEqual([]);
  });

  it('检索不区分大小写，并覆盖标题、正文与标签', async () => {
    const notes = createLocalNotesService();
    dataOf(
      await notes.create({
        title: 'Hello Title',
        content: '正文 Keyword',
        tags: ['TagOne']
      })
    );
    expect(dataOf(await notes.list({ query: 'hello' }))).toHaveLength(1);
    expect(dataOf(await notes.list({ query: 'keyword' }))).toHaveLength(1);
    expect(dataOf(await notes.list({ query: 'tagone' }))).toHaveLength(1);
  });
});
