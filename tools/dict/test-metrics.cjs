/* 辞书引擎检索质量指标：Top-1 / Recall@5 / MRR / 纠错 / 误召回 / 延迟分位。
 * 查询样本由真实词库按固定步长抽取，使用可复现的种子随机，不手工挑选。
 * 运行：node tools/dict/test-metrics.cjs
 */
'use strict';
const { loadApp } = require('./load-app.cjs');

const ROOT = require('path').resolve(__dirname, '..', '..');
const WF = loadApp(ROOT, { engine: true });
const D = WF.DictEngine;

const init = WF.Dict.init();
if (!init.success) {
  console.error('初始化失败', init.error);
  process.exit(1);
}
/* 模拟应用首帧后的空闲预热：惰性索引不属于检索耗时，预热后再测稳态延迟。 */
const warm = WF.Dict.warmup();
console.log('[预热] 惰性索引 ' + warm.meta.elapsed.toFixed(1) + 'ms ' + JSON.stringify(warm.data.lazy));

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' -> ' + JSON.stringify(detail) : '')); }
}

/* 可复现随机源 */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261121);

function sample(list, n) {
  if (list.length <= n) return list.slice();
  const step = Math.floor(list.length / n);
  const out = [];
  for (let i = 0; i < list.length && out.length < n; i += step) out.push(list[i]);
  return out;
}

function timing(fn) {
  const t0 = process.hrtime.bigint();
  const r = fn();
  const t1 = process.hrtime.bigint();
  return { r, ms: Number(t1 - t0) / 1e6 };
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))];
}

function search(q, opts) {
  return D.match.search(q, opts || { limit: 10 });
}

function mrr(results, isHit) {
  for (let i = 0; i < results.length; i++) if (isHit(results[i], i)) return 1 / (i + 1);
  return 0;
}

function summarize(name, m) {
  console.log('\n[' + name + '] n=' + m.n +
    ' Top1=' + (m.top1 / m.n * 100).toFixed(1) + '%' +
    ' Recall@5=' + (m.recall5 / m.n * 100).toFixed(1) + '%' +
    ' MRR=' + (m.mrr / m.n).toFixed(3));
}

const all = D.model.all();
const ja = all.filter((e) => e.lang === 'ja');
const en = all.filter((e) => e.lang === 'en');

/* ------------------------------ 1. 日语表記精确检索 ------------------------------ */
const jaHead = sample(ja.filter((e) => e.headword && e.headword.length >= 2 && e.headword.length <= 8 && e.primaryZh), 300);
const headMetric = { n: 0, top1: 0, recall5: 0, mrr: 0, lat: [] };
jaHead.forEach((e) => {
  const t = timing(() => search(e.headword, { lang: 'ja', limit: 10 }));
  const res = t.r.results;
  headMetric.lat.push(t.ms);
  headMetric.n++;
  if (res[0] && res[0].entry.headword === e.headword) headMetric.top1++;
  const hitAt = res.slice(0, 5).findIndex((x) => x.entry.headword === e.headword);
  if (hitAt >= 0) headMetric.recall5++;
  headMetric.mrr += mrr(res, (x) => x.entry.headword === e.headword);
});
summarize('日语表記', headMetric);
ok('日语表記 Top-1 ≥ 97%', headMetric.top1 / headMetric.n >= 0.97, (headMetric.top1 / headMetric.n).toFixed(3));
ok('日语表記 Recall@5 ≥ 99%', headMetric.recall5 / headMetric.n >= 0.99, (headMetric.recall5 / headMetric.n).toFixed(3));
ok('日语表記 MRR ≥ 0.98', headMetric.mrr / headMetric.n >= 0.98, (headMetric.mrr / headMetric.n).toFixed(3));

/* ------------------------------ 2. 假名读音检索 ------------------------------ */
const kanaList = sample(ja.filter((e) => e.reading && e.primaryZh), 300);
const kanaMetric = { n: 0, top1: 0, recall5: 0, mrr: 0, lat: [] };
kanaList.forEach((e) => {
  const t = timing(() => search(e.reading, { lang: 'ja', limit: 10 }));
  const res = t.r.results;
  kanaMetric.lat.push(t.ms);
  kanaMetric.n++;
  const isHit = (x) => x.entry.reading === e.reading || x.entry.headword === e.headword;
  if (res[0] && isHit(res[0])) kanaMetric.top1++;
  if (res.slice(0, 5).some(isHit)) kanaMetric.recall5++;
  kanaMetric.mrr += mrr(res, isHit);
});
summarize('假名读音', kanaMetric);
ok('假名 Top-1 ≥ 85%', kanaMetric.top1 / kanaMetric.n >= 0.85, (kanaMetric.top1 / kanaMetric.n).toFixed(3));
ok('假名 Recall@5 ≥ 95%', kanaMetric.recall5 / kanaMetric.n >= 0.95, (kanaMetric.recall5 / kanaMetric.n).toFixed(3));

/* ------------------------------ 3. 罗马音检索 ------------------------------ */
const romajiList = sample(ja.filter((e) => e.romaji && e.primaryZh && /^[a-z]{3,}$/i.test(e.romaji)), 300);
const romajiMetric = { n: 0, top1: 0, recall5: 0, mrr: 0, lat: [] };
romajiList.forEach((e) => {
  const t = timing(() => search(e.romaji, { lang: 'ja', limit: 10 }));
  const res = t.r.results;
  romajiMetric.lat.push(t.ms);
  romajiMetric.n++;
  const isHit = (x) => x.entry.entryId === e.entryId || x.entry.romaji === e.romaji;
  if (res[0] && isHit(res[0])) romajiMetric.top1++;
  if (res.slice(0, 5).some(isHit)) romajiMetric.recall5++;
  romajiMetric.mrr += mrr(res, isHit);
});
summarize('罗马音', romajiMetric);
ok('罗马音 Recall@5 ≥ 90%', romajiMetric.recall5 / romajiMetric.n >= 0.90, (romajiMetric.recall5 / romajiMetric.n).toFixed(3));

/* ------------------------------ 4. 日语词形还原 ------------------------------ */
const formList = sample(ja.filter((e) => e.forms.length && e.primaryZh), 250);
const formMetric = { n: 0, top1: 0, recall5: 0, mrr: 0 };
formList.forEach((e) => {
  const form = e.forms.find((f) => f.length >= 3) || e.forms[0];
  const res = search(form, { lang: 'ja', limit: 10 }).results;
  formMetric.n++;
  const isHit = (x) => x.entry.entryId === e.entryId || x.entry.headword === e.headword;
  if (res[0] && isHit(res[0])) formMetric.top1++;
  if (res.slice(0, 5).some(isHit)) formMetric.recall5++;
  formMetric.mrr += mrr(res, isHit);
});
summarize('日语词形', formMetric);
ok('词形还原 Recall@5 ≥ 90%', formMetric.recall5 / formMetric.n >= 0.90, (formMetric.recall5 / formMetric.n).toFixed(3));

/* ------------------------------ 5. 英语表記与词形 ------------------------------ */
const enHead = sample(en.filter((e) => /^[a-z][a-z-]{2,}$/i.test(e.headword) && e.primaryZh), 250);
const enMetric = { n: 0, top1: 0, recall5: 0, mrr: 0, lat: [] };
enHead.forEach((e) => {
  const t = timing(() => search(e.headword.toUpperCase(), { lang: 'en', limit: 10 }));
  const res = t.r.results;
  enMetric.lat.push(t.ms);
  enMetric.n++;
  const isHit = (x) => x.entry.headword.toLowerCase() === e.headword.toLowerCase();
  if (res[0] && isHit(res[0])) enMetric.top1++;
  if (res.slice(0, 5).some(isHit)) enMetric.recall5++;
  enMetric.mrr += mrr(res, isHit);
});
summarize('英语大写表記', enMetric);
ok('英语表記 Top-1 ≥ 95%', enMetric.top1 / enMetric.n >= 0.95, (enMetric.top1 / enMetric.n).toFixed(3));
ok('英语表記 Recall@5 ≥ 99%', enMetric.recall5 / enMetric.n >= 0.99, (enMetric.recall5 / enMetric.n).toFixed(3));

const enForms = sample(en.filter((e) => e.forms.length && /^[a-z]{3,}$/i.test(e.headword)), 200);
const enFormMetric = { n: 0, top1: 0, recall5: 0, mrr: 0 };
enForms.forEach((e) => {
  const form = e.forms.find((f) => /^[a-z]{3,}$/i.test(f) && f.toLowerCase() !== e.headword.toLowerCase());
  if (!form) return;
  const res = search(form, { lang: 'en', limit: 10 }).results;
  enFormMetric.n++;
  const isHit = (x) => x.entry.entryId === e.entryId || x.entry.headword.toLowerCase() === e.headword.toLowerCase();
  if (res[0] && isHit(res[0])) enFormMetric.top1++;
  if (res.slice(0, 5).some(isHit)) enFormMetric.recall5++;
  enFormMetric.mrr += mrr(res, isHit);
});
summarize('英语词形', enFormMetric);
ok('英语词形 Recall@5 ≥ 85%', enFormMetric.recall5 / enFormMetric.n >= 0.85, (enFormMetric.recall5 / enFormMetric.n).toFixed(3));

/* ------------------------------ 6. 拼写错误容错 ------------------------------ */
const typoList = sample(jaHead.filter((e) => /^[\u3040-\u30ff\u4e00-\u9fff]{4,}$/.test(e.headword)), 200);
const typoMetric = { n: 0, top1: 0, recall5: 0, mrr: 0 };
typoList.forEach((e) => {
  const chars = Array.from(e.headword);
  const i = 1 + Math.floor(rand() * (chars.length - 2));
  chars.splice(i, 1);
  const typo = chars.join('');
  const res = search(typo, { lang: 'ja', limit: 10 }).results;
  typoMetric.n++;
  const isHit = (x) => x.entry.headword === e.headword;
  if (res[0] && isHit(res[0])) typoMetric.top1++;
  if (res.slice(0, 5).some(isHit)) typoMetric.recall5++;
  typoMetric.mrr += mrr(res, isHit);
});
summarize('单字缺失容错', typoMetric);
ok('缺字纠错 Recall@5 ≥ 80%', typoMetric.recall5 / typoMetric.n >= 0.80, (typoMetric.recall5 / typoMetric.n).toFixed(3));

/* ------------------------------ 7. 误召回与特殊输入 ------------------------------ */
const junk = ['qqzzxxvv', 'zzzzzzzz', 'asdfghjkl', 'qwertyuiop', 'ｑｗｅｒｔｙｕｉ', '!!!???', 'ーーーー', 'xxxxxxxxxxx'];
let junkHits = 0;
junk.forEach((q) => {
  const r = search(q, { limit: 10 });
  if (r.results.length) { junkHits++; console.log('  误召回', q, '->', r.results.slice(0, 3).map((x) => x.entry.headword)); }
});
ok('乱码查询零误召回', junkHits === 0, junkHits);

const special = [
  ['http://example.com/abc', 'UNSUPPORTED_URL'],
  ['https://ja.wikipedia.org/wiki/日本', 'UNSUPPORTED_URL'],
  ['1234567890', 'UNSUPPORTED_NUMBER'],
  ['3.1415926', 'UNSUPPORTED_NUMBER']
];
let specialOk = 0;
special.forEach(([q, code]) => {
  const r = search(q);
  if (r.results.length === 0 && r.codes.indexOf(code) >= 0) specialOk++;
  else console.log('  特殊输入未按预期', q, r.codes, r.results.length);
});
ok('URL / 数字不误召回', specialOk === special.length, specialOk + '/' + special.length);

/* ------------------------------ 8. 长句切分 ------------------------------ */
const sentences = [
  '私は毎日日本語を勉強しています',
  '昨日は友達と一緒に映画を見ました',
  'この辞書はとても使いやすいです',
  '彼女は東京で働いています'
];
let segHits = 0;
sentences.forEach((q) => {
  const r = search(q, { lang: 'ja', limit: 10 });
  if (r.results.length && r.degraded) segHits++;
});
ok('长句均走降级切分并召回', segHits === sentences.length, segHits + '/' + sentences.length);

/* ------------------------------ 9. 延迟 ------------------------------ */
const lat = headMetric.lat.concat(kanaMetric.lat, romajiMetric.lat, enMetric.lat);
console.log('\n[延迟] P50=' + percentile(lat, 0.5).toFixed(2) + 'ms P95=' + percentile(lat, 0.95).toFixed(2) + 'ms max=' + Math.max.apply(null, lat).toFixed(2) + 'ms');
ok('检索 P95 < 50ms', percentile(lat, 0.95) < 50, percentile(lat, 0.95));
ok('检索最大延迟 < 200ms', Math.max.apply(null, lat) < 200, Math.max.apply(null, lat));

console.log('\n' + JSON.stringify({
  pass,
  fail,
  entries: D.model.size(),
  metrics: {
    jaHead: { top1: +(headMetric.top1 / headMetric.n).toFixed(4), recall5: +(headMetric.recall5 / headMetric.n).toFixed(4), mrr: +(headMetric.mrr / headMetric.n).toFixed(4) },
    kana: { top1: +(kanaMetric.top1 / kanaMetric.n).toFixed(4), recall5: +(kanaMetric.recall5 / kanaMetric.n).toFixed(4), mrr: +(kanaMetric.mrr / kanaMetric.n).toFixed(4) },
    romaji: { top1: +(romajiMetric.top1 / romajiMetric.n).toFixed(4), recall5: +(romajiMetric.recall5 / romajiMetric.n).toFixed(4), mrr: +(romajiMetric.mrr / romajiMetric.n).toFixed(4) },
    jaForm: { top1: +(formMetric.top1 / formMetric.n).toFixed(4), recall5: +(formMetric.recall5 / formMetric.n).toFixed(4), mrr: +(formMetric.mrr / formMetric.n).toFixed(4) },
    enHead: { top1: +(enMetric.top1 / enMetric.n).toFixed(4), recall5: +(enMetric.recall5 / enMetric.n).toFixed(4), mrr: +(enMetric.mrr / enMetric.n).toFixed(4) },
    enForm: { top1: +(enFormMetric.top1 / enFormMetric.n).toFixed(4), recall5: +(enFormMetric.recall5 / enFormMetric.n).toFixed(4), mrr: +(enFormMetric.mrr / enFormMetric.n).toFixed(4) },
    typo: { top1: +(typoMetric.top1 / typoMetric.n).toFixed(4), recall5: +(typoMetric.recall5 / typoMetric.n).toFixed(4), mrr: +(typoMetric.mrr / typoMetric.n).toFixed(4) },
    latency: { p50: +percentile(lat, 0.5).toFixed(2), p95: +percentile(lat, 0.95).toFixed(2), max: +Math.max.apply(null, lat).toFixed(2) }
  }
}, null, 2));

process.exit(fail ? 1 : 0);
