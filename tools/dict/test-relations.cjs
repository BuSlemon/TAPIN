/* 关系网络测试：真实数据下的同义/反义/关联/词形/变体/搭配/翻译、来源与撤销。 */
'use strict';
const { loadApp } = require('./load-app.cjs');

const WF = loadApp(null, { engine: true });
const D = WF.DictEngine;

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail));
}
function group(entryId, type) {
  const r = D.relations.of(entryId);
  return r ? r.groups[type] : [];
}

D.model.build(WF.Store.allWords());
D.index.build(D.model.all());
const built = D.relations.build(D.model.all());
ok('关系网络构建成功', built.edges > 10000 && built.entries > 1000, built);
const st = D.relations.stats();
ok('同义关系存在', st.byType.synonym > 5000, st.byType);
ok('反义关系存在', st.byType.antonym > 100, st.byType);
ok('关联关系存在', st.byType.related > 50, st.byType);
ok('词形关系存在', st.byType.form > 10000, st.byType);
ok('搭配关系存在', st.byType.collocation > 50, st.byType);
ok('变体关系存在', st.byType.variant > 0, st.byType);

/* ------------------------------ 日语：同义 / 关联 / 词形 / 搭配 ------------------------------ */
const taberuSyn = group('ja-taberu', 'synonym');
ok('食べる 同义含 食う', taberuSyn.some((x) => x.headword === '食う' && x.resolved), taberuSyn);
ok('同义关系带来源', taberuSyn.every((x) => x.source === 'entry.synonyms' && typeof x.confidence === 'number'), taberuSyn[0]);

const taberuRel = group('ja-taberu', 'related');
ok('食べる 关联含 飲む', taberuRel.some((x) => x.headword === '飲む'), taberuRel);

const taberuForm = group('ja-taberu', 'form');
ok('食べる 词形含 食べます', taberuForm.some((x) => x.label === '食べます'), taberuForm.slice(0, 4));
ok('食べる 搭配非空', group('ja-taberu', 'collocation').length > 0, group('ja-taberu', 'collocation'));

/* ------------------------------ 英语：同义 / 反义 ------------------------------ */
const synEn = group('en-big', 'synonym');
ok('big 同义非空', synEn.length > 0, synEn.slice(0, 5));
const antOwner = D.model.all().find((e) => e.lang === 'en' && e.antonyms.length > 0);
ok('存在带反义词的英语词条', !!antOwner);
if (antOwner) {
  const antEn = group(antOwner.entryId, 'antonym');
  ok('英语反义关系非空', antEn.length > 0, [antOwner.headword, antEn]);
  ok('英语反义关系已解析或保留标签', antEn.every((x) => x.resolved || x.label), antEn);
}

/* ------------------------------ 跨语言翻译候选 ------------------------------ */
const tr = group('ja-taberu', 'translation');
ok('食べる 翻译候选非空', tr.length > 0, tr);
ok('食べる 翻译全部为英语', tr.every((x) => x.lang === 'en'), tr.map((x) => x.lang));
ok('食べる 翻译带来源和线索', tr.every((x) => x.source === 'zh-gloss' && x.via), tr[0]);
ok('翻译数量受限', tr.length <= 8, tr.length);
ok('翻译命中 eat 类词条', tr.some((x) => x.headword === 'eat' || x.headword === 'eating'), tr.map((x) => x.headword));

const trEn = group('en-apple', 'translation');
ok('apple 翻译候选为日语', trEn.every((x) => x.lang === 'ja'), trEn.map((x) => x.lang));

/* ------------------------------ 双向性 ------------------------------ */
const kuu = D.model.all().find((e) => e.lang === 'ja' && e.headword === '食う');
ok('食う 词条存在', !!kuu);
if (kuu) {
  const back = group(kuu.entryId, 'synonym');
  ok('同义关系双向', back.some((x) => x.entryId === 'ja-taberu'), back.map((x) => x.headword));
}
const variantOwner = D.model.all().find((e) => group(e.entryId, 'variant').length > 0);
ok('存在变体关系词条', !!variantOwner, st.byType.variant);
if (variantOwner) {
  const target = group(variantOwner.entryId, 'variant')[0];
  const back = group(target.entryId, 'variant');
  ok('变体关系双向', back.some((x) => x.entryId === variantOwner.entryId), [variantOwner.headword, target.headword]);
}

/* ------------------------------ 人工关系：新增 / 撤销 / 持久化 ------------------------------ */
const added = D.relations.add({ from: 'ja-taberu', to: 'ja-iku', type: 'related', source: 'manual', confidence: 0.95, batchId: 'test-batch-1' });
ok('人工关系新增成功', added.ok === true, added);
ok('人工关系出现在 of()', group('ja-taberu', 'related').some((x) => x.entryId === 'ja-iku' && x.source === 'manual'));
ok('人工关系反向可见', group('ja-iku', 'related').some((x) => x.entryId === 'ja-taberu'));
ok('人工关系列表可查', D.relations.listManual().length === 1, D.relations.listManual());
ok('人工关系带 id', !!D.relations.listManual()[0].id);

const relId = D.relations.listManual()[0].id;
ok('按 id 撤销', D.relations.remove(relId) === true);
ok('撤销后不可见', !group('ja-taberu', 'related').some((x) => x.source === 'manual'));

D.relations.add({ from: 'ja-taberu', to: 'ja-iku', type: 'related', source: 'manual', batchId: 'test-batch-2' });
D.relations.add({ from: 'ja-taberu', to: 'ja-iku', type: 'synonym', source: 'manual', batchId: 'test-batch-2' });
ok('按批次撤销两条', D.relations.undoBatch('test-batch-2') === 2);
ok('批次撤销后清空', D.relations.listManual().length === 0);

/* 持久化：写入后重建仍可读回 */
D.relations.add({ from: 'ja-taberu', to: 'ja-iku', type: 'related', source: 'manual', batchId: 'persist-batch' });
D.relations.reset();
D.relations.build(D.model.all());
ok('人工关系持久化恢复', group('ja-taberu', 'related').some((x) => x.source === 'manual'), D.relations.listManual());
D.relations.undoBatch('persist-batch');

/* ------------------------------ 非法输入 ------------------------------ */
ok('未知词条拒绝', D.relations.add({ from: 'nope', to: 'ja-iku', type: 'related' }).ok === false);
ok('非法类型拒绝', D.relations.add({ from: 'ja-taberu', to: 'ja-iku', type: 'hack' }).ok === false);
ok('缺少目标拒绝', D.relations.add({ from: 'ja-taberu', type: 'related' }).ok === false);
ok('未知词条 of() 返回 null', D.relations.of('nope') === null);

/* ------------------------------ 性能 ------------------------------ */
const sample = D.model.all().filter((e, i) => i % 200 === 0).slice(0, 200);
const t0 = Date.now();
sample.forEach((e) => D.relations.of(e.entryId, { translation: false }));
const ms = Date.now() - t0;
ok('200 次关系查询 < 800ms', ms < 800, ms);

console.log(JSON.stringify({ pass, fail, ms, stats: D.relations.stats() }, null, 1));
process.exit(fail ? 1 : 0);
