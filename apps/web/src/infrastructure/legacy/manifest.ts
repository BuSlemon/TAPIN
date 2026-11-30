/* 旧运行时加载清单
 * 顺序必须与旧 index.html 一致：数据 → 基础层 → 辞书引擎。
 * 只加载领域与基础设施，不加载旧页面（screens-* / app.js）。
 */
export const LEGACY_BASE = '/legacy';

export const LEGACY_SCRIPTS: readonly string[] = [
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
  'data/grammar-ja.js',
  'data/jlpt-exam.js',
  'data/kb-sources.js',
  'data/kb-phrases.js',
  'data/kb-grammar-en.js',
  'data/kb-synonyms-en.js',
  'data/kb-synonyms-en2.js',
  'data/kb-synonyms-ja.js',
  'data/kb-synonyms-ja2.js',
  'js/util.js',
  'js/audio.js',
  'js/srs.js',
  'js/questions.js',
  'js/grade.js',
  'js/store.js',
  'js/ai-seg.js',
  'js/ai-grammar.js',
  'js/kb-syn.js',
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
