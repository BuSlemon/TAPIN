/* 词形层测试：日语语尾还原与英语词形还原，只验证真实项目会用到的形态。 */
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
function jaTop(word) {
  const list = D.morph.ja(word);
  return list.length ? list[0].form : '';
}
function jaHas(word, form) {
  return D.morph.ja(word).some((x) => x.form === form);
}
function enHas(word, form) {
  return D.morph.en(word).some((x) => x.form === form);
}

/* ------------------------------ 日语：动词 ------------------------------ */
ok('食べます → 食べる', jaTop('食べます') === '食べる', D.morph.ja('食べます').slice(0, 3));
ok('食べました → 食べる', jaTop('食べました') === '食べる');
ok('食べません → 食べる', jaTop('食べません') === '食べる');
ok('食べませんでした → 食べる', jaTop('食べませんでした') === '食べる');
ok('食べなかった → 食べる', jaTop('食べなかった') === '食べる');
ok('食べています → 食べる', jaTop('食べています') === '食べる', D.morph.ja('食べています').slice(0, 3));
ok('食べていました → 食べる', jaTop('食べていました') === '食べる', D.morph.ja('食べていました').slice(0, 3));
ok('食べてください → 食べる', jaHas('食べてください', '食べる'), D.morph.ja('食べてください').slice(0, 3));
ok('食べてしまった → 食べる', jaHas('食べてしまった', '食べる'), D.morph.ja('食べてしまった').slice(0, 3));
ok('食べたい → 食べる', jaHas('食べたい', '食べる'));
ok('食べながら → 食べる', jaHas('食べながら', '食べる'));
ok('食べれば → 食べる', jaHas('食べれば', '食べる'));
ok('食べよう → 食べる', jaHas('食べよう', '食べる'));
ok('食べられる → 食べる', jaHas('食べられる', '食べる'));
ok('食べさせる → 食べる', jaHas('食べさせる', '食べる'));
ok('食べろ → 食べる', jaHas('食べろ', '食べる'));

/* 五段音便：て形 / た形必须还原到正确的辞书形，不能一律拼 る。 */
ok('書いて → 書く', jaHas('書いて', '書く'), D.morph.ja('書いて').slice(0, 4));
ok('書いた → 書く', jaHas('書いた', '書く'));
ok('書いています → 書く', jaTop('書いています') === '書く', D.morph.ja('書いています').slice(0, 3));
ok('書きました → 書く', jaTop('書きました') === '書く');
ok('話します → 話す', jaTop('話します') === '話す');
ok('話した → 話す', jaHas('話した', '話す'));
ok('待って → 待つ', jaHas('待って', '待つ'));
ok('読んだ → 読む', jaHas('読んだ', '読む'));
ok('泳いだ → 泳ぐ', jaHas('泳いだ', '泳ぐ'));
ok('遊んだ → 遊ぶ', jaHas('遊んだ', '遊ぶ'));
ok('死んだ → 死ぬ', jaHas('死んだ', '死ぬ'));
ok('買った → 買う', jaHas('買った', '買う'));
ok('帰ります → 帰る', jaTop('帰ります') === '帰る');

/* 不规则动词：する / 来る / 行く 不能被当成五段规则词。 */
ok('します → する', jaTop('します') === 'する');
ok('しています → する', jaTop('しています') === 'する', D.morph.ja('しています').slice(0, 3));
ok('して → する', jaTop('して') === 'する');
ok('来ました → 来る', jaTop('来ました') === '来る');
ok('来て → 来る', jaTop('来て') === '来る');
ok('行きます → 行く', jaTop('行きます') === '行く');
ok('行った → 行く', jaTop('行った') === '行く');

/* 形容词 / 形容动词 */
ok('高かった → 高い', jaTop('高かった') === '高い', D.morph.ja('高かった').slice(0, 3));
ok('高くない → 高い', jaTop('高くない') === '高い');
ok('高くて → 高い', jaHas('高くて', '高い'));
ok('静かだった → 静か', jaTop('静かだった') === '静か', D.morph.ja('静かだった').slice(0, 3));

/* 片假名输入统一折叠到平假名候选，由索引层再映射到汉字表記。 */
ok('カタカナ タベマス → たべる', jaHas('タベマス', 'たべる'), D.morph.ja('タベマス').slice(0, 3));
ok('書いて 不把自身排在 書く 之前', jaTop('書いて') !== '書いて');
ok('原词不重复返回', D.morph.ja('食べる').every((x) => x.form !== '食べる'));

/* ------------------------------ 英语 ------------------------------ */
ok('apples → apple', enHas('apples', 'apple'), D.morph.en('apples').slice(0, 3));
ok('running → run', enHas('running', 'run'), D.morph.en('running').slice(0, 4));
ok('ran → run', enHas('ran', 'run'));
ok('went → go', enHas('went', 'go'));
ok('children → child', enHas('children', 'child'));
ok('studies → study', enHas('studies', 'study'));
ok('studied → study', enHas('studied', 'study'));
ok('making → make', enHas('making', 'make'));
ok('bigger → big', enHas('bigger', 'big'));
ok('happiest → happy', enHas('happiest', 'happy'));
ok('doesn\'t → do', enHas("doesn't", 'do') || enHas('doesn\'t', 'does'), D.morph.en("doesn't").slice(0, 4));
ok('colour ↔ color 拼写变体', enHas('color', 'colour') || enHas('colour', 'color'),
  [D.morph.en('color').slice(0, 3), D.morph.en('colour').slice(0, 3)]);
ok('英语原词不重复返回', D.morph.en('apple').every((x) => x.form !== 'apple'));

/* 门面 */
ok('morph.any ja', D.morph.any('食べます', 'ja')[0].form === '食べる');
ok('morph.any en', D.morph.any('apples', 'en').some((x) => x.form === 'apple'));
ok('morph tables', D.morph.tables().jaShift === 12 && D.morph.tables().enIrregular > 0, D.morph.tables());

/* 性能：真实调用量下保持可用 */
const t0 = Date.now();
for (let i = 0; i < 4000; i++) D.morph.ja('食べています');
for (let i = 0; i < 4000; i++) D.morph.en('running');
const ms = Date.now() - t0;
ok('8000 次调用 < 1200ms', ms < 1200, ms);

console.log(JSON.stringify({ pass, fail, ms }, null, 1));
process.exit(fail ? 1 : 0);
