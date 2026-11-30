/* 召回与排序层测试：真实 47k 词条下的多路召回、词形还原、简繁、长句、纠错与性能。 */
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
function ids(res) { return res.results.map((r) => r.entry.entryId); }
function hit(res, id) { return ids(res).indexOf(id) >= 0; }
function reason(res, id, channel) {
  const r = res.results.find((x) => x.entry.entryId === id);
  return !!r && r.reasons.some((x) => x.channel === channel);
}

D.model.build(WF.Store.allWords(), { source: 'tapin-store' });
D.index.build(D.model.all());
ok('engine ready', D.index.ready() === true);

/* ------------------------------ 精确 / 读音 / 罗马音 ------------------------------ */
let r = D.match.search('食べる');
ok('食べる top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));
ok('食べる high confidence', r.results[0] && r.results[0].confidence === 'high', r.results[0]);
ok('食べる exact reason', reason(r, 'ja-taberu', 'exact'));

r = D.match.search('たべる');
ok('たべる top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));
ok('たべる kana reason', reason(r, 'ja-taberu', 'kana'));

r = D.match.search('taberu');
ok('taberu top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));
ok('taberu romaji/kana reason', reason(r, 'ja-taberu', 'romaji') || reason(r, 'ja-taberu', 'kana'));

r = D.match.search('tabe ru');
ok('tabe ru top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));

r = D.match.search('TABERU');
ok('TABERU 不区分大小写', top(r) === 'ja-taberu', ids(r).slice(0, 5));

/* ------------------------------ 词形还原 ------------------------------ */
r = D.match.search('食べました');
ok('食べました top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));
ok('食べました morph reason', reason(r, 'ja-taberu', 'morph'));

r = D.match.search('食べています');
ok('食べています top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));

r = D.match.search('食べなかった');
ok('食べなかった top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));

r = D.match.search('食べれば');
ok('食べれば top1 ja-taberu', top(r) === 'ja-taberu', ids(r).slice(0, 5));

r = D.match.search('apples');
ok('apples top1 en-apple', top(r) === 'en-apple', ids(r).slice(0, 5));
ok('apples morph reason', reason(r, 'en-apple', 'morph'));

r = D.match.search('running');
ok('running hits en-run', hit(r, 'en-run') || r.results.some((x) => x.entry.headword === 'run'), ids(r).slice(0, 6));

/* ------------------------------ 简繁 / 中日汉字 ------------------------------ */
const rSimp = D.match.search('学习');
const rTrad = D.match.search('學習');
ok('学习 非空', rSimp.results.length > 0, rSimp.total);
ok('學習 非空', rTrad.results.length > 0, rTrad.total);
ok('学习/學習 同一 Top1', top(rSimp) === top(rTrad), [top(rSimp), top(rTrad)]);
ok('學習 命中日语 学習', rTrad.results.some((x) => x.entry.headword === '学習'), ids(rTrad).slice(0, 6));

/* ------------------------------ 释义 / 汉字 / 关联 ------------------------------ */
r = D.match.search('吃');
ok('吃 命中 食べる', hit(r, 'ja-taberu'), ids(r).slice(0, 8));
ok('吃 走释义通道', reason(r, 'ja-taberu', 'def') || reason(r, 'ja-taberu', 'sense'), r.results[0] && r.results[0].reasons);

r = D.match.search('食');
ok('食 非空', r.results.length > 0, r.total);
ok('食 命中含食汉字词条', r.results.some((x) => x.entry.headword.indexOf('食') >= 0), ids(r).slice(0, 6));

/* ------------------------------ 英语查询与语言过滤 ------------------------------ */
r = D.match.search('apple');
ok('apple top1 en-apple', top(r) === 'en-apple', ids(r).slice(0, 5));
ok('apple 高置信度', r.results[0] && r.results[0].confidence === 'high');

/* 语言是排序偏好而非硬过滤；显式 langStrict 才限定单一语言。 */
r = D.match.search('apple', { lang: 'ja' });
ok('apple lang=ja 语言仅偏好不硬过滤', r.results.length > 0 && r.results.some((x) => x.entry.lang === 'en'), ids(r).slice(0, 5));

r = D.match.search('apple', { lang: 'ja', langStrict: true });
ok('apple langStrict=ja 仅日语条目', r.results.every((x) => x.entry.lang === 'ja'), ids(r).slice(0, 5));

/* ------------------------------ 建议 / 前缀 ------------------------------ */
const sug = D.match.suggest('たべ');
ok('suggest たべ 非空', sug.length > 0, sug.length);
ok('suggest たべ 含 食べる', sug.some((x) => x.entry.entryId === 'ja-taberu'), sug.slice(0, 5).map((x) => x.entry.headword));

const sug2 = D.match.suggest('app');
ok('suggest app 非空', sug2.length > 0, sug2.length);
ok('suggest app 均为 app 前缀', sug2.every((x) => x.entry.headword.toLowerCase().indexOf('app') === 0),
  sug2.map((x) => x.entry.headword));

const sug3 = D.match.suggest('appl');
ok('suggest appl 含 apple', sug3.some((x) => x.entry.entryId === 'en-apple'), sug3.map((x) => x.entry.headword));

/* ------------------------------ 长句切分 ------------------------------ */
const sentence = '我今天吃了苹果然后去学校学习日语并且和朋友一起看电影非常开心';
const rs = D.match.search(sentence);
ok('长句 detected.type=sentence', rs.detected.type === 'sentence', rs.detected);
ok('长句 degraded=true', rs.degraded === true);
ok('长句 有 notes', rs.notes.length > 0, rs.notes);
ok('长句 有召回', rs.results.length > 0, rs.total);
ok('长句 走 segment 通道', rs.results.some((x) => x.reasons.some((y) => y.channel === 'segment')), ids(rs).slice(0, 6));

/* 混合拉丁与汉字的长句不得把拉丁片段归一成罗马音后当作完整命中（曾误命中「ええ」）。 */
const mixedSentence = D.match.search('E2E検証語055021');
ok('混合长句 hasFullMatch=false', mixedSentence.hasFullMatch === false && mixedSentence.fullTotal === 0,
  { hasFullMatch: mixedSentence.hasFullMatch, fullTotal: mixedSentence.fullTotal });
ok('混合长句 无 full 层级命中', mixedSentence.results.every((x) => x.tier !== 'full'),
  mixedSentence.results.slice(0, 5).map((x) => [x.entry.headword, x.tier]));

/* 纯罗马音查询仍按完整命中处理，不受上述限制影响。 */
const romajiFull = D.match.search('ee');
ok('罗马音 ee 命中 ええ 且为 full', romajiFull.results.some((x) => x.entry.headword === 'ええ' && x.tier === 'full'),
  romajiFull.results.slice(0, 5).map((x) => [x.entry.headword, x.tier]));

/* ------------------------------ 特殊输入 ------------------------------ */
let re = D.match.search('https://example.com/x');
ok('URL 拒绝', re.codes.indexOf('UNSUPPORTED_URL') >= 0 && re.results.length === 0, re.codes);

re = D.match.search('123456');
ok('纯数字无命中时拒绝', re.codes.indexOf('UNSUPPORTED_NUMBER') >= 0 && re.results.length === 0, re.codes);

/* 纯数字先走常规召回：表記 / 别名 / 前缀，确有命中时正常返回。 */
r = D.match.search('1');
ok('1 命中 １（exact）', hit(r, 'ja-jmdict-1149130') && reason(r, 'ja-jmdict-1149130', 'exact'), ids(r).slice(0, 6));
ok('1 别名命中 一（alias）', hit(r, 'ja-jmdict-1160790') && reason(r, 'ja-jmdict-1160790', 'alias'), ids(r).slice(0, 6));
ok('1 不混入关系扩展噪声', !hit(r, 'ja-jmdict-1185200'), ids(r).slice(0, 8));

r = D.match.search('12');
ok('12 别名命中 十二', hit(r, 'ja-jmdict-1334890') && reason(r, 'ja-jmdict-1334890', 'alias'), ids(r).slice(0, 6));

r = D.match.search('3月');
ok('3月 命中 ３月（exact）', hit(r, 'ja-jmdict-1300250') && reason(r, 'ja-jmdict-1300250', 'exact'), ids(r).slice(0, 6));

r = D.match.search('1', { lang: 'en' });
ok('英语 1 命中 one（alias）', hit(r, 'en-one') && reason(r, 'en-one', 'alias'), ids(r).slice(0, 6));

re = D.match.search('   ');
ok('空查询拒绝', re.codes.indexOf('EMPTY_QUERY') >= 0, re.codes);

re = D.match.search('a'.repeat(200));
ok('超长查询拒绝', re.codes.indexOf('QUERY_TOO_LONG') >= 0, re.codes);

/* ------------------------------ 纠错 ------------------------------ */
r = D.match.search('appple');
ok('appple 纠错命中 en-apple', hit(r, 'en-apple'), ids(r).slice(0, 6));
ok('appple 走 fuzzy 通道', reason(r, 'en-apple', 'fuzzy1') || reason(r, 'en-apple', 'fuzzy2'), r.results[0] && r.results[0].reasons);

/* ------------------------------ 分页 / 过滤 / 限制 ------------------------------ */
const p1 = D.match.search('食', { limit: 5 });
ok('limit=5 生效', p1.results.length <= 5, p1.results.length);
ok('limit=5 total>5', p1.total > 5, p1.total);

const p2 = D.match.search('食', { limit: 5, offset: 5 });
ok('offset 分页不重复', p2.results.every((x) => p1.results.every((y) => y.entry.entryId !== x.entry.entryId)),
  [ids(p1), ids(p2)]);

const first = D.match.search('食べる').results[0];
const byDict = D.match.search('食べる', { dictId: first.entry.dictIds[0] });
ok('dictId 过滤生效', byDict.results.length > 0 && byDict.results.every((x) => x.entry.dictIds.indexOf(first.entry.dictIds[0]) >= 0),
  first.entry.dictIds[0]);

const minScore = D.match.search('食べる', { minScore: 0.9 });
ok('minScore 过滤生效', minScore.results.every((x) => x.score >= 0.9), minScore.results.map((x) => x.score));

/* ------------------------------ 一致性 / 稳定性 ------------------------------ */
const a1 = D.match.search('食べる');
const a2 = D.match.search('食べる');
ok('重复查询结果一致', JSON.stringify(ids(a1)) === JSON.stringify(ids(a2)));
ok('结果带匹配解释', a1.results.every((x) => Array.isArray(x.reasons) && x.reasons.length > 0));
ok('结果带置信度', a1.results.every((x) => ['high', 'medium', 'low'].indexOf(x.confidence) >= 0));
ok('结果分数降序', a1.results.every((x, i) => i === 0 || a1.results[i - 1].score >= x.score),
  a1.results.slice(0, 6).map((x) => x.score));

/* ------------------------------ 性能 ------------------------------ */
const queries = ['食べる', 'たべる', 'taberu', 'apple', '学习', '吃', '食', '食べました', 'apples', '学校', '行く', 'ゆく', 'taberu', 'apple'];
for (let i = 0; i < 20; i++) D.match.search(queries[i % queries.length]);
const times = [];
for (let i = 0; i < 200; i++) {
  const t = Date.now();
  D.match.search(queries[i % queries.length]);
  times.push(Date.now() - t);
}
times.sort((a, b) => a - b);
const p50 = times[Math.floor(times.length * 0.5)];
const p95 = times[Math.floor(times.length * 0.95)];
ok('P95 < 250ms', p95 < 250, { p50, p95, max: times[times.length - 1] });

console.log(JSON.stringify({ pass, fail, p50, p95, max: times[times.length - 1], indexStats: D.index.stats().maps }, null, 1));
process.exit(fail ? 1 : 0);
