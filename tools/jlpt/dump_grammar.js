#!/usr/bin/env node
/* 导出 data/grammar-ja.js 语法库为 JSON，供 Python 抽取器读取（单一数据源）。 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
require(path.join(root, 'data', 'grammar-ja.js'));
const bank = (global.window.WF && global.window.WF.GrammarJa && global.window.WF.GrammarJa.bank) || [];
const out = path.join(__dirname, '.cache', 'grammar-bank.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({
  exported_at: new Date().toISOString(),
  count: bank.length,
  bank: bank.map(g => ({
    id: g.id, name: g.name, patterns: g.patterns, priority: g.priority,
    level: g.level, meaning: g.meaning, formation: g.formation,
    explanation: g.explanation, usage: g.usage,
    category: g.category || '', example: g.example || '',
    example_translation: g.example_translation || '',
    synonyms: g.synonyms || [], confusables: g.confusables || [],
    common_errors: g.common_errors || []
  }))
}, null, 1), 'utf8');
console.log('grammar bank exported:', bank.length, '->', out);
