/* 词条模型测试：真实词库构建、字段完整性、质量分级与去重签名。 */
'use strict';
const path = require('path');
const { loadApp } = require('./load-app.cjs');

const WF = loadApp(null, { engine: true });
const D = WF.DictEngine;
const Store = WF.Store;

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail));
}

const t0 = Date.now();
const stats = D.model.build(Store.allWords(), { source: 'tapin-store' });
const ms = Date.now() - t0;

ok('entries >= 47000', stats.total >= 47000, stats.total);
ok('build under 3000ms', ms < 3000, ms);
ok('ja+en == total', stats.byLang.ja + stats.byLang.en === stats.total, stats.byLang);
ok('senses >= 100000', stats.senses >= 100000, stats.senses);
ok('zh coverage >= 99%', stats.withZh / stats.total >= 0.99, stats.withZh + '/' + stats.total);
ok('no missing reading (ja)', stats.missingReading === 0, stats.missingReading);
ok('every entry has quality', D.model.all().every((e) => !!e.quality));
ok('duplicates <= 5 and reported', stats.duplicates <= 5 && D.util.isArray(stats.duplicateSamples), stats.duplicateSamples);

const taberu = D.model.get('ja-taberu');
ok('taberu found', !!taberu);
ok('taberu headword', taberu && taberu.headword === '食べる');
ok('taberu reading', taberu && taberu.reading === 'たべる');
ok('taberu romaji', taberu && taberu.romaji === 'taberu');
ok('taberu sense zh', taberu && taberu.primaryZh === '吃，食用', taberu && taberu.primaryZh);
ok('taberu posFamily verb', taberu && taberu.posFamily === 'verb', taberu && taberu.posFamily);
ok('taberu forms', taberu && taberu.forms.length > 0);
ok('taberu levels has N5', taberu && taberu.levels.indexOf('N5') >= 0, taberu && taberu.levels);
ok('taberu raw preserved', taberu && taberu.raw && taberu.raw.id === 'ja-taberu');

const iku = D.model.get('ja-iku');
ok('iku readings include ゆく', iku && iku.readings.indexOf('ゆく') >= 0, iku && iku.readings);

const apple = D.model.get('en-apple');
ok('apple found', !!apple);
ok('apple primaryEn', apple && /fruit/.test(apple.primaryEn), apple && apple.primaryEn);
ok('apple no reading', apple && apple.reading === '');

const aiEntries = D.model.all().filter((e) => e.ai);
ok('ai entries downranked', aiEntries.every((e) => e.quality === D.model.QUALITY.AI));

const sig = D.model.signature(taberu);
ok('signature stable', sig === 'ja|食べる|たべる', sig);

const issues = D.model.validate(taberu);
ok('taberu validates', issues.length === 0, issues);

const bad = D.model.normalize({ id: 'x', lang: 'ja', spelling: '飛翔', senses: [] });
ok('validate catches missing reading', D.model.validate(bad).indexOf('missing-reading') >= 0);
ok('validate catches missing sense', D.model.validate(bad).indexOf('missing-sense') >= 0);
ok('validate catches missing zh', D.model.validate(bad).indexOf('missing-zh') >= 0);

/* 同形异读：signature 必须区分读音，不得合并 */
const dup = D.model.normalize({ id: 'y', lang: 'ja', spelling: '生', kana: 'せい', senses: [{ def: '生命' }] });
const dup2 = D.model.normalize({ id: 'z', lang: 'ja', spelling: '生', kana: 'なま', senses: [{ def: '生的' }] });
ok('same spelling diff reading kept apart', D.model.signature(dup) !== D.model.signature(dup2));

console.log(JSON.stringify({
  pass,
  fail,
  entries: stats.total,
  byLang: stats.byLang,
  senses: stats.senses,
  duplicates: stats.duplicates,
  buildMs: ms
}, null, 1));
process.exit(fail ? 1 : 0);
