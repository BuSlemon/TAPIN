/* 输出真实词库统计，供阶段 0 数据质量报告引用。 */
'use strict';
const { loadApp } = require('./load-app.cjs');

const t0 = Date.now();
const WF = loadApp();
const loadMs = Date.now() - t0;
const all = WF.Store.allWords();
const stats = {
  loadMs,
  dicts: (WF.DICTS || []).length,
  entries: { total: all.length, ja: 0, en: 0 },
  senses: 0,
  sensesWithoutZh: 0,
  entriesWithoutZh: 0,
  entriesWithoutReadingJa: 0,
  entriesWithForms: 0,
  entriesWithExample: 0,
  entriesWithSynonyms: 0,
  entriesWithAntonyms: 0,
  duplicateSpellingReading: 0,
  duplicateSpellingDiffReading: 0,
  maxSenses: 0,
  bySource: {},
  byPos: {}
};
const spellRead = new Map();
const spell = new Map();
for (const w of all) {
  stats.entries[w.lang] = (stats.entries[w.lang] || 0) + 1;
  const senses = w.senses || [];
  stats.senses += senses.length;
  stats.maxSenses = Math.max(stats.maxSenses, senses.length);
  const hasZh = senses.some((s) => (s.defZh || (s.def && /[\u3400-\u9fff]/.test(s.def))));
  if (!hasZh) { stats.sensesWithoutZh += senses.length; stats.entriesWithoutZh++; }
  if (w.lang === 'ja' && !w.kana) stats.entriesWithoutReadingJa++;
  if (w.forms && w.forms.length) stats.entriesWithForms++;
  if (w.example && w.example.text) stats.entriesWithExample++;
  if (w.synonyms && w.synonyms.length) stats.entriesWithSynonyms++;
  if (w.antonyms && w.antonyms.length) stats.entriesWithAntonyms++;
  stats.bySource[w.sourceId || 'unknown'] = (stats.bySource[w.sourceId || 'unknown'] || 0) + 1;
  stats.byPos[w.pos || '未标注'] = (stats.byPos[w.pos || '未标注'] || 0) + 1;
  const key = w.lang + '|' + w.spelling + '|' + (w.kana || '');
  spellRead.set(key, (spellRead.get(key) || 0) + 1);
  const sk = w.lang + '|' + w.spelling;
  spell.set(sk, (spell.get(sk) || 0) + 1);
}
for (const n of spellRead.values()) if (n > 1) stats.duplicateSpellingReading += n - 1;
for (const n of spell.values()) if (n > 1) stats.duplicateSpellingDiffReading += n - 1;
console.log(JSON.stringify(stats, null, 2));
