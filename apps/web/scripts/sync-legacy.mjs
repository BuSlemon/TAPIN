/* 把旧静态应用的“数据 + 领域 + 辞书引擎”复制到 apps/web/public/legacy。
 * 只复制运行所需文件，不复制旧页面外壳；旧应用本身保持原样不动。
 * 生成物在 .gitignore 中忽略，可随时重建。
 */
import { cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..');
const repoRoot = join(appRoot, '..', '..');
const outRoot = join(appRoot, 'public', 'legacy');

const FILES = [
  // 数据（顺序与旧 index.html 一致；引擎与 Store 依赖这些全局量）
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
  // 领域与基础运行时
  'js/util.js',
  'js/audio.js',
  'js/srs.js',
  'js/questions.js',
  'js/grade.js',
  'js/store.js',
  'js/ai-seg.js',
  'js/ai-grammar.js',
  'js/kb-syn.js',
  // 辞书引擎（9 件按序）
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

let copied = 0;
let bytes = 0;
const missing = [];

for (const rel of FILES) {
  const src = join(repoRoot, rel);
  const dest = join(outRoot, rel);
  if (!existsSync(src)) {
    missing.push(rel);
    continue;
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest);
  copied += 1;
  bytes += statSync(src).size;
}

if (missing.length) {
  console.error(`[sync-legacy] 缺失 ${missing.length} 个文件：\n  ${missing.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log(`[sync-legacy] ${copied}/${FILES.length} 文件，${(bytes / 1048576).toFixed(2)} MB → public/legacy`);
}
