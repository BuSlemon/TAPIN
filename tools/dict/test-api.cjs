/* 统一 API 门面测试：初始化、检索、词条、关系、导入、统计、健康检查、取消与超时。 */
'use strict';
const { loadApp } = require('./load-app.cjs');

const WF = loadApp(null, { engine: true });
const Dict = WF.Dict;
const D = WF.DictEngine;

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail));
}
function shape(res) {
  return !!res && Object.keys(res).sort().join(',') === 'data,error,meta,success';
}
function metaOk(res, kind) {
  return !!(res && res.meta && typeof res.meta.requestId === 'string' && res.meta.requestId &&
    res.meta.kind === kind && typeof res.meta.elapsed === 'number');
}

const SENTENCE = '我今天吃了苹果然后去学校学习日语并且和朋友一起看电影非常开心'.repeat(2);

(async function main() {
  /* ------------------------------ 初始化前 ------------------------------ */
  ok('API 已挂载', !!Dict && Dict.VERSION === 'v1', Dict && Dict.VERSION);
  ok('初始化前 ready=false', Dict.ready() === false);
  let r = Dict.search('食べる');
  ok('初始化前返回统一结构', shape(r));
  ok('初始化前 ENGINE_NOT_READY', r.success === false && r.error.code === 'ENGINE_NOT_READY', r.error);
  ok('初始化前 meta 完整', metaOk(r, 'search'), r.meta);

  /* ------------------------------ 初始化 ------------------------------ */
  r = Dict.init();
  ok('init 成功', r.success === true && r.data.status === 'ready', r.error);
  ok('init 返回词条数', r.data.entries > 47000, r.data.entries);
  ok('init 词条数与模型一致', r.data.entries === D.model.size(), [r.data.entries, D.model.size()]);
  ok('init 有版本信息', r.data.versions && r.data.versions.api === 'v1', r.data.versions);
  ok('init 后 ready=true', Dict.ready() === true);

  const entries0 = D.model.size();
  r = Dict.init();
  ok('重复 init 幂等', r.success === true && r.data.entries === entries0, r.error);

  /* ------------------------------ 检索 ------------------------------ */
  r = Dict.search('食べる');
  ok('search 统一结构', shape(r));
  ok('search 成功', r.success === true && r.error === null, r.error);
  ok('search Top1 食べる', r.data.results[0] && r.data.results[0].entry.entryId === 'ja-taberu',
    r.data.results.slice(0, 3).map((x) => x.entry.entryId));
  ok('search meta 完整', metaOk(r, 'search') && r.meta.elapsed >= 0, r.meta);
  ok('search 带耗时与匹配依据', typeof r.data.took === 'number' && r.data.results[0].reasons.length > 0);
  const rid1 = r.meta.requestId;
  r = Dict.search('たべる');
  ok('requestId 不重复', r.meta.requestId !== rid1, [rid1, r.meta.requestId]);
  ok('たべる 命中 食べる', r.data.results[0].entry.entryId === 'ja-taberu');

  r = Dict.search('   ');
  ok('空查询 INVALID_QUERY', r.success === false && r.error.code === 'INVALID_QUERY', r.error);
  r = Dict.search('あ'.repeat(130));
  ok('超长查询 QUERY_TOO_LONG', r.success === false && r.error.code === 'QUERY_TOO_LONG', r.error);
  r = Dict.search('https://example.com/a');
  ok('URL 返回空结果与提示', r.success === true && r.data.results.length === 0 &&
    r.data.codes.indexOf('UNSUPPORTED_URL') >= 0 && !!r.data.notice, r.data && r.data.codes);
  r = Dict.search('123456');
  ok('纯数字返回空结果与提示', r.success === true && r.data.results.length === 0 &&
    r.data.codes.indexOf('UNSUPPORTED_NUMBER') >= 0 && !!r.data.notice &&
    r.data.notice.indexOf('UNSUPPORTED') < 0, r.data && r.data.codes);

  /* 纯数字先走常规召回：表記 / 别名 / 前缀，确有命中时不再返回 UNSUPPORTED_NUMBER。 */
  r = Dict.search('1');
  const hitJaOne = findHit(r, (e) => e.entryId === 'ja-jmdict-1160790');
  ok('纯数字 1 → 一（别名）', !!hitJaOne && hasReason(hitJaOne, 'alias'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  const hitJaDigitOne = findHit(r, (e) => e.entryId === 'ja-jmdict-1149130');
  ok('纯数字 1 → １（表記）', !!hitJaDigitOne && hasReason(hitJaDigitOne, 'exact'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('12');
  const hitJaTwelve = findHit(r, (e) => e.entryId === 'ja-jmdict-1334890');
  ok('纯数字 12 → 十二（别名）', !!hitJaTwelve && hasReason(hitJaTwelve, 'alias'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('０');
  ok('全角 ０ → ０', !!findHit(r, (e) => e.entryId === 'ja-jmdict-2839962'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('3月');
  ok('3月 → ３月', !!findHit(r, (e) => e.entryId === 'ja-jmdict-1300250'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('100');
  ok('纯数字 100 → 百（别名）', !!findHit(r, (e) => e.entryId === 'ja-jmdict-1488000'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('1', { lang: 'en' });
  const hitEnOne = findHit(r, (e) => e.entryId === 'en-one');
  ok('英语 1 → one（别名）', !!hitEnOne && hasReason(hitEnOne, 'alias'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  r = Dict.search('zzzzzzzzzzzz');
  ok('无结果带提示', r.success === true && r.data.total === 0 && !!r.data.notice, r.data && r.data.notice);

  r = Dict.search('吃');
  ok('释义召回 食べる', r.data.results.some((x) => x.entry.entryId === 'ja-taberu'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));

  r = Dict.search('我今天吃了苹果然后去学校学习日语并且和朋友一起看电影');
  ok('长句有降级标记', r.success === true && r.data.degraded === true && !!r.data.notice, r.data && r.data.notice);

  /* ------------------------------ T4 多语言容错 / 反向找词 ------------------------------ */
  function findHit(res, predicate) {
    return res.data.results.find((x) => predicate(x.entry));
  }
  function hasReason(hit, channel) {
    return !!hit && hit.reasons.some((x) => x.channel === channel);
  }
  let hit;

  r = Dict.search('mf');
  hit = findHit(r, (e) => e.entryId === 'zh-mingrifangzhou');
  ok('拼音首字母 mf → 明日方舟（精确命中 ＭＦ 优先）', !!hit && hasReason(hit, 'pinyinInitial'),
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));

  r = Dict.search('mrfz');
  ok('紧凑首字母 mrfz → 明日方舟', r.data.results[0] && r.data.results[0].entry.entryId === 'zh-mingrifangzhou',
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));

  r = Dict.search('mingrifangzhou');
  ok('全拼 → 明日方舟', r.data.results[0] && r.data.results[0].entry.entryId === 'zh-mingrifangzhou',
    r.data.results.slice(0, 5).map((x) => x.entry.entryId));
  ok('全拼带 pinyin 原因', hasReason(findHit(r, (e) => e.entryId === 'zh-mingrifangzhou'), 'pinyin'));

  r = Dict.search('日木');
  hit = findHit(r, (e) => e.headword === '日本');
  ok('形近字 日木 → 日本', !!hit, r.data.results.slice(0, 5).map((x) => x.entry.headword));
  ok('形近字带替换原因', hasReason(hit, 'shape') &&
    hit.reasons.some((x) => x.channel === 'shape' && x.detail.indexOf('→') > 0),
    hit && hit.reasons);

  r = Dict.search('がこう');
  hit = findHit(r, (e) => e.headword === '学校');
  ok('假名谐音 がこう → 学校', !!hit, r.data.results.slice(0, 8).map((x) => x.entry.headword));
  ok('假名谐音带原因', hasReason(hit, 'kanaSound'));

  r = Dict.search('fone');
  hit = findHit(r, (e) => e.headword === 'phone');
  ok('音近拼写 fone → phone', !!hit, r.data.results.slice(0, 5).map((x) => x.entry.headword));
  ok('音近拼写带原因', hasReason(hit, 'phonetic'));

  r = Dict.search('苹果');
  hit = findHit(r, (e) => e.headword === 'apple');
  ok('释义反查 苹果 → apple', !!hit, r.data.results.slice(0, 8).map((x) => x.entry.headword));
  ok('释义反查带原因', hasReason(hit, 'reverse'));
  ok('释义反查 林檎', !!findHit(r, (e) => e.headword === '林檎'),
    r.data.results.slice(0, 8).map((x) => x.entry.headword));

  r = Dict.search('水果');
  hit = findHit(r, (e) => e.headword === 'fruit');
  ok('释义反查 水果 → fruit', !!hit, r.data.results.slice(0, 8).map((x) => x.entry.headword));
  ok('释义反查原因含释义片段', hasReason(hit, 'reverse') &&
    hit.reasons.some((x) => x.channel === 'reverse' && x.detail.length > 0), hit && hit.reasons);

  r = Dict.search('学习');
  ok('学习 首位仍为 学習', r.data.results[0] && r.data.results[0].entry.headword === '学習',
    r.data.results.slice(0, 5).map((x) => x.entry.headword));
  ok('学习 辅以释义反查结果',
    r.data.results.some((x) => x.reasons.some((y) => y.channel === 'reverse')),
    r.data.results.slice(0, 10).map((x) => x.entry.headword));

  /* ------------------------------ 建议 ------------------------------ */
  r = Dict.suggest('たべ');
  ok('suggest 统一结构', shape(r) && metaOk(r, 'suggest'));
  ok('suggest 含 食べる', r.success === true && r.data.items.some((x) => x.entry.entryId === 'ja-taberu'),
    r.data.items.map((x) => x.entry.headword));

  /* ------------------------------ 词条 / 关系 ------------------------------ */
  r = Dict.entry('ja-taberu');
  ok('entry 统一结构', shape(r));
  ok('entry 成功', r.success === true && r.data.entry.headword === '食べる', r.error);
  ok('entry 带首义', !!r.data.primary && r.data.primary.text.indexOf('吃') >= 0, r.data.primary);
  ok('entry 带关系分组', !!r.data.relations && !!r.data.relations.groups &&
    Array.isArray(r.data.relations.groups.translation), r.data.relations && r.data.relations.counts);
  ok('entry 关系含同义/词形键', ['synonym', 'antonym', 'related', 'form', 'translation']
    .every((k) => Array.isArray(r.data.relations.groups[k])), Object.keys(r.data.relations.groups));

  r = Dict.entry('ja-taberu', { relations: false });
  ok('entry 可跳过关系构建', r.success === true && r.data.relations === undefined);

  r = Dict.entry('not-a-real-id');
  ok('entry 不存在 ENTRY_NOT_FOUND', r.success === false && r.error.code === 'ENTRY_NOT_FOUND', r.error);

  r = Dict.primaryDefinition('ja-taberu');
  ok('primaryDefinition 返回中文首义', r.success === true && r.data.text.indexOf('吃') >= 0 &&
    r.data.headword === '食べる', r.data);
  r = Dict.primaryDefinition({ entryId: 'ja-taberu' });
  ok('primaryDefinition 接受词条对象', r.success === true && r.data.entryId === 'ja-taberu');
  r = Dict.primaryDefinition('nope');
  ok('primaryDefinition 不存在报错', r.success === false && r.error.code === 'ENTRY_NOT_FOUND');

  r = Dict.relations('ja-taberu');
  ok('relations 成功', r.success === true && r.data.entryId === 'ja-taberu', r.error);
  ok('relations 翻译为候选', Array.isArray(r.data.groups.translation) && r.data.groups.translation.length > 0,
    r.data.counts);
  r = Dict.relations('nope');
  ok('relations 不存在报错', r.success === false && r.error.code === 'ENTRY_NOT_FOUND');

  /* ------------------------------ 统计 / 健康 ------------------------------ */
  r = Dict.stats();
  ok('stats 统一结构', shape(r) && metaOk(r, 'stats'));
  ok('stats 词条数一致', r.success === true && r.data.entries === D.model.size(), r.data && r.data.entries);
  ok('stats 含索引与导入统计', r.data.indexes && typeof r.data.indexes.maps.head === 'number' &&
    r.data.imported.batches === 0, r.data && r.data.indexes);
  ok('stats 关系未构建时不强建', r.data.relations.built === true, r.data.relations);

  r = Dict.health();
  ok('health 成功', r.success === true && r.data.ready === true && r.data.status === 'ready', r.data);
  ok('health 存储可用', r.data.storage.available === true, r.data.storage);
  ok('health 延迟统计', r.data.latency.count > 0 && r.data.latency.max >= 0, r.data.latency);

  r = Dict.versions();
  ok('versions 空批次', r.success === true && r.data.total === 0 && r.data.items.length === 0);

  /* ------------------------------ 导入 ------------------------------ */
  const jsonl = [
    '{"headword":"辞書工学","reading":"じしょこうがく","lang":"ja","senses":[{"pos":"名詞","def":"dictionary engineering","defZh":"辞书工程学"}]}',
    '{"headword":"語彙工学","reading":"ごいこうがく","lang":"ja","senses":[{"pos":"名詞","def":"lexical engineering","defZh":"词汇工程学"}]}'
  ].join('\n');
  r = Dict.importText(jsonl, { format: 'jsonl', fileName: 'api-test.jsonl', source: 'api-test' });
  ok('import 成功', r.success === true && r.data.accepted === 2, r.error || (r.data && r.data.accepted));
  ok('import 返回批次', !!r.data.batchId && r.data.entries === entries0 + 2, r.data && r.data.entries);
  const batchId = r.data && r.data.batchId;

  r = Dict.search('辞書工学');
  ok('导入后可检索', r.success === true && r.data.results[0] &&
    r.data.results[0].entry.headword === '辞書工学', r.data.results.slice(0, 2).map((x) => x.entry.headword));

  r = Dict.versions();
  ok('versions 记录批次', r.data.total === 1 && r.data.items[0].batchId === batchId &&
    r.data.items[0].status === 'active', r.data.items);

  r = Dict.stats();
  ok('stats 反映导入', r.data.imported.activeBatches === 1 && r.data.imported.importedEntries === 2,
    r.data.imported);

  r = Dict.importText('这不是任何支持的结构', { fileName: 'bad.txt' });
  ok('非法导入返回错误', r.success === false &&
    ['INVALID_FORMAT', 'PARSE_FAILED', 'IMPORT_EMPTY'].indexOf(r.error.code) >= 0, r.error);

  r = Dict.importText('   ');
  ok('空导入 INVALID_FORMAT', r.success === false && r.error.code === 'INVALID_FORMAT', r.error);

  /* ------------------------------ 回滚 / 重建 ------------------------------ */
  r = Dict.rollback(batchId);
  ok('rollback 成功', r.success === true && r.data.status === 'rolled-back', r.error);
  ok('回滚后词条数恢复', D.model.size() === entries0, [D.model.size(), entries0]);
  r = Dict.search('辞書工学');
  ok('回滚后不可检索', r.success === true &&
    !r.data.results.some((x) => x.entry.headword === '辞書工学'), r.data && r.data.results.slice(0, 3).map((x) => x.entry.headword));

  r = Dict.rollback(batchId);
  ok('重复回滚 BATCH_NOT_ACTIVE', r.success === false && r.error.code === 'BATCH_NOT_ACTIVE', r.error);
  r = Dict.rollback('batch-nope');
  ok('不存在批次 BATCH_NOT_FOUND', r.success === false && r.error.code === 'BATCH_NOT_FOUND', r.error);

  r = Dict.reindex();
  ok('reindex 成功', r.success === true && r.data.entries === entries0, r.error || (r.data && r.data.entries));

  /* ------------------------------ 异步 / 取消 / 超时 ------------------------------ */
  r = await Dict.searchAsync('食べる');
  ok('searchAsync 成功', r.success === true && r.data.results[0].entry.entryId === 'ja-taberu', r.error);
  ok('searchAsync 保留 requestId', metaOk(r, 'search'), r.meta);

  r = await Dict.suggestAsync('app');
  ok('suggestAsync 成功', r.success === true && r.data.items.length > 0, r.error);

  const ac = new AbortController();
  ac.abort();
  r = await Dict.searchAsync('食べる', { signal: ac.signal });
  ok('已取消信号返回 CANCELLED', r.success === false && r.error.code === 'CANCELLED', r.error);

  r = await Dict.searchAsync(SENTENCE, { timeout: 1 });
  ok('超时返回 TIMEOUT', r.success === false && r.error.code === 'TIMEOUT', r.error || r.meta);

  /* ------------------------------ 历史 / 日志 / 重置 ------------------------------ */
  const hist = Dict.history(10);
  ok('history 返回最近请求', Array.isArray(hist) && hist.length > 0 &&
    hist[hist.length - 1].kind, hist.map((h) => h.kind));
  ok('history 记录状态', hist.every((h) => typeof h.status === 'string' && typeof h.elapsed === 'number'));
  ok('logs 可查询', Array.isArray(Dict.logs()) && Dict.logs().length > 0);

  const before = D.model.size();
  Dict.reset();
  ok('reset 后 ready=false', Dict.ready() === false && Dict.search('x').error.code === 'ENGINE_NOT_READY');
  r = Dict.init();
  ok('reset 后可重新初始化', r.success === true && r.data.entries === before, r.error);
  r = Dict.search('食べる');
  ok('重新初始化后检索正常', r.success === true && r.data.results[0].entry.entryId === 'ja-taberu');

  console.log(JSON.stringify({ pass, fail, entries: D.model.size() }, null, 1));
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('API 测试异常', err);
  process.exit(1);
});
