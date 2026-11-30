/* 导入生产线测试：格式识别、字段别名、去重、质量分级、批次持久化与回滚。 */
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
function top(res) {
  return res.results[0] ? res.results[0].entry.entryId : '';
}
function hit(res, id) { return res.results.some((r) => r.entry.entryId === id); }
function codes(list) { return list.map((e) => e.code); }

D.model.build(WF.Store.allWords(), { source: 'tapin-store' });
D.index.build(D.model.all());
D.relations.build(D.model.all());
const base = D.model.size();
ok('基础词库就绪', base > 40000, base);
ok('基础关系网可用', D.relations.has('ja-taberu') === true);

/* ------------------------------ 格式识别与拒绝 ------------------------------ */
let r = D.ingest.importText('   ', {});
ok('空内容拒绝', !r.ok && r.error.code === 'IMPORT_EMPTY', r);

r = D.ingest.importText('SQLite format 3\u0000fake', {});
ok('SQLite 明确拒绝', !r.ok && r.error.code === 'INVALID_FORMAT', r);

r = D.ingest.importText('hello', { fileName: 'words.db' });
ok('sqlite 扩展名拒绝', !r.ok && r.error.code === 'INVALID_FORMAT', r);

r = D.ingest.importText('hello world', {});
ok('未知内容拒绝', !r.ok && r.error.code === 'INVALID_FORMAT', r);

r = D.ingest.importText('a,b', { format: 'yaml' });
ok('未知显式格式拒绝', !r.ok && r.error.code === 'INVALID_FORMAT', r);

/* ------------------------------ JSON 导入 + 批内去重 ------------------------------ */
const jsonBatch = {
  entries: [
    {
      headword: '辞書工学', reading: 'じしょこうがく', romaji: 'jishokougaku', lang: 'ja', pos: '名词',
      senses: [{ pos: '名词', def: '辞书工程学；词典编纂学' }],
      synonyms: ['辞書学', '辞典学'],
      forms: ['辞書工学の'],
      example: { text: '辞書工学を研究する。', trans: '研究辞书工程学。' }
    },
    { spelling: '辞書工学', kana: 'じしょこうがく', senses: [{ def: '批内重复条目' }] }
  ]
};
const rJson = D.ingest.importText(JSON.stringify(jsonBatch), {
  format: 'json', source: 'test-json', license: 'CC0', fileName: 'batch.json'
});
ok('JSON 导入成功', rJson.ok === true, rJson);
ok('解析 2 条 / 接受 1 条 / 批内去重 1 条',
  rJson.parsed === 2 && rJson.accepted === 1 && rJson.duplicates === 1, rJson);
ok('模型条目 +1', D.model.size() === base + 1, { base, now: D.model.size() });
const jaId = rJson.entryIds[0];
const jaEntry = D.model.get(jaId);
ok('自动生成 imp- 前缀 id', jaId.indexOf('imp-') === 0, jaId);
ok('词条字段完整', !!jaEntry && jaEntry.headword === '辞書工学' && jaEntry.reading === 'じしょこうがく', jaEntry && {
  headword: jaEntry.headword, reading: jaEntry.reading
});
ok('中文释义正确', !!jaEntry && jaEntry.primaryZh.indexOf('辞书工程学') === 0, jaEntry && jaEntry.primaryZh);
ok('罗马音与词性保留', !!jaEntry && jaEntry.romajiKey === 'jishokougaku' && jaEntry.posFamily === 'noun', jaEntry && {
  romaji: jaEntry.romaji, pos: jaEntry.posFamily
});
ok('来源与许可记录', !!jaEntry && jaEntry.sourceId === 'test-json' && jaEntry.license === 'CC0', jaEntry && {
  source: jaEntry.sourceId, license: jaEntry.license
});
ok('同义词 / 词形 / 例句保留', !!jaEntry && jaEntry.synonyms.length === 2 && jaEntry.forms.length === 1 &&
  !!jaEntry.example && jaEntry.example.trans === '研究辞书工程学。', jaEntry && {
    synonyms: jaEntry.synonyms, forms: jaEntry.forms, example: jaEntry.example
  });
ok('导入词条质量分级为 unreviewed', !!jaEntry && jaEntry.quality === 'unreviewed', jaEntry && jaEntry.quality);
ok('索引可直接命中', D.index.head('辞書工学').some((e) => e.entryId === jaId));
r = D.match.search('辞書工学');
ok('按表記检索命中导入词条', top(r) === jaId, r.results.slice(0, 3).map((x) => x.entry.entryId));
r = D.match.search('じしょこうがく');
ok('按假名检索命中导入词条', top(r) === jaId, r.results.slice(0, 3).map((x) => x.entry.entryId));
r = D.match.search('jishokougaku');
ok('按罗马音检索命中导入词条', hit(r, jaId), r.results.slice(0, 3).map((x) => x.entry.entryId));
ok('关系网已失效等待重建', D.relations.has(jaId) === false);
ok('导入统计 activeBatches=1', D.ingest.stats().activeBatches === 1, D.ingest.stats());

/* ------------------------------ 与基础词库去重 ------------------------------ */
r = D.ingest.importText(JSON.stringify([
  { headword: '勉強', reading: 'べんきょう', senses: [{ def: '学习' }] }
]), {});
ok('重复基础词条整批拒绝', !r.ok && r.error.code === 'IMPORT_EMPTY', r);
ok('重复原因记录为 existing', r.error.detail && r.error.detail.duplicates === 1, r.error && r.error.detail);
ok('重复未新增模型条目', D.model.size() === base + 1, D.model.size());

/* ------------------------------ 质量分级校验（预览） ------------------------------ */
const policyText = JSON.stringify([
  { headword: '学習辞書', reading: 'がくしゅうじしょ', senses: [{ def: '学习词典' }] },
  { headword: '語彙工学', reading: 'ごいこうがく', senses: [{ defEn: 'vocabulary engineering' }] },
  { headword: '電子辞書学', senses: [{ def: '电子词典学' }] },
  { headword: '勉強機', reading: 'べんきょうき', senses: [{ def: '学习机' }], generatedByAI: true },
  { headword: '辞書設計', reading: 'じょしょせっけい', senses: [{ def: '辞书设计' }], generatedByAI: true, reviewStatus: 'verified' }
]);
let pv = D.ingest.parse(policyText, { format: 'json' });
ok('预览可解析', pv.ok === true, pv);
ok('预览仅 1 条合格', pv.rows.length === 1 && pv.rows[0].spelling === '学習辞書', pv.rows.map((x) => x.spelling));
const pvCodes = codes(pv.errors);
ok('缺中文释义被拒绝', pvCodes.indexOf('missing-zh') >= 0, pvCodes);
ok('日语缺读音被拒绝', pvCodes.indexOf('missing-reading') >= 0, pvCodes);
ok('AI 未审核被拒绝', pvCodes.filter((c) => c === 'ai-unverified').length === 2, pvCodes);
pv = D.ingest.parse(policyText, { format: 'json', allowReviewedAI: true });
ok('允许已审核 AI 时放行', pv.rows.length === 2 && pv.rows.some((x) => x.spelling === '辞書設計'), pv.rows.map((x) => x.spelling));

/* ------------------------------ CSV：别名 / 引号 / 列表拆分 / BOM ------------------------------ */
const csv = '\uFEFFword,reading,lang,pos,meaning,synonyms,forms\r\n' +
  'lexicographer,,en,noun,"词典编纂者，辞书作者",lexicology;dictionary,lexicographers\r\n';
const rCsv = D.ingest.importText(csv, { fileName: 'en.csv', source: 'test-csv' });
ok('CSV 导入成功', rCsv.ok === true && rCsv.format === 'csv', rCsv);
ok('CSV 英文语言推断', rCsv.ok && D.model.get(rCsv.entryIds[0]).lang === 'en', rCsv);
const enEntry = rCsv.ok ? D.model.get(rCsv.entryIds[0]) : null;
ok('CSV 引号内逗号完整保留', !!enEntry && enEntry.primaryZh.indexOf('词典编纂者') === 0, enEntry && enEntry.primaryZh);
ok('CSV 同义词按分号拆分', !!enEntry && enEntry.synonyms.length === 2 && enEntry.synonyms.indexOf('dictionary') >= 0,
  enEntry && enEntry.synonyms);
ok('CSV 词形列保留', !!enEntry && enEntry.forms.indexOf('lexicographers') >= 0, enEntry && enEntry.forms);
r = D.match.search('lexicographer');
ok('CSV 词条可按表記检索', top(r) === enEntry.entryId, r.results.slice(0, 3).map((x) => x.entry.entryId));
r = D.match.search('lexicographers');
ok('CSV 词条可按词形命中', hit(r, enEntry.entryId), r.results.slice(0, 4).map((x) => x.entry.entryId));

/* ------------------------------ TSV：中文表头别名 ------------------------------ */
const tsv = '表記\t読み\t品詞\t中文释义\t罗马音\n' +
  '語彙工学\tごいこうがく\t名词\t语汇工程学\tgoikougaku\n';
const rTsv = D.ingest.importText(tsv, { fileName: 'ja.tsv' });
ok('TSV 导入成功', rTsv.ok === true && rTsv.format === 'tsv', rTsv);
const tsvEntry = rTsv.ok ? D.model.get(rTsv.entryIds[0]) : null;
ok('TSV 中文表头映射', !!tsvEntry && tsvEntry.headword === '語彙工学' && tsvEntry.reading === 'ごいこうがく',
  tsvEntry && { headword: tsvEntry.headword, reading: tsvEntry.reading });
ok('TSV 罗马音与词性', !!tsvEntry && tsvEntry.romajiKey === 'goikougaku' && tsvEntry.posFamily === 'noun',
  tsvEntry && { romaji: tsvEntry.romaji, pos: tsvEntry.posFamily });
r = D.match.search('ごいこうがく');
ok('TSV 词条假名检索命中', top(r) === tsvEntry.entryId, r.results.slice(0, 3).map((x) => x.entry.entryId));

/* ------------------------------ XML：entry / sense / synonym / example ------------------------------ */
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<entries>\n' +
  '  <entry id="imp-xml-test" lang="ja" pos="名词">\n' +
  '    <headword>辞書設計</headword>\n' +
  '    <reading>じしょせっけい</reading>\n' +
  '    <sense pos="名词" zh="辞书设计" en="dictionary design"/>\n' +
  '    <synonym>辞書設計学</synonym>\n' +
  '    <example trans="进行辞书设计。">辞書設計を行う。</example>\n' +
  '  </entry>\n</entries>\n';
const rXml = D.ingest.importText(xml, { fileName: 'ja.xml' });
ok('XML 导入成功', rXml.ok === true && rXml.format === 'xml', rXml);
const xmlEntry = rXml.ok ? D.model.get('imp-xml-test') : null;
ok('XML 保留指定 id 与字段', !!xmlEntry && xmlEntry.headword === '辞書設計' && xmlEntry.reading === 'じしょせっけい',
  xmlEntry && { headword: xmlEntry.headword, reading: xmlEntry.reading });
ok('XML sense 属性解析', !!xmlEntry && xmlEntry.primaryZh === '辞书设计' && xmlEntry.primaryEn === 'dictionary design',
  xmlEntry && { zh: xmlEntry.primaryZh, en: xmlEntry.primaryEn });
ok('XML 同义词与例句解析', !!xmlEntry && xmlEntry.synonyms.indexOf('辞書設計学') >= 0 &&
  !!xmlEntry.example && xmlEntry.example.trans === '进行辞书设计。', xmlEntry && {
    synonyms: xmlEntry.synonyms, example: xmlEntry.example
  });
r = D.match.search('辞書設計');
ok('XML 词条可检索', top(r) === 'imp-xml-test', r.results.slice(0, 3).map((x) => x.entry.entryId));

/* ------------------------------ JSONL：坏行 / 重复 id ------------------------------ */
const jsonl = [
  JSON.stringify({ headword: '学習辞書', reading: 'がくしゅうじしょ', senses: [{ def: '学习词典' }] }),
  '{bad json',
  JSON.stringify({ id: 'ja-taberu', headword: '辞書理論', reading: 'じしょりろん', senses: [{ def: '辞书理论' }] }),
  JSON.stringify({ headword: '辞書理論', reading: 'じしょりろん', senses: [{ def: '辞书理论' }] })
].join('\n');
const rJsonl = D.ingest.importText(jsonl, {});
ok('JSONL 导入成功', rJsonl.ok === true && rJsonl.format === 'jsonl', rJsonl);
ok('JSONL 坏行被记录且不阻断', rJsonl.parsed === 4 && rJsonl.accepted === 2 &&
  codes(rJsonl.errors).indexOf('parse-error') >= 0, rJsonl);
ok('JSONL 重复 id 被拒绝', codes(rJsonl.errors).indexOf('duplicate-id') >= 0, rJsonl.errors);
ok('JSONL 无 id 的行自动分配', rJsonl.entryIds.every((id) => id.indexOf('imp-') === 0), rJsonl.entryIds);
r = D.match.search('がくしゅうじしょ');
ok('JSONL 词条可检索', hit(r, rJsonl.entryIds[0]), r.results.slice(0, 3).map((x) => x.entry.entryId));

/* ------------------------------ 版本 / 统计 / 持久化 ------------------------------ */
const versions = D.ingest.versions();
/* JSON / CSV / TSV / XML / JSONL 共 5 个成功批次（整批重复与预览不产生批次） */
ok('版本列表包含 5 个批次', versions.length === 5, versions.map((v) => v.batchId));
ok('版本按时间倒序', versions[0].batchId === rJsonl.batchId, versions.map((v) => v.batchId));
ok('版本记录格式与来源', versions.some((v) => v.format === 'json' && v.source === 'test-json'), versions);
const st = D.ingest.stats();
ok('统计导入条目数', st.importedEntries === rJson.accepted + rCsv.accepted + rTsv.accepted + rXml.accepted + rJsonl.accepted, st);
ok('统计拒绝与重复计数', st.duplicateEntries === 1 && st.rejectedEntries === 2, st);
ok('持久化成功', st.persisted === true && st.persistError === null, st);
const stored = JSON.parse(localStorage.getItem(D.ingest.STORAGE_KEY) || '[]');
ok('localStorage 写入批次', stored.length === 5 && stored.every((b) => b.entries.length > 0), stored.length);

/* ------------------------------ 回滚 ------------------------------ */
const beforeRollback = D.model.size();
const rb = D.ingest.rollback(rJson.batchId);
ok('批次回滚成功', rb.ok === true && rb.status === 'rolled-back', rb);
ok('回滚后模型条目减少', D.model.size() === beforeRollback - 1, { before: beforeRollback, now: D.model.size() });
ok('回滚后词条不可读', D.model.get(jaId) === null);
ok('回滚后索引清空', D.index.head('辞書工学').length === 0);
r = D.match.search('辞書工学');
ok('回滚后检索不再命中', !hit(r, jaId), r.results.slice(0, 3).map((x) => x.entry.entryId));
ok('回滚后关系网保持失效', D.relations.has(jaId) === false);
ok('重复回滚被拒绝', (() => { const x = D.ingest.rollback(rJson.batchId); return !x.ok && x.error.code === 'BATCH_NOT_ACTIVE'; })());
ok('不存在的批次被拒绝', (() => { const x = D.ingest.rollback('imp-none'); return !x.ok && x.error.code === 'BATCH_NOT_FOUND'; })());
ok('回滚状态可查询', D.ingest.versions().some((v) => v.batchId === rJson.batchId && v.status === 'rolled-back'));
const rAgain = D.ingest.importText(JSON.stringify({ headword: '辞書工学', reading: 'じしょこうがく', senses: [{ def: '辞书工程学' }] }), {});
ok('回滚后可重新导入', rAgain.ok === true && rAgain.accepted === 1, rAgain);
ok('重新导入后可检索', D.index.head('辞書工学').some((e) => e.entryId === rAgain.entryIds[0]));
ok('批次总数 6', D.ingest.versions().length === 6, D.ingest.versions().length);

/* ------------------------------ 基础词库未受影响 ------------------------------ */
ok('基础词条仍在', !!D.model.get('ja-taberu') && !!D.model.get('en-apple'));
r = D.match.search('食べる');
ok('基础检索仍正确', top(r) === 'ja-taberu', r.results.slice(0, 3).map((x) => x.entry.entryId));

/* ------------------------------ 重置 ------------------------------ */
const reset = D.ingest.reset();
ok('重置恢复基础条目数', reset.ok === true && D.model.size() === base, { base, now: D.model.size() });
ok('重置清空批次', D.ingest.versions().length === 0 && D.ingest.stats().activeBatches === 0, D.ingest.stats());
ok('重置清空持久化', localStorage.getItem(D.ingest.STORAGE_KEY) === null);
ok('重置后导入词条消失', D.index.head('lexicographer').length === 0);
ok('重置后基础词条可检索', D.match.search('食べる').results[0].entry.entryId === 'ja-taberu');
ok('重置后关系网需重建', D.relations.has('ja-taberu') === false);
D.relations.build(D.model.all());
ok('关系网重建正常', D.relations.has('ja-taberu') === true);

/* ------------------------------ 结果 ------------------------------ */
console.log('----------------------------------------');
console.log('test-ingest:', pass + '/' + (pass + fail), 'pass,', fail, 'fail');
if (fail) process.exitCode = 1;
