import test from 'node:test';
import assert from 'node:assert/strict';
import { entryById, grammarSearch, initKnowledge, knowledgeStats, search } from './knowledge.ts';

initKnowledge();

test('知识库加载真实语料', () => {
  const stats = knowledgeStats();
  assert.ok(Number(stats.ja) > 20_000);
  assert.ok(Number(stats.en) > 9_000);
  assert.ok(Number(stats.grammar) > 20);
  assert.deepEqual(stats.errors, []);
});

test('英文拼写精确检索命中真实词条', () => {
  const hits = search('sustain', { lang: 'en', limit: 5 });
  assert.ok(hits.length > 0);
  assert.equal(hits[0].spelling, 'sustain');
  assert.equal(hits[0].entryId, 'en-sustain');
  assert.ok(hits[0].reasons.some((reason) => reason.includes('完全一致')));
  assert.ok(entryById('en-sustain'));
});

test('中文释义检索日语词', () => {
  const hits = search('维持', { lang: 'ja', limit: 6 });
  assert.ok(hits.some((hit) => hit.spelling === '維持'));
});

test('描述性模糊查词返回候选与理由', () => {
  const hits = search('想不起一个英语单词，意思是勉强维持', { lang: 'en', limit: 8 });
  assert.ok(hits.length > 0);
  assert.ok(hits[0].score > 0);
  assert.ok(hits[0].reasons.length > 0);
  assert.ok(hits.every((hit) => hit.entryId && hit.spelling));
});

test('语法检索命中真实语法条目', () => {
  const items = grammarSearch('ください', 5);
  assert.ok(items.length > 0);
  assert.ok(items[0].name.includes('ください'));
  assert.ok(items[0].id);
});
