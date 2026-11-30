/* Node 侧应用数据装载器：让浏览器 IIFE 脚本在测试/导入工具里真实执行。
 * 不做任何数据伪造，加载的就是站点实际使用的 data/*.js 与 js/store.js。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DATA_FILES = [
  'data/dictionaries.js',
  'data/words-ja.js',
  'data/words-en.js',
  'data/dict-modern.js',
  'data/corpus-ja.js',
  'data/zh-overrides.js',
  'data/corpus-en.js',
  'data/dict-numeric-alias.js',
  'data/sent-zh.js',
  'data/corpus-index.js',
  'data/dict-cjk-map.js',
  'js/store.js'
];

/* 引擎脚本必须按依赖顺序加载：core → cjk → morph → model → index → relations → match → ingest → api。 */
const ENGINE_FILES = [
  'engine/dict-core.js',
  'engine/dict-cjk.js',
  'engine/dict-morph.js',
  'engine/dict-model.js',
  'engine/dict-index.js',
  'engine/dict-relations.js',
  'engine/dict-match.js',
  'engine/dict-ingest.js',
  'engine/dict-api.js'
];

function installGlobals() {
  global.window = global;
  global.self = global;
  global.WF = {};
  const mem = new Map();
  global.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => mem.clear(),
    key: (i) => Array.from(mem.keys())[i] || null,
    get length() { return mem.size; }
  };
  if (!global.navigator) {
    Object.defineProperty(global, 'navigator', { value: { language: 'zh-CN' }, configurable: true });
  }
  global.document = {
    documentElement: { lang: 'zh-CN' },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
}

function run(rel, root) {
  const file = path.join(root, rel);
  const code = fs.readFileSync(file, 'utf8');
  vm.runInThisContext(code, { filename: file });
}

let loaded = false;
/**
 * 装载真实应用数据。
 * @param {string} [root] 项目根目录。
 * @param {{engine?: boolean}} [opts] engine=true 时额外加载 engine/*.js（仅加载已存在的文件）。
 */
function loadApp(root, opts) {
  const base = root || path.resolve(__dirname, '..', '..');
  if (loaded) return global.WF;
  installGlobals();
  DATA_FILES.forEach((f) => run(f, base));
  global.WF.Store.boot();
  if (opts && opts.engine) {
    ENGINE_FILES
      .filter((f) => fs.existsSync(path.join(base, f)))
      .forEach((f) => run(f, base));
  }
  loaded = true;
  return global.WF;
}

module.exports = { loadApp, DATA_FILES, ENGINE_FILES };
