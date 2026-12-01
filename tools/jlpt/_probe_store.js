/* 构建后自检：在 Node 中加载数据与 store.js，验证考试语料已接入 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const files = [
  'data/dictionaries.js', 'data/words-ja.js', 'data/words-en.js',
  'data/corpus-ja.js', 'data/corpus-en.js', 'data/corpus-index.js',
  'data/grammar-ja.js', 'data/jlpt-exam.js', 'js/store.js'
];

const store = {
  data: {},
  getItem(k) { return this.data[k] === undefined ? null : this.data[k]; },
  setItem(k, v) { this.data[k] = String(v); },
  removeItem(k) { delete this.data[k]; }
};
const sandbox = {
  console, setTimeout, clearTimeout, Date, Math, JSON, String, Number, Object, Array,
  localStorage: store,
  window: null
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of files) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
}

const W = sandbox.WF;
W.Store.boot();
const ja = W.Store.wordsOfLang('ja');
const exam = W.Store.examMeta();
const newIds = exam.newWords.map(w => w.id);
const missing = newIds.filter(id => !W.Store.word(id));
const withExam = ja.filter(w => w.exam);
const sample = withExam.slice(0, 3).map(w => ({
  id: w.id, spelling: w.spelling, kana: w.kana, level: w.level,
  exam: w.exam && { levels: w.exam.levels, roles: w.exam.roles, materials: w.exam.materials.length }
}));
const reviewWord = exam.newWords.find(w => w.spelling === 'あげく') || exam.newWords[0];
console.log(JSON.stringify({
  jaTotal: ja.length,
  dicts: Object.keys(W.Store.dictWords('ja-unrated') || {}).length,
  unrated: W.Store.wordsOfDict('ja-unrated').length,
  examIndexed: withExam.length,
  examNewWords: newIds.length,
  newWordsMissing: missing.length,
  sample,
  newSample: reviewWord && W.Store.word(reviewWord.id) && {
    id: reviewWord.id, spelling: reviewWord.spelling, kana: reviewWord.kana,
    level: reviewWord.level, senses: W.Store.word(reviewWord.id).senses.length,
    exam: W.Store.examOf(reviewWord.id)
  },
  filterN2Reading: W.Store.examWords({ level: 'N2', type: 'reading' }).length,
  filterAnswerRole: W.Store.examWords({ role: 'answer' }).length
}, null, 1));
