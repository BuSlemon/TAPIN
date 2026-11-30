/* 现代词条扩展包测试：完整专名优先、别名/简体/拼音召回、热梗类型与语言偏好。
 * 使用真实 data/*.js 与 data/dict-modern.js，不构造假数据。
 */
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
function ids(res) { return res.results.map((r) => r.entry.entryId); }
function top(res) { return res.results[0] ? res.results[0].entry.entryId : ''; }
function hit(res, id) { return ids(res).indexOf(id) >= 0; }

const extras = WF.DICT_EXTRA_WORDS || global.DICT_EXTRA_WORDS || [];
ok('扩展包存在', extras.length > 0, extras.length);

D.model.build(WF.Store.allWords().concat(extras), { source: 'tapin-store+modern' });
D.index.build(D.model.all());
ok('engine ready', D.index.ready() === true);

/* ------------------------------ 完整专名 ------------------------------ */
const cases = [
  ['明日方舟', 'zh-mingrifangzhou'],
  ['原神', 'zh-yuanshen'],
  ['崩坏：星穹铁道', 'zh-benguaixingqiong'],
  ['Minecraft', 'en-minecraft'],
  ['ChatGPT', 'en-chatgpt'],
  ['OpenAI', 'en-openai'],
  ['人工智能', 'zh-rengongzhineng'],
  ['大语言模型', 'zh-dayuyanmoxing']
];
cases.forEach(function (c) {
  const r = D.match.search(c[0]);
  ok('完整命中 ' + c[0], top(r) === c[1], ids(r).slice(0, 5));
  ok('完整命中标记 ' + c[0], r.hasFullMatch === true && r.bestTier === 'full', {
    fullTotal: r.fullTotal, bestTier: r.bestTier, codes: r.codes
  });
  /* 完整专名必须压过同类碎片（例如「明日」「方舟」）。 */
  ok('无碎片淹没 ' + c[0], hit(r, c[1]) && r.results[0].tier === 'full', ids(r).slice(0, 5));
});

/* ------------------------------ 别名 / 简称 / 跨语言名 ------------------------------ */
let r = D.match.search('Arknights');
ok('英文官方名命中明日方舟', hit(r, 'zh-mingrifangzhou'), ids(r).slice(0, 5));

r = D.match.search('崩铁');
ok('简称命中星穹铁道', hit(r, 'zh-benguaixingqiong'), ids(r).slice(0, 5));

r = D.match.search('黑神话悟空');
ok('无标点写法命中', hit(r, 'zh-heishenhua'), ids(r).slice(0, 5));

r = D.match.search('我的世界');
ok('中文名命中 Minecraft', hit(r, 'en-minecraft'), ids(r).slice(0, 5));

/* ------------------------------ 拼音 ------------------------------ */
r = D.match.search('mingrifangzhou');
ok('连写拼音命中明日方舟', hit(r, 'zh-mingrifangzhou'), ids(r).slice(0, 5));

r = D.match.search('mingri fangzhou');
ok('分词拼音命中明日方舟', hit(r, 'zh-mingrifangzhou'), ids(r).slice(0, 5));

/* ------------------------------ 热梗 / 俚语 ------------------------------ */
r = D.match.search('破防');
ok('热梗命中', hit(r, 'zh-pofang'), ids(r).slice(0, 5));
const pofang = r.results.find(function (x) { return x.entry.entryId === 'zh-pofang'; });
ok('热梗带类型', pofang && pofang.entry.entryType === 'meme', pofang && pofang.entry.entryType);
ok('热梗不可进学习池', pofang && pofang.entry.dictionaryOnly === true, pofang && pofang.entry.dictionaryOnly);
ok('未核验标记', pofang && pofang.entry.unverified === true, pofang && pofang.entry.unverified);

r = D.match.search('绝绝子');
ok('过时热梗仍可查', hit(r, 'zh-juejuezi'), ids(r).slice(0, 5));
const jue = r.results.find(function (x) { return x.entry.entryId === 'zh-juejuezi'; });
ok('过时热梗标 historical', jue && jue.entry.memeStatus === 'historical', jue && jue.entry.memeStatus);

/* ------------------------------ 语言偏好 ------------------------------ */
r = D.match.search('Minecraft', { lang: 'zh' });
ok('lang=zh 仅偏好不丢英文专名', hit(r, 'en-minecraft'), ids(r).slice(0, 5));

r = D.match.search('Minecraft', { lang: 'zh', langStrict: true });
ok('langStrict=zh 过滤英文专名', !hit(r, 'en-minecraft'), ids(r).slice(0, 5));

/* ------------------------------ 未知专名 ------------------------------ */
r = D.match.search('塞尔达传说：王国之泪');
ok('未知专名不报错', r && Array.isArray(r.results), r && r.codes);
ok('未知专名可提示无完整匹配', r.hasFullMatch === false, { bestTier: r.bestTier, codes: r.codes });

/* ------------------------------ 方言 ------------------------------ */
const dialectCases = [
  ['冇', 'zh-yue-mou'],
  ['睇', 'zh-yue-tai'],
  ['点解', 'zh-yue-dimgaai'],
  ['巴适', 'zh-sichuan-bashi'],
  ['晓得', 'zh-sichuan-xiaode'],
  ['嘎哈', 'zh-dongbei-gaha'],
  ['侬', 'zh-shanghai-nong'],
  ['阿拉', 'zh-shanghai-ala'],
  ['食饱未', 'zh-minnan-chiahpaboe']
];
dialectCases.forEach(function (c) {
  const res = D.match.search(c[0]);
  ok('方言命中 ' + c[0], hit(res, c[1]), ids(res).slice(0, 5));
  const item = res.results.find(function (x) { return x.entry.entryId === c[1]; });
  ok('方言带类型 ' + c[0], item && item.entry.entryType === 'dialect', item && item.entry.entryType);
  ok('方言带地区 ' + c[0], item && item.entry.regions.length > 0, item && item.entry.regions);
  ok('方言不可进学习池 ' + c[0], item && item.entry.dictionaryOnly === true, item && item.entry.dictionaryOnly);
});

/* ------------------------------ 日语俚语 / 外来语 ------------------------------ */
const jaCases = [
  ['やばい', 'ja-yabai'],
  ['エモい', 'ja-emoi'],
  ['推し', 'ja-oshi'],
  ['リア充', 'ja-riajuu'],
  ['ぴえん', 'ja-pien'],
  ['それな', 'ja-sorena'],
  ['ワンチャン', 'ja-wanchan'],
  ['ガチ', 'ja-gachi'],
  ['サブスク', 'ja-sabusuku'],
  ['コスパ', 'ja-kosupa'],
  ['タイパ', 'ja-taipa'],
  ['スマホ', 'ja-sumaho'],
  ['ガチャ', 'ja-gacha'],
  ['推し活', 'ja-oshikatsu']
];
jaCases.forEach(function (c) {
  const res = D.match.search(c[0]);
  ok('日语命中 ' + c[0], hit(res, c[1]), ids(res).slice(0, 5));
});

r = D.match.search('yabai');
ok('罗马音命中 やばい', hit(r, 'ja-yabai'), ids(r).slice(0, 5));

r = D.match.search('草');
ok('日语「草」笑义可查', hit(r, 'ja-kusa'), ids(r).slice(0, 5));
const kusa = r.results.find(function (x) { return x.entry.entryId === 'ja-kusa'; });
ok('「草」标 meme', kusa && kusa.entry.entryType === 'meme', kusa && kusa.entry.entryType);

r = D.match.search('VTuber');
ok('VTuber 命中', hit(r, 'ja-vtuber'), ids(r).slice(0, 5));

/* ------------------------------ 英语俚语 / 习语 ------------------------------ */
const enCases = [
  ['no cap', 'en-no-cap'],
  ['salty', 'en-salty'],
  ['ghosting', 'en-ghost-verb'],
  ['vibe', 'en-vibe'],
  ['banger', 'en-banger'],
  ['sus', 'en-sus'],
  ['rizz', 'en-rizz'],
  ['piece of cake', 'en-idiom-piece-of-cake'],
  ['break a leg', 'en-idiom-break-a-leg'],
  ['spill the tea', 'en-idiom-spill-the-tea'],
  ['lowkey', 'en-lowkey'],
  ['flex', 'en-flex-verb']
];
enCases.forEach(function (c) {
  const res = D.match.search(c[0]);
  ok('英语俚语/习语命中 ' + c[0], hit(res, c[1]), ids(res).slice(0, 5));
});

/* ------------------------------ 英美变体互查 ------------------------------ */
const variantPairs = [
  ['lift', 'en-variant-elevator'],
  ['flat', 'en-variant-apartment'],
  ['petrol', 'en-variant-petrol'],
  ['biscuit', 'en-variant-cookie'],
  ['lorry', 'en-variant-lorry'],
  ['underground', 'en-variant-subway'],
  ['aluminum', 'en-variant-aluminium']
];
variantPairs.forEach(function (c) {
  const res = D.match.search(c[0]);
  ok('英美变体互查 ' + c[0], hit(res, c[1]), ids(res).slice(0, 5));
});

r = D.match.search('schedule');
const sched = r.results.find(function (x) { return x.entry.entryId === 'en-variant-schedule'; });
ok('schedule 带英美读音说明', sched && /ʃedjuːl/.test(sched.entry.primaryZh), sched && sched.entry.primaryZh);

/* ------------------------------ 扩展包完整性 ------------------------------ */
const idSet = Object.create(null);
let dupId = '';
let missingZh = '';
let missingSource = '';
extras.forEach(function (e) {
  if (idSet[e.id]) dupId = e.id;
  idSet[e.id] = true;
  if (!e.senses || !e.senses[0] || !e.senses[0].defZh) missingZh = e.id;
  if (!Array.isArray(e.sourceRefs) || !e.sourceRefs.length) missingSource = e.id;
});
ok('扩展包 id 唯一', dupId === '', dupId);
ok('扩展包全部有中文释义', missingZh === '', missingZh);
ok('扩展包全部有来源记录', missingSource === '', missingSource);
ok('扩展包条目类型可统计', Object.keys(D.model.stats().byType || {}).length >= 5, D.model.stats().byType);

/* ------------------------------ 统计 ------------------------------ */
const stats = D.index.stats();
ok('alias 索引已建立', stats.maps.alias > 0, stats.maps.alias);
ok('pinyin 索引已建立', stats.maps.pinyin > 0, stats.maps.pinyin);
ok('type 索引已建立', stats.maps.type >= 2, stats.maps.type);

console.log(JSON.stringify({ pass: pass, fail: fail, entries: D.model.size(), extras: extras.length, maps: stats.maps }, null, 1));
process.exitCode = fail ? 1 : 0;
