﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 评分与评级内核（唯一真实来源）
 * 正式成绩 = 加权正确率（提示使用会降低该题得分，跳过按 0 计）。
 * 评级阈值集中在此处定义，任何页面不得自行计算。
 */
(function (W) {
  'use strict';

  var THRESHOLDS = [
    { grade: 'SSS+', min: 101, tone: 'rainbow', note: 'EXTRA STAGE 突破' },
    { grade: 'SSS', min: 100, tone: 'gold', note: '完美掌握' },
    { grade: 'SS', min: 99, tone: 'gold', note: '极其稳定' },
    { grade: 'S+', min: 98, tone: 'cyan', note: '高度稳定' },
    { grade: 'S', min: 97, tone: 'cyan', note: '稳定掌握' },
    { grade: 'S-', min: 95, tone: 'cyan', note: '接近稳定' },
    { grade: 'A+', min: 92, tone: 'violet', note: '掌握良好' },
    { grade: 'A', min: 88, tone: 'violet', note: '基本掌握' },
    { grade: 'A-', min: 84, tone: 'violet', note: '掌握一般' },
    { grade: 'B+', min: 78, tone: 'blue', note: '仍有薄弱' },
    { grade: 'B', min: 70, tone: 'blue', note: '需要复习' },
    { grade: 'C', min: 60, tone: 'dim', note: '基础不稳' },
    { grade: 'D', min: 0, tone: 'dim', note: '重新学习' }
  ];

  var HINT_FACTOR = 0.6;

  function round2(n) { return Math.round(n * 100) / 100; }

  function gradeFor(score) {
    for (var i = 0; i < THRESHOLDS.length; i++) {
      if (score >= THRESHOLDS[i].min) return THRESHOLDS[i].grade;
    }
    return 'D';
  }

  function toneFor(grade) {
    var t = THRESHOLDS.filter(function (x) { return x.grade === grade; })[0];
    return t ? t.tone : 'dim';
  }

  function compute(session) {
    var items = session.items.filter(function (i) { return i.submitted; });
    if (!items.length) return { score: 0, grade: 'D', earned: 0, total: 0, breakdown: [] };

    var earned = 0, total = 0;
    var breakdown = [];
    items.forEach(function (it) {
      var weight = (it.question && it.question.difficulty) || 1;
      var factor = 0;
      if (it.skipped) factor = 0;
      else if (it.correct) factor = it.hintUsed ? HINT_FACTOR : 1;
      var got = weight * factor;
      earned += got;
      total += weight;
      breakdown.push({
        wordId: it.wordId,
        type: it.question ? it.question.type : 'unknown',
        weight: weight,
        factor: factor,
        score: round2(weight ? got / weight * 100 : 0)
      });
    });
    var score = total ? round2(earned / total * 100) : 0;
    return { score: score, grade: gradeFor(score), earned: round2(earned), total: round2(total), breakdown: breakdown };
  }

  function extraEligible(session, gradeResult) {
    if (session.kind === 'review') return false;
    var settings = W.Store ? W.Store.settings() : { extraStageEnabled: true };
    if (!settings.extraStageEnabled) return false;
    var allSubmitted = session.items.length > 0 && session.items.every(function (i) { return i.submitted; });
    var noWrong = session.wrongCount === 0 && session.skipCount === 0 && session.hintCount === 0;
    return allSubmitted && noWrong && gradeResult.score >= 100;
  }

  /** 选取 EXTRA STAGE 单词：同语言、更高一级、未在本轮出现 */
  function pickExtraWord(settlement, wordMap, pool, db) {
    var session = db.sessions[settlement.sessionId];
    var used = {};
    if (session) session.items.forEach(function (i) { used[i.wordId] = true; });

    var order = (W.LEVEL_ORDER && W.LEVEL_ORDER[settlement.lang]) || [];
    var levelOf = function (w) { return order.indexOf(w.level); };
    var baseLevel = -1;
    if (session && session.items[0]) {
      var baseWord = wordMap[session.items[0].wordId];
      if (baseWord) baseLevel = levelOf(baseWord);
    }

    var candidates = pool.filter(function (w) {
      return !used[w.id] && !(W.Store.progOrNull(w.id) || {}).hidden && levelOf(w) > baseLevel && levelOf(w) >= 0;
    });
    if (!candidates.length) {
      candidates = pool.filter(function (w) { return !used[w.id] && !(W.Store.progOrNull(w.id) || {}).hidden; });
    }
    if (!candidates.length) return null;

    candidates.sort(function (a, b) { return levelOf(b) - levelOf(a); });
    var word = candidates[0];

    var q = W.Questions.build(word, pool, {
      index: 0,
      sessionId: 'extra-' + settlement.id,
      forceTypes: ['spelling', 'confusable', 'context', 'synonym'],
      harder: true
    });
    return { word: word, difficulty: word.level, question: q };
  }

  W.Grade = {
    THRESHOLDS: THRESHOLDS,
    HINT_FACTOR: HINT_FACTOR,
    gradeFor: gradeFor,
    toneFor: toneFor,
    compute: compute,
    extraEligible: extraEligible,
    pickExtraWord: pickExtraWord,
    round2: round2
  };
})(window.WF = window.WF || {});
