/* TAPIN 智能自由学习决策引擎
 * 六个维度：记忆状态 / 近期状态 / 时间习惯 / 当日状态 / 兴趣主题 / 长期能力
 * 只输出一个主推荐和少量替代方案；数量与难度都只是建议，用户可随时修改。
 * 所有判断只使用真实学习记录，不推断情绪、不制造学习债务。
 */
(function (W) {
  'use strict';
  var S = W.Store;
  var U = W.U;
  var DAY = 86400000;

  var MOODS = [
    { id: 'light', name: '轻松一点', hint: '少量熟悉词与简单题' },
    { id: 'good', name: '状态不错', hint: '新词与复习均衡' },
    { id: 'challenge', name: '想挑战一下', hint: '更难一点，随时可退' },
    { id: 'review', name: '只想复习', hint: '今天不加新词' },
    { id: 'new', name: '想学点新东西', hint: '以新词为主' },
    { id: 'numb', name: '不想动脑', hint: '只做简单的旧词' }
  ];

  var DIFF_NAME = { easy: '轻松', normal: '适中', hard: '进阶' };

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function median(arr) {
    if (!arr || !arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var mid = Math.floor(a.length / 2);
    return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  }
  function moodName(id) {
    for (var i = 0; i < MOODS.length; i++) if (MOODS[i].id === id) return MOODS[i].name;
    return '';
  }
  function isLearned(p) { return !!(p && p.state && p.state !== 'new'); }
  function wordOf(id) { return S.word(id); }
  function bucketOf(type) {
    if (type === 'listen-word' || type === 'listening') return 'listening';
    if (type === 'spell' || type === 'typing') return 'spelling';
    if (type === 'synonym' || type === 'antonym' || type === 'confusable' || type === 'relation') return 'relation';
    if (type === 'cloze' || type === 'context') return 'cloze';
    return 'meaning';
  }
  function riskOf(p, w) {
    try { return W.SRS && W.SRS.reviewWeight ? W.SRS.reviewWeight(p, w) : (100 - (p.mastery || 0)); }
    catch (e) { return 100 - (p.mastery || 0); }
  }
  function pct(n) { return Math.round(n * 100) + '%'; }

  /* ------------------------------ 六维上下文 ------------------------------ */
  function context(lang) {
    var db = S.db();
    var now = Date.now();
    var progress = S.progressOfLang(lang);
    var learned = [];
    var wrong = [];
    var due = 0, overdue = 0, longUnseen = 0, sceneN = 0, mastered = 0;
    progress.forEach(function (p) {
      if (!isLearned(p) || p.hidden) return;
      var w = wordOf(p.wordId);
      if (!w) return;
      learned.push(p);
      if (p.state === 'mastered') mastered++;
      if (!p.dueAt || p.dueAt <= now) due++;
      if (p.dueAt && p.dueAt < now - DAY) overdue++;
      if (now - (p.lastStudiedAt || p.firstLearnedAt || 0) > 14 * DAY) longUnseen++;
      if ((p.formalWrong || 0) + (p.notifWrong || 0) > 0) wrong.push(p);
      if (w.example && w.example.text) sceneN++;
    });
    wrong.sort(function (a, b) { return (b.formalWrong || 0) - (a.formalWrong || 0); });

    var events = (db.events || []).filter(function (e) {
      return e.lang === lang && !e.skipped;
    });
    var recentFrom = now - 7 * DAY;
    var recentEvs = events.filter(function (e) { return e.at >= recentFrom; });
    var correct = 0, corpusMs = [];
    recentEvs.forEach(function (e) {
      if (e.correct) correct++;
      if (e.ms > 0) corpusMs.push(e.ms);
    });
    var sessions = Object.keys(db.sessions || {}).map(function (id) { return db.sessions[id]; })
      .filter(function (s) { return s && s.lang === lang && s.startAt; });
    sessions.sort(function (a, b) { return b.startAt - a.startAt; });
    var sizes = [];
    sessions.slice(0, 10).forEach(function (s) {
      var n = (s.items || []).filter(function (it) { return it.submitted; }).length;
      if (n > 0) sizes.push(n);
    });
    var lastAt = sessions.length ? sessions[0].startAt : 0;
    events.forEach(function (e) { if (e.at > lastAt) lastAt = e.at; });
    var maxCombo = 0;
    sessions.slice(0, 10).forEach(function (s) { if ((s.maxCombo || 0) > maxCombo) maxCombo = s.maxCombo; });

    var hourCount = new Array(24);
    for (var h = 0; h < 24; h++) hourCount[h] = 0;
    events.forEach(function (e) {
      if (e.at >= now - 30 * DAY) hourCount[new Date(e.at).getHours()]++;
    });
    var peakHour = -1, peakN = 0;
    for (var i = 0; i < 24; i++) if (hourCount[i] > peakN) { peakN = hourCount[i]; peakHour = i; }

    var typeMap = {};
    events.forEach(function (e) {
      var b = bucketOf(e.type);
      var t = typeMap[b] || (typeMap[b] = { bucket: b, total: 0, correct: 0 });
      t.total++;
      if (e.correct) t.correct++;
    });
    var typeStats = Object.keys(typeMap).map(function (k) {
      var t = typeMap[k];
      t.accuracy = t.total ? t.correct / t.total : 0;
      return t;
    });
    typeStats.sort(function (a, b) { return a.accuracy - b.accuracy; });

    var days = {};
    events.forEach(function (e) { if (e.at >= now - 14 * DAY) days[S.todayKey(e.at)] = 1; });
    var recentDays = {};
    recentEvs.forEach(function (e) {
      var k = S.todayKey(e.at);
      recentDays[k] = (recentDays[k] || 0) + 1;
    });
    var recentCounts = Object.keys(recentDays).map(function (k) { return recentDays[k]; });
    var plan = S.plan(lang);
    var newAvailable = countNew(lang, plan.dictId);
    var interest = (db.interest && db.interest[lang]) || {};

    return {
      lang: lang,
      now: now,
      mood: (S.dailyMood().mood || ''),
      plan: plan,
      memory: {
        learned: learned.length,
        due: due,
        overdue: overdue,
        longUnseen: longUnseen,
        mastered: mastered,
        wrong: wrong,
        wrongCount: wrong.length,
        scene: sceneN,
        newAvailable: newAvailable
      },
      recent: {
        acc: recentEvs.length ? correct / recentEvs.length : null,
        answered: recentEvs.length,
        avgMs: corpusMs.length ? median(corpusMs) : 0,
        typical: sizes.length ? Math.round(median(sizes)) : 0,
        dailyTypical: recentCounts.length ? Math.round(median(recentCounts)) : 0,
        maxCombo: maxCombo,
        activeDays: Object.keys(days).length,
        pauses: db.freeStats.pauses || 0,
        adds: db.freeStats.adds || 0,
        cuts: db.freeStats.cuts || 0,
        lastAt: lastAt
      },
      time: {
        hours: hourCount,
        peakHour: peakN >= 3 ? peakHour : -1,
        peakN: peakN,
        currentHour: new Date().getHours(),
        acceptedAtHour: acceptedAtHour(db, lang, new Date().getHours())
      },
      interest: interest,
      ability: {
        typeStats: typeStats,
        levels: levelDistribution(learned),
        trend: trendOf(events, now)
      }
    };
  }

  function countNew(lang, dictId) {
    var list = S.wordsOfDict(dictId);
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      var p = S.progOrNull(list[i].id);
      if (!p || (p.state === 'new' && !p.hidden)) n++;
    }
    return n;
  }

  function levelDistribution(learned) {
    var out = {};
    learned.forEach(function (p) {
      var w = wordOf(p.wordId);
      var lv = (w && w.level) || '未分级';
      out[lv] = (out[lv] || 0) + 1;
    });
    return out;
  }

  function trendOf(events, now) {
    function acc(from, to) {
      var list = events.filter(function (e) { return e.at >= from && e.at < to; });
      if (list.length < 5) return null;
      var c = list.filter(function (e) { return e.correct; }).length;
      return c / list.length;
    }
    var a = acc(now - 7 * DAY, now);
    var b = acc(now - 14 * DAY, now - 7 * DAY);
    return (a !== null && b !== null) ? a - b : null;
  }

  /* 该时段过去接受过多少次推荐（只统计用户真正开始的记录） */
  function acceptedAtHour(db, lang, hour) {
    var n = 0;
    (db.recLog || []).forEach(function (r) {
      if (r.lang !== lang || r.type !== 'start') return;
      var h = new Date(r.at).getHours();
      if (Math.abs(h - hour) <= 1) n++;
    });
    return n;
  }

  /* ------------------------------ 候选池与挑选 ------------------------------ */
  function model(lang) {
    var ctx = context(lang);
    var now = ctx.now;
    var learned = [];
    S.progressOfLang(lang).forEach(function (p) {
      if (!isLearned(p) || p.hidden) return;
      if (!wordOf(p.wordId)) return;
      learned.push(p);
    });
    var risk = {}, mastery = {}, weak = {};
    learned.forEach(function (p) {
      var w = wordOf(p.wordId);
      risk[p.wordId] = riskOf(p, w);
      mastery[p.wordId] = p.mastery || 0;
      weak[p.wordId] = (p.formalWrong || 0) * 10 + (100 - (p.mastery || 0)) * 0.4;
    });
    var byRisk = learned.slice().sort(function (a, b) { return risk[b.wordId] - risk[a.wordId]; });
    var byMastery = learned.slice().sort(function (a, b) { return mastery[b.wordId] - mastery[a.wordId]; });
    var byWeak = learned.slice().sort(function (a, b) { return weak[b.wordId] - weak[a.wordId]; });
    var wrong = learned.filter(function (p) { return (p.formalWrong || 0) > 0; })
      .sort(function (a, b) { return (b.formalWrong || 0) - (a.formalWrong || 0); });
    var news = newWordsOf(lang, ctx.plan.dictId);

    return {
      lang: lang,
      ctx: ctx,
      now: now,
      learned: learned,
      byRisk: byRisk,
      byMastery: byMastery,
      byWeak: byWeak,
      wrong: wrong,
      news: news,
      newsAsc: sortWords(news, 'easy', false),
      newsDesc: sortWords(news, 'hard', false),
      dictId: ctx.plan.dictId
    };
  }

  function newWordsOf(lang, dictId, exclude) {
    var list = S.wordsOfDict(dictId);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (exclude && exclude[w.id]) continue;
      var p = S.progOrNull(w.id);
      if (!p) { out.push(w); continue; }
      if (p.state === 'new' && !p.hidden) out.push(w);
    }
    return out;
  }

  function inDict(w, dictId) {
    return !!(w && w.dicts && w.dicts.indexOf(dictId) >= 0);
  }

  function hasRelation(w) {
    return !!(w && ((w.synonyms && w.synonyms.length) || (w.antonyms && w.antonyms.length) || (w.confusables && w.confusables.length)));
  }

  function sortWords(list, difficulty, random) {
    var arr = list.slice();
    if (random) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
    if (difficulty === 'easy') {
      arr.sort(function (a, b) { return (a.spelling || '').length - (b.spelling || '').length; });
    } else if (difficulty === 'hard') {
      arr.sort(function (a, b) { return (b.spelling || '').length - (a.spelling || '').length; });
    }
    return arr;
  }

  function richOk(w, rich) {
    if (!rich) return true;
    if (!w) return false;
    if (rich === 'relation') return hasRelation(w);
    if (rich === 'scene') return !!(w.example && w.example.text);
    return true;
  }

  function filterProgress(list, rich) {
    if (!rich) return list;
    return list.filter(function (p) { return richOk(wordOf(p.wordId), rich); });
  }

  function pickFromModel(m, cfg) {
    cfg = cfg || {};
    var count = clamp(Math.round(cfg.count || 10), 1, 60);
    var mix = cfg.mix || 'mix';
    var scoped = cfg.scope === 'topic';
    var dictId = cfg.dictId || m.dictId;
    var exclude = cfg.exclude || {};
    var rich = cfg.rich || '';
    var difficulty = cfg.difficulty || 'normal';

    var learned = m.learned;
    if (scoped) {
      learned = learned.filter(function (p) { return inDict(wordOf(p.wordId), dictId); });
    }
    var riskList, masteryList, weakList, wrongList;
    if (!scoped && dictId === m.dictId) {
      riskList = m.byRisk;
      masteryList = m.byMastery;
      weakList = m.byWeak;
      wrongList = m.wrong;
    } else {
      riskList = learned.slice().sort(function (a, b) { return riskOf(b, wordOf(b.wordId)) - riskOf(a, wordOf(a.wordId)); });
      masteryList = learned.slice().sort(function (a, b) { return (b.mastery || 0) - (a.mastery || 0); });
      weakList = learned.slice().sort(function (a, b) {
        var wa = (a.formalWrong || 0) * 10 + (100 - (a.mastery || 0)) * 0.4;
        var wb = (b.formalWrong || 0) * 10 + (100 - (b.mastery || 0)) * 0.4;
        return wb - wa;
      });
      wrongList = weakList.filter(function (p) { return (p.formalWrong || 0) > 0; });
    }
    var reviewSource = difficulty === 'easy' ? masteryList : (difficulty === 'hard' ? weakList : riskList);
    reviewSource = filterProgress(reviewSource, rich);
    wrongList = filterProgress(wrongList, rich).filter(function (p) { return !exclude[p.wordId]; });

    var news;
    if (dictId === m.dictId) {
      news = (difficulty === 'easy' ? m.newsAsc : (difficulty === 'hard' ? m.newsDesc : m.news));
      if (exclude && Object.keys(exclude).length) {
        news = news.filter(function (w) { return !exclude[w.id]; });
      }
    } else {
      news = sortWords(newWordsOf(m.lang, dictId, exclude), difficulty, false);
    }
    if (rich) news = news.filter(function (w) { return richOk(w, rich); });

    var budget = { n: 0, r: 0, w: 0 };
    if (mix === 'new') budget.n = count;
    else if (mix === 'review') budget.r = count;
    else if (mix === 'wrong') budget.w = count;
    else if (mix === 'explore') {
      budget.n = Math.round(count * 0.5);
      budget.r = count - budget.n;
    } else {
      var ratio = cfg.ratio || { n: 0.4, r: 0.4, w: 0.2 };
      budget.n = Math.round(count * (ratio.n || 0));
      budget.r = Math.round(count * (ratio.r || 0));
      budget.w = Math.max(0, count - budget.n - budget.r);
    }

    var groups = { new: [], review: [], wrong: [] };
    function take(list, kind, n) {
      var added = 0;
      for (var i = 0; i < list.length && added < n; i++) {
        var p = list[i];
        var id = (p && p.wordId) || (p && p.id);
        if (!id || exclude[id]) continue;
        if (already(id)) continue;
        seen[id] = 1;
        groups[kind].push(kind === 'new' ? { wordId: id, kind: 'new' } : { wordId: id, kind: 'review', wrong: kind === 'wrong' });
        added++;
      }
      return added;
    }
    var seen = {};
    function already(id) { return !!seen[id]; }

    take(news, 'new', budget.n);
    take(reviewSource, 'review', budget.r);
    take(wrongList, 'wrong', budget.w);

    /* 某类不足时用其他类别回填，但不改变用户选定的总量 */
    /* 明确选择“只复习 / 只学新词 / 只练错词”时，不让其他类别混入 */
    var order;
    if (mix === 'new') order = ['new'];
    else if (mix === 'review') order = ['review'];
    else if (mix === 'wrong') order = ['wrong'];
    else order = ['review', 'new', 'wrong'];
    var guard = 0;
    while (groups.new.length + groups.review.length + groups.wrong.length < count && guard < 6) {
      guard++;
      var before = groups.new.length + groups.review.length + groups.wrong.length;
      for (var k = 0; k < order.length; k++) {
        var key = order[k];
        var left = count - (groups.new.length + groups.review.length + groups.wrong.length);
        if (left <= 0) break;
        if (key === 'new') take(news, 'new', left);
        else if (key === 'review') take(reviewSource, 'review', left);
        else take(wrongList, 'wrong', left);
      }
      if (groups.new.length + groups.review.length + groups.wrong.length === before) break;
    }

    var out;
    if (cfg.order === 'random' || mix === 'explore') {
      out = groups.new.concat(groups.review, groups.wrong);
      for (var i = out.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = out[i]; out[i] = out[j]; out[j] = t;
      }
    } else {
      out = [];
      var idx = { new: 0, review: 0, wrong: 0 };
      var total = groups.new.length + groups.review.length + groups.wrong.length;
      while (out.length < total) {
        var moved = false;
        ['new', 'review', 'wrong'].forEach(function (key) {
          if (out.length >= total) return;
          var g = groups[key];
          if (idx[key] < g.length) { out.push(g[idx[key]++]); moved = true; }
        });
        if (!moved) break;
      }
    }

    var comp = { new: 0, review: 0, wrong: 0 };
    out.forEach(function (it) {
      if (it.kind === 'new') comp.new++;
      else if (it.wrong) comp.wrong++;
      else comp.review++;
    });
    return { items: out, comp: comp };
  }

  /* ------------------------------ 动态学习量 ------------------------------ */
  function splitFor(ctx, mood, total) {
    var d = { n: 0, r: 0, w: 0 };
    if (mood === 'review') d.r = total;
    else if (mood === 'new') { d.n = Math.round(total * 0.8); d.r = total - d.n; }
    else if (mood === 'numb') d.r = total;
    else if (mood === 'light') { d.r = Math.round(total * 0.7); d.w = total - d.r; }
    else if (mood === 'challenge') {
      d.n = Math.round(total * 0.4);
      d.r = Math.round(total * 0.35);
      d.w = total - d.n - d.r;
    } else {
      d.n = Math.round(total * 0.4);
      d.r = Math.round(total * 0.4);
      d.w = total - d.n - d.r;
    }
    var avail = {
      n: ctx.memory.newAvailable,
      r: ctx.memory.learned,
      w: ctx.memory.wrongCount
    };
    d.n = clamp(d.n, 0, avail.n);
    d.r = clamp(d.r, 0, avail.r);
    d.w = clamp(d.w, 0, avail.w);
    /* 数量不足时先补复习，再补新词；总学习量由用户掌握，不强行凑满 */
    var left = total - (d.n + d.r + d.w);
    var guard = 0;
    while (left > 0 && guard < 80) {
      guard++;
      var added = false;
      ['r', 'n', 'w'].forEach(function (k) {
        if (left <= 0) return;
        if (d[k] < avail[k]) { d[k]++; left--; added = true; }
      });
      if (!added) break;
    }
    return d;
  }

  function forecast(lang, moodId, ctx) {
    ctx = ctx || context(lang);
    var mood = moodId === undefined ? (ctx.mood || '') : moodId;
    var typical = ctx.recent.typical;
    var dailyTypical = ctx.recent.dailyTypical;
    var base = typical || dailyTypical || (ctx.memory.learned < 20 ? 8 : 10);
    var factor = 1;
    if (mood === 'light') factor = 0.6;
    else if (mood === 'numb') factor = 0.5;
    else if (mood === 'challenge') factor = 1.35;
    else if (mood === 'review') factor = 0.8;
    else if (mood === 'new') factor = 1.05;
    /* 过去主动追加/减少的倾向只做小幅参考，不形成强制数量 */
    if (ctx.recent.adds >= 2 && ctx.recent.adds > ctx.recent.cuts) factor *= 1.08;
    else if (ctx.recent.cuts >= 2 && ctx.recent.cuts > ctx.recent.adds) factor *= 0.92;
    /* 最近正确率只微调数量：低正确率少一点，高正确率多一点，但不设目标 */
    if (ctx.recent.acc !== null && ctx.recent.acc < 0.6) factor *= 0.9;
    else if (ctx.recent.acc !== null && ctx.recent.acc > 0.85) factor *= 1.05;
    var want = clamp(Math.round(base * factor), 3, 40);
    if (ctx.memory.learned < 10 && want > 10) want = 10;
    var d = splitFor(ctx, mood, want);
    var total = d.n + d.r + d.w;
    var sec = ctx.recent.avgMs ? clamp(ctx.recent.avgMs / 1000, 6, 40) : 12;
    var eta = Math.max(1, Math.round(total * sec / 60));

    var basis = [];
    if (typical) basis.push('你最近一轮通常学 ' + typical + ' 个词');
    else if (dailyTypical) basis.push('最近几天平均每天答 ' + dailyTypical + ' 题');
    else basis.push('还没有固定习惯，先从少量开始');
    if (ctx.memory.due > 0) basis.push('当前有 ' + ctx.memory.due + ' 个词需要复习');
    if (mood) basis.push('今日状态：' + moodName(mood));
    return {
      total: total,
      newCount: d.n,
      reviewCount: d.r,
      wrongCount: d.w,
      eta: eta,
      basis: basis,
      mood: mood,
      base: base
    };
  }

  /* ------------------------------ 主题词表 ------------------------------ */
  function topicDicts(lang) {
    return (W.DICTS || []).filter(function (d) {
      return d.lang === lang && (d.kind === '专题' || d.kind === '考试');
    });
  }

  function topicAvail(lang, dictId) {
    var list = S.wordsOfDict(dictId);
    var n = 0, r = 0;
    for (var i = 0; i < list.length; i++) {
      var p = S.progOrNull(list[i].id);
      if (!p || (p.state === 'new' && !p.hidden)) n++;
      else if (!p.hidden) r++;
    }
    return { new: n, review: r, total: n + r };
  }

  function preferredTopic(lang) {
    var list = topicDicts(lang);
    if (!list.length) return null;
    var ids = {};
    list.forEach(function (d) { ids[d.id] = 1; });
    var inter = (S.db().interest && S.db().interest[lang]) || {};
    /* 收藏与已学记录也计入主题兴趣；权重低于主动选择 */
    var affinity = {};
    S.progressOfLang(lang).forEach(function (p) {
      if (!isLearned(p) || p.hidden) return;
      var w = wordOf(p.wordId);
      if (!w || !w.dicts) return;
      w.dicts.forEach(function (did) {
        if (!ids[did]) return;
        affinity[did] = (affinity[did] || 0) + 1 + (p.starred ? 3 : 0);
      });
    });
    var best = null, bestScore = -1;
    list.forEach(function (d) {
      var s = (inter[d.id] || 0) * 4 + (affinity[d.id] || 0);
      if (s > bestScore) { best = d; bestScore = s; }
    });
    if (bestScore > 0) return best;
    var fallback = lang === 'ja' ? 'ja-daily' : 'cet4';
    for (var i = 0; i < list.length; i++) if (list[i].id === fallback) return list[i];
    return list[0];
  }

  function typeAcc(ctx, bucket) {
    for (var i = 0; i < ctx.ability.typeStats.length; i++) {
      var t = ctx.ability.typeStats[i];
      if (t.bucket === bucket) return t.total >= 4 ? t.accuracy : null;
    }
    return null;
  }

  function timeNote(ctx) {
    var peak = ctx.time.peakHour;
    var cur = ctx.time.currentHour;
    if (peak >= 0 && Math.abs(cur - peak) <= 1) {
      return '现在 ' + cur + ' 点，是你过去常学习的时段（不代表现在有空，是否开始由你决定）';
    }
    if (ctx.recent.lastAt && ctx.now - ctx.recent.lastAt >= 2 * DAY) {
      var d = Math.floor((ctx.now - ctx.recent.lastAt) / DAY);
      return '距上次学习 ' + d + ' 天，先用少量词找回感觉';
    }
    return '';
  }

  /* ------------------------------ 15 类学习提案 ------------------------------ */
  function deck(lang) {
    var m = model(lang);
    var ctx = m.ctx;
    var mood = ctx.mood || '';
    var fc = forecast(lang, mood, ctx);
    var acc = ctx.recent.acc;
    var accL = typeAcc(ctx, 'listening');
    var accS = typeAcc(ctx, 'spelling');
    var accR = typeAcc(ctx, 'relation');
    var due = ctx.memory.due;
    var wrongN = ctx.memory.wrongCount;
    var newN = ctx.memory.newAvailable;
    var learnedN = ctx.memory.learned;
    var dictName = (S.dict(ctx.plan.dictId) || {}).name || '当前词书';
    var tNote = timeNote(ctx);
    var lastSess = ctx.recent.lastAt;
    var trend = ctx.ability.trend;
    var combo = ctx.recent.maxCombo || 0;
    var ttsOn = true;
    try { ttsOn = !W.Audio || !W.Audio.ttsAvailable || W.Audio.ttsAvailable(lang); } catch (e) { ttsOn = false; }

    function build(o) {
      var cfg = o.cfg || {};
      cfg.count = clamp(Math.round(cfg.count || fc.total || 8), 1, 60);
      var pv = pickFromModel(m, cfg);
      if (!pv.items.length) return null;
      var count = pv.items.length;
      var sec = ctx.recent.avgMs ? clamp(ctx.recent.avgMs / 1000, 6, 40) : 12;
      var why = o.why || '';
      if (tNote && o.useTime) why = why ? why + '；' + tNote : tNote;
      return {
        id: o.id,
        type: o.id,
        title: o.title,
        reason: o.reason,
        why: why,
        count: count,
        eta: Math.max(1, Math.round(count * sec / 60)),
        difficulty: DIFF_NAME[cfg.difficulty || 'normal'],
        comp: pv.comp,
        score: o.score,
        cfg: cfg
      };
    }

    var list = [];
    function add(p) { if (p) list.push(p); }

    add(build({
      id: 'easy', title: '轻松学习',
      reason: learnedN >= 3
        ? '从熟悉的词里抽 ' + Math.max(3, Math.round(fc.total * 0.6)) + ' 个，用简单题型热身'
        : '从最简单的词开始，先熟悉一下节奏',
      why: (mood === 'numb' || mood === 'light')
        ? '你选了「' + moodName(mood) + '」，这次不安排难题'
        : '只用最基础的题型，答完就走，没有后续任务',
      cfg: { mix: learnedN >= 3 ? 'review' : 'new', difficulty: 'easy', forceTypes: ['meaning', 'reverse'], count: clamp(Math.round(fc.total * 0.6), 3, 20) },
      score: 38 + (mood === 'numb' ? 35 : 0) + (mood === 'light' ? 26 : 0) - (mood === 'challenge' ? 20 : 0) + (learnedN >= 5 ? 8 : 0)
        + (trend !== null && trend < -0.05 ? 6 : 0)
    }));

    add(build({
      id: 'consolidate', title: '记忆巩固',
      reason: '复习 ' + Math.max(3, Math.min(fc.total, learnedN)) + ' 个最近学过、还没稳固的词',
      why: '复习间隔按每个词自己的掌握度计算，不是统一天数',
      cfg: { mix: 'review', count: clamp(fc.total, 3, 20) },
      score: 50 + (due > 0 ? 8 : 0) + (mood === 'good' ? 8 : 0) + (mood === 'review' ? 14 : 0)
        + (lastSess && ctx.now - lastSess >= 3 * DAY ? 6 : 0)
        + (trend !== null && trend < -0.05 ? 6 : 0)
    }));

    add(build({
      id: 'forgetting', title: '遗忘风险复习',
      reason: due > 0 ? '有 ' + due + ' 个词已经超过各自的复习间隔' : '挑出预计遗忘风险最高的几个词',
      why: '按真实答题记录与间隔模型排序，优先处理最容易忘的词',
      cfg: { mix: 'review', count: Math.min(learnedN, Math.max(4, Math.round(fc.total * 1.1))) },
      score: 42 + Math.min(35, due * 3) + (mood === 'review' ? 20 : 0) + (ctx.memory.overdue > 0 ? 8 : 0)
    }));

    add(build({
      id: 'wrong', title: '错词专项',
      reason: '累计答错过的 ' + wrongN + ' 个词，集中过一遍',
      why: '只包含真实答错过的词，按错误次数排序',
      cfg: { mix: 'wrong', count: Math.min(wrongN, Math.max(3, Math.round(fc.total * 0.8))) },
      score: 34 + Math.min(30, wrongN * 4) + (mood === 'review' ? 12 : 0)
    }));

    add(build({
      id: 'new', title: '新词探索',
      reason: '「' + dictName + '」还有 ' + newN + ' 个新词未开始',
      why: '难度沿着当前词书顺序，不会突然跳到更高级',
      cfg: { mix: 'new', count: Math.min(newN, Math.max(3, fc.newCount || fc.total)) },
      score: 40 + (mood === 'new' ? 30 : 0) + (learnedN < 20 ? 12 : 0) + (newN > 0 ? 8 : 0)
    }));

    add(build({
      id: 'challenge', title: '难度挑战',
      reason: acc !== null ? '最近正确率 ' + pct(acc) + '，可以试一组更难的词与题型' : '试一组更难的词与题型',
      why: '这是可选提案，不会改变你的默认难度',
      useTime: true,
      cfg: {
        mix: 'mix', difficulty: 'hard', forceTypes: ['synonym', 'confusable', 'listen-word'],
        count: clamp(Math.max(6, Math.round(fc.total * 1.1)), 6, 24)
      },
      score: 28 + (mood === 'challenge' ? 38 : 0) + (acc !== null && acc > 0.8 ? 10 : 0) - (mood === 'numb' ? 30 : 0)
        + (trend !== null && trend > 0.04 ? 6 : 0) + Math.min(5, Math.floor(combo / 10))
    }));

    if (ttsOn) add(build({
      id: 'listening', title: '听力专项',
      reason: accL !== null ? '听力题正确率 ' + pct(accL) + '，专门练一组听音辨词' : '用听音辨词练一组，题量不多',
      why: '只改变题型，不改变你设定的学习范围',
      cfg: {
        mix: learnedN >= 5 ? 'review' : 'mix', forceTypes: ['listen-word', 'listen-meaning'],
        count: Math.max(3, Math.min(fc.total, learnedN + newN))
      },
      score: 34 + (accL !== null ? (1 - accL) * 40 : 8) + (mood === 'review' ? 6 : 0)
    }));

    add(build({
      id: 'spelling', title: '拼写专项',
      reason: accS !== null ? '拼写题正确率 ' + pct(accS) + '，专门练一组拼写' : '用拼写题练一组，慢慢来',
      why: '拼写题会给出释义与读音，答错也不会扣任务',
      cfg: {
        mix: learnedN >= 5 ? 'review' : 'mix', forceTypes: ['spelling'],
        count: Math.max(3, Math.min(fc.total, learnedN + newN))
      },
      score: 33 + (accS !== null ? (1 - accS) * 40 : 8) + (mood === 'light' ? 2 : 0)
    }));

    add(build({
      id: 'relation', title: '词义辨析',
      reason: '把容易混淆、近义或反义的词放在一起辨析',
      why: accR !== null ? '辨析题正确率 ' + pct(accR) + '，值得单独练一小组' : '从词义关系入手，比孤立背词更稳',
      cfg: {
        mix: 'review', forceTypes: ['synonym', 'confusable'], rich: 'relation',
        count: Math.min(learnedN, Math.max(3, Math.round(fc.total * 0.8)))
      },
      score: 32 + (accR !== null ? (1 - accR) * 45 : 6) + (mood === 'review' ? 6 : 0)
    }));

    add(build({
      id: 'scene', title: '情景学习',
      reason: '用例句和真实场景记 ' + Math.max(3, Math.min(fc.total, ctx.memory.scene)) + ' 个词',
      why: '只挑有例句的词，在句子里理解用法',
      cfg: {
        mix: 'review', forceTypes: ['cloze', 'context'], rich: 'scene',
        count: Math.min(ctx.memory.scene, Math.max(3, fc.total))
      },
      score: 34 + (mood === 'light' ? 6 : 0) + (mood === 'numb' ? 8 : 0)
    }));

    var topic = preferredTopic(lang);
    if (topic) {
      var ta = topicAvail(lang, topic.id);
      var tScore = (ctx.interest[topic.id] || 0) * 6;
      add(build({
        id: 'topic', title: '主题学习 · ' + topic.name,
        reason: '「' + topic.name + '」词表里还有 ' + ta.new + ' 个新词、' + ta.review + ' 个已学词',
        why: tScore > 0 ? '你最近主动选过这个主题' : '词表来自已登记、可追溯的现有词库',
        cfg: {
          mix: 'mix', scope: 'topic', dictId: topic.id,
          count: Math.min(ta.total, Math.max(3, fc.total))
        },
        score: 34 + Math.min(25, tScore) + (mood === 'good' ? 6 : 0) + (ta.new > 0 ? 4 : 0)
      }));
    }

    /* 知识库新增知识只进入可选提案池，不自动增加每日学习任务 */
    if (W.KB) {
      var kbNew = W.KB.newWordsFor(lang, 60);
      if (kbNew.length) {
        var kbDict = S.dict('kb-' + lang) || {};
        add(build({
          id: 'kb-new', title: '知识库新词 · ' + (kbDict.name || '开放语料'),
          reason: '知识库新增 ' + kbNew.length + ' 个已校验词汇',
          why: '来自开放语料的知识条目，来源与校验状态可在知识库追溯',
          cfg: {
            mix: 'mix', scope: 'topic', dictId: 'kb-' + lang,
            count: Math.min(kbNew.length, Math.max(3, Math.round(fc.total * 0.8)))
          },
          score: 36 + (mood === 'new' ? 12 : 0) + Math.min(8, kbNew.length)
        }));
      }
    }
    if (W.Syn) {
      var synRec = W.Syn.recommend(lang, 1)[0];
      var synQs = synRec ? W.Syn.buildQuiz(synRec.id) : [];
      if (synRec && synQs.length) {
        list.push({
          id: 'kb-syn', type: 'kb-syn',
          title: '近义词辨析 · ' + synRec.title,
          reason: '对比 ' + synRec.note + ' 的实际用法差别',
          why: '编辑整理并逐题校验；只作为可选练习，不写入每日学习任务',
          count: Math.min(6, synQs.length),
          eta: Math.max(1, Math.round(Math.min(6, synQs.length) * 0.5)),
          difficulty: '适中',
          comp: { new: 0, review: 0, wrong: 0 },
          score: 33 + (mood === 'review' ? 6 : 0) + Math.min(10, (W.Syn.stats().favorites || 0) * 3),
          cfg: { kbQuiz: synRec.id, count: Math.min(6, synQs.length) }
        });
      }
    }
    if (W.KBGen) {
      var kbQs = W.KBGen.quizFor(lang, { limit: 6 });
      if (kbQs.length) {
        var kbItem = W.KB && W.KB.item(kbQs[0].itemId);
        list.push({
          id: 'kb-quiz', type: 'kb-quiz',
          title: '知识库配套练习',
          reason: (kbItem ? (kbItem.payload.spelling || kbItem.payload.name || '新知识') + ' 等 ' : '') + kbQs.length + ' 道已校验题目',
          why: '题目只关联知识库已验证条目，答完只记知识库统计',
          count: kbQs.length,
          eta: Math.max(1, Math.round(kbQs.length * 0.5)),
          difficulty: '适中',
          comp: { new: 0, review: 0, wrong: 0 },
          score: 31 + (mood === 'good' ? 4 : 0),
          cfg: { kbQuizSet: true, count: kbQs.length }
        });
      }
    }

    add(build({
      id: 'mixed', title: '混合训练',
      reason: '新词、复习和错词按当前状态混合',
      why: fc.basis.slice(0, 2).join('；'),
      cfg: { mix: 'mix', count: fc.total || 8 },
      score: 52 + (mood === 'good' ? 10 : 0) + (due > 0 ? 6 : 0) + (acc !== null ? 4 : 0)
        + Math.min(8, ctx.time.acceptedAtHour * 2)
    }));

    add(build({
      id: 'random', title: '随机学习',
      reason: '从当前词库随机抽一组，不设目标',
      why: '随机顺序能避免只记住固定位置，数量随时可改',
      cfg: { mix: 'explore', order: 'random', count: clamp(fc.total, 3, 20) },
      score: 32 + (mood === 'numb' ? 10 : 0) + (mood === 'light' ? 6 : 0) + (learnedN < 10 ? 8 : 0)
        + Math.min(6, ctx.time.acceptedAtHour * 2)
    }));

    add(build({
      id: 'extreme', title: '极限挑战',
      reason: '高难度词与连续正确挑战，适合想突破时',
      why: '这是一次可选的挑战，不改变默认难度，也不会产生任务',
      cfg: {
        mix: 'mix', difficulty: 'hard', forceTypes: ['synonym', 'confusable', 'listen-word', 'spelling'],
        count: clamp(Math.max(15, fc.total + 5), 15, 30)
      },
      score: 18 + (mood === 'challenge' ? 45 : 0) + (acc !== null && acc > 0.85 ? 12 : 0) + (learnedN > 30 ? 6 : 0)
        + (trend !== null && trend > 0.04 ? 6 : 0) + Math.min(6, Math.floor(combo / 8))
    }));

    add(build({
      id: 'explore', title: '自由探索',
      reason: '不计入任何任务，随便看看词库',
      why: '没有目标、没有进度压力，随时退出',
      cfg: { mix: 'explore', order: 'random', count: 8 },
      score: 26 + (learnedN < 5 ? 18 : 0) + (mood === 'numb' ? 6 : 0)
    }));

    list.sort(function (a, b) { return b.score - a.score; });
    return {
      lang: lang,
      ctx: ctx,
      mood: mood,
      forecast: fc,
      primary: list[0] || null,
      alternates: list.slice(1, 6),
      all: list
    };
  }

  function main(lang) {
    var d = deck(lang);
    return { primary: d.primary, alternates: d.alternates, forecast: d.forecast, mood: d.mood };
  }

  /* ------------------------------ 启动 / 追加 ------------------------------ */
  function start(lang, cfg) {
    cfg = cfg || {};
    /* 知识库练习：直接进入独立答题页，不创建每日学习会话 */
    if (cfg.kbQuiz && W.Syn) {
      W.Syn.startQuiz(lang, { entryId: cfg.kbQuiz, limit: cfg.count });
      return null;
    }
    if (cfg.kbQuizSet && W.KBGen) {
      W.App.go('kb-quiz', { lang: lang, limit: cfg.count || 6 });
      return null;
    }
    var pending = S.pendingSession(lang);
    if (pending) {
      if (cfg.resume) {
        U.toast('已继续上次未完成的学习');
        W.App.go('study', { sessionId: pending.id }, { replace: true });
        return pending;
      }
      var answered = (pending.items || []).filter(function (it) { return it.submitted; }).length;
      if (answered > 0) {
        /* 不替用户做决定：继续上次，或明确结束后再开始新的 */
        var panel = W.App.sheet(
          '<div class="sheet__grip"></div>' +
          '<div class="sheet__title">还有一次没结束的学习</div>' +
          '<div class="sheet__text">上次已答 ' + answered + ' 题。可以先继续上次，也可以结束它再开始新的；结束只按已答题结算。</div>' +
          '<div class="pick__list">' +
            '<button class="pick__row" type="button" data-x="resume"><span>继续上次</span><small>保留进度</small></button>' +
            '<button class="pick__row" type="button" data-x="new"><span>结束上次，开始新的</span><small>只结算已答的题</small></button>' +
          '</div>'
        );
        if (panel) {
          panel.querySelector('[data-x="resume"]').onclick = function () {
            W.Audio.play('tap');
            W.App.closeSheet();
            W.App.go('study', { sessionId: pending.id }, { replace: true });
          };
          panel.querySelector('[data-x="new"]').onclick = function () {
            W.Audio.play('tap');
            W.App.closeSheet();
            var fin = S.finishEarly(pending.id);
            if (fin.ok) {
              var st = S.settleFormal(pending.id);
              if (st) S.commitSettlement(st.id);
            }
            start(lang, cfg);
          };
        }
        return null;
      }
      /* 尚未答题的旧会话没有可结算内容，直接清理，不打扰用户 */
      S.discardSession(pending.id);
    }
    var m = model(lang);
    var picked = pickFromModel(m, cfg);
    if (!picked.items.length) {
      U.toast('这个组合暂时没有可学的词，换一个试试');
      return null;
    }
    var res = S.startFree(lang, {
      type: cfg.type || 'mixed',
      title: cfg.title || '',
      reason: cfg.reason || '',
      count: cfg.count || picked.items.length,
      mix: cfg.mix || 'mix',
      dictId: cfg.dictId || '',
      scope: cfg.scope || '',
      difficulty: cfg.difficulty || 'normal',
      forceTypes: cfg.forceTypes || [],
      items: picked.items
    });
    if (!res.ok) {
      if (res.session) {
        W.App.go('study', { sessionId: res.session.id }, { replace: true });
        return res.session;
      }
      U.toast('暂时无法开始，请稍后再试');
      return null;
    }
    S.noteRec(lang, cfg.type || 'mixed', 'start');
    if (cfg.scope === 'topic' && cfg.dictId) S.noteInterest(lang, cfg.dictId, 1);
    W.App.go('study', { sessionId: res.session.id });
    return res.session;
  }

  function startMain(lang, count) {
    var d = deck(lang);
    if (!d.primary) {
      U.toast('当前词库暂时没有可学的词，去词书页换一本试试');
      return null;
    }
    var cfg = {};
    Object.keys(d.primary.cfg).forEach(function (k) { cfg[k] = d.primary.cfg[k]; });
    cfg.type = d.primary.type;
    cfg.title = d.primary.title;
    cfg.reason = d.primary.reason;
    cfg.resume = true;
    if (count) cfg.count = count;
    return start(lang, cfg);
  }

  function extend(lang, session, n) {
    if (!session) return { ok: false, reason: 'no-session' };
    var exclude = {};
    (session.items || []).forEach(function (it) { exclude[it.wordId] = 1; });
    var cfg = {};
    var base = session.cfg || { mix: 'review', difficulty: 'normal', forceTypes: [] };
    Object.keys(base).forEach(function (k) { cfg[k] = base[k]; });
    cfg.count = n;
    cfg.exclude = exclude;
    if (!session.cfg) cfg.mix = 'review';
    var m = model(lang);
    var picked = pickFromModel(m, cfg);
    if (!picked.items.length) return { ok: false, reason: 'empty' };
    return S.extendSession(session.id, picked.items);
  }

  /* ------------------------------ 通知候选 ------------------------------ */
  function notifCandidates(lang) {
    var m = model(lang);
    var out = [], seen = {};
    function push(w) {
      if (!w || seen[w.id]) return;
      seen[w.id] = 1;
      out.push(w);
    }
    m.byRisk.slice(0, 90).forEach(function (p) { push(wordOf(p.wordId)); });
    m.news.slice(0, 40).forEach(push);
    m.learned.forEach(function (p) { if (out.length < 140) push(wordOf(p.wordId)); });
    return out;
  }

  /* ------------------------------ 主题 ------------------------------ */
  function topics(lang) {
    var inter = (S.db().interest && S.db().interest[lang]) || {};
    return topicDicts(lang).map(function (d) {
      var a = topicAvail(lang, d.id);
      return {
        id: d.id,
        name: d.name,
        kind: d.kind,
        desc: d.desc || '',
        score: inter[d.id] || 0,
        newCount: a.new,
        reviewCount: a.review,
        total: a.total
      };
    });
  }

  function missingTopics(lang) {
    if (lang === 'ja') return ['娱乐', '文化'];
    return ['日常生活', '外贸', '旅游', '职场', '购物', '餐饮', '科技', '娱乐', '文化', '学术'];
  }

  W.Recommend = {
    MOODS: MOODS,
    moodName: moodName,
    context: context,
    model: model,
    forecast: forecast,
    deck: deck,
    main: main,
    pick: pickFromModel,
    start: start,
    startMain: startMain,
    extend: extend,
    notifCandidates: notifCandidates,
    topics: topics,
    topicDicts: topicDicts,
    preferredTopic: preferredTopic,
    missingTopics: missingTopics
  };
})(window.WF = window.WF || {});



