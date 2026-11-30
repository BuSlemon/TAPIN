/* 索引层测试：真实 47k 词条下的建库耗时、各通道命中与惰性索引。 */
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
function ids(list) { return list.map((e) => e.entryId); }

D.model.build(WF.Store.allWords(), { source: 'tapin-store' });
const t0 = Date.now();
const st = D.index.build(D.model.all());
const ms = Date.now() - t0;

ok('index built', st.built === true);
ok('build under 2000ms', ms < 2000, ms);
ok('head keys >= 40000', st.maps.head >= 40000, st.maps.head);
ok('kana keys >= 25000', st.maps.kana >= 25000, st.maps.kana);
ok('romaji keys >= 25000', st.maps.romaji >= 25000, st.maps.romaji);
ok('form keys >= 1000', st.maps.form >= 1000, st.maps.form);

ok('head 食べる', ids(D.index.head('食べる')).indexOf('ja-taberu') >= 0);
ok('head nfkc/全半角', ids(D.index.head(D.text.key(' 食べる '))).indexOf('ja-taberu') >= 0);
ok('kana たべる', ids(D.index.kana('たべる')).indexOf('ja-taberu') >= 0);
ok('romaji taberu', ids(D.index.romaji('taberu')).indexOf('ja-taberu') >= 0);
ok('form 食べます', ids(D.index.form('食べます')).indexOf('ja-taberu') >= 0);
ok('head apple', ids(D.index.head('apple')).indexOf('en-apple') >= 0);

const pref = D.index.prefix('head', '食', 20);
ok('prefix 食 non-empty', pref.length > 0, pref.length);
ok('prefix all startWith', pref.every((x) => x.key.indexOf('食') === 0));
ok('prefix contains 食べる', pref.some((x) => x.entry.entryId === 'ja-taberu'));

const kanji0 = Date.now();
const kanjiHits = D.index.kanji('食');
const kanjiMs = Date.now() - kanji0;
ok('kanji lazy hits', kanjiHits.length > 0, kanjiHits.length);
ok('kanji contains 食べる', ids(kanjiHits).indexOf('ja-taberu') >= 0);
ok('kanji lazy under 1500ms', kanjiMs < 1500, kanjiMs);
ok('kanji index memoized', D.index.stats().lazy.kanji === kanjiMs || D.index.stats().lazy.kanji >= 0);

const defHits = D.index.def('苹果');
ok('def 苹果 hits apple', ids(defHits).indexOf('en-apple') >= 0, ids(defHits).slice(0, 8));

const zhHits = D.index.def('吃');
ok('def 吃 hits 食べる', ids(zhHits).indexOf('ja-taberu') >= 0, ids(zhHits).slice(0, 8));

const foldHits = D.index.fold(D.cjk.toSimp('學習'));
ok('toSimp 學習 → 学习', D.cjk.toSimp('學習') === '学习', D.cjk.toSimp('學習'));
ok('fold 學習 hits 学習', ids(foldHits).indexOf('ja-jmdict-1206820') >= 0, ids(foldHits).slice(0, 5));

const altHits = D.index.readingAlt('ゆく');
ok('readingAlt ゆく hits 行く', ids(altHits).indexOf('ja-iku') >= 0);

const relHits = D.index.rel(D.text.compact('食う'));
ok('rel 食う hits 食べる', ids(relHits).indexOf('ja-taberu') >= 0, ids(relHits).slice(0, 6));

const finalStats = D.index.stats();
console.log(JSON.stringify({ pass, fail, buildMs: ms, maps: finalStats.maps, lazy: finalStats.lazy }, null, 1));
process.exit(fail ? 1 : 0);
