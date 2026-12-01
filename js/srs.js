﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 记忆调度（SRS）与掌握度
 * 正式掌握度只由正式学习证据决定；通知栏证据仅作为低权重调度参考。
 */
(function (W) {
  'use strict';

  var DAY = 86400000;

  function reviewWeight(p, word) {
    var now = Date.now();
    var score = 0;
    score += (p.formalWrong || 0) * 18;
    if ((p.formalAttempts || 0) <= 2) score += 22;
    if (p.starred) score += 45;
    if (p.dueAt) {
      var overdueDays = (now - p.dueAt) / DAY;
      if (overdueDays > 0) score += Math.min(45, overdueDays * 12);
    } else {
      score += 30;
    }
    score += (100 - (p.mastery || 0)) * 0.45;
    var wrongTypes = p.wrongTypes ? Object.keys(p.wrongTypes).reduce(function (s, k) { return s + p.wrongTypes[k]; }, 0) : 0;
    score += Math.min(30, wrongTypes * 6);
    score += Math.min(15, (p.notifWrong || 0) * 5);      // 通知证据权重很低
    score -= Math.min(15, (p.notifCorrect || 0) * 2);

    // 最近刚学过/刚推送过的词降权，避免连续几天重复
    var last = Math.max(p.lastStudiedAt || 0, p.lastReviewedAt || 0);
    if (last) {
      var days = (now - last) / DAY;
      if (days < 0.15) score -= 120;
      else if (days < 1) score -= 60;
      else if (days < 2) score -= 25;
    }
    if (p.lastNotifAt && (now - p.lastNotifAt) / DAY < 1) score -= 40;
    return score;
  }

  function schedule(p, word) {
    var m = p.mastery || 0;
    var interval;
    if (m < 25) interval = 1;
    else if (m < 45) interval = 2;
    else if (m < 65) interval = 4;
    else if (m < 82) interval = 7;
    else interval = 14;
    if (p.formalWrong > 0 && m < 60) interval = Math.max(1, interval - 1);
    if (p.streak >= 3) interval += 2;
    p.dueAt = Date.now() + interval * DAY;
    p.intervalDays = interval;
    return p.dueAt;
  }

  function dueCount(lang, progressList) {
    var now = Date.now();
    return progressList.filter(function (p) {
      return p.lang === lang && p.state !== 'new' && !p.hidden && (!p.dueAt || p.dueAt <= now);
    }).length;
  }

  W.SRS = { reviewWeight: reviewWeight, schedule: schedule, dueCount: dueCount };
})(window.WF = window.WF || {});
