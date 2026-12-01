/* TAPIN 近义词语境辨析
 * 数据来源：data/kb-synonyms-*.js（编辑整理，非真实语料原句）。
 * 只有结构完整、答案唯一且状态为 verified 的条目才会出现在学习界面；
 * 没有可靠近义词时 forWord() 返回 null，页面据此完全隐藏辨析区。
 */
(function (W) {
  'use strict';
  var S = W.Store;

  var cache = null;
  var cacheVer = '';

  function db() { return S.db().kb; }
  function save() { S.save(); }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* 结构校验：任一关键项缺失即视为不可用，避免半成品内容进入学习界面 */
  function valid(e) {
    if (!e || !e.id || !e.head || !e.lang) return false;
    if ((e.reviewStatus || 'verified') !== 'verified') return false;
    if (!Array.isArray(e.words) || e.words.length < 2) return false;
    var okWords = e.words.every(function (x) {
      return x && x.w && x.core && x.scene && x.register;
    });
    if (!okWords) return false;
    if (!Array.isArray(e.examples) || e.examples.length < 2) return false;
    if (!Array.isArray(e.contrasts) || !e.contrasts.length) return false;
    if (!Array.isArray(e.quiz) || !e.quiz.length) return false;
    return e.quiz.every(function (q) {
      if (!q || !q.stem || !Array.isArray(q.options) || !q.answer) return false;
      var n = q.options.filter(function (o) { return o === q.answer; }).length;
      return n === 1 && q.options.length >= 3;
    });
  }

  function all() { return (W.KB_SYNONYMS || []).slice(); }

  function init() {
    var list = all();
    var byId = {};
    var byKey = {};
    list.forEach(function (e) {
      if (!e || !e.id) return;
      byId[e.id] = e;
      (e.words || []).forEach(function (x) {
        if (!x || !x.w) return;
        var k = e.lang + '|' + norm(x.w);
        (byKey[k] = byKey[k] || []).push(e);
      });
    });
    cache = { byId: byId, byKey: byKey, list: list };
    cacheVer = String(list.length);
    return cache;
  }
  function ensure() { return cache || init(); }

  function entries(lang) {
    return ensure().list.filter(function (e) {
      return valid(e) && (!lang || e.lang === lang);
    });
  }
  function byId(id) {
    var e = ensure().byId[id];
    return e || null;
  }

  /** 当前单词在可靠辨析条目中的位置；没有则 null（页面完全隐藏该区域） */
  function forWord(word) {
    if (!word) return null;
    var k = word.lang + '|' + norm(word.spelling);
    var list = (ensure().byKey[k] || []).filter(valid);
    if (!list.length) return null;
    var e = list[0];
    var current = null;
    var others = [];
    (e.words || []).forEach(function (x) {
      if (!current && norm(x.w) === norm(word.spelling)) current = x;
      else others.push(x);
    });
    if (!current || !others.length) return null;
    return { entry: e, current: current, others: others };
  }

  function wordLink(x, lang) {
    var found = S.allWords().filter(function (w) {
      return w.lang === lang && norm(w.spelling) === norm(x.w);
    })[0];
    return {
      w: x.w, core: x.core, scene: x.scene, register: x.register,
      collocations: x.collocations || [], avoid: x.avoid || [],
      note: x.note || '', wordId: found ? found.id : null
    };
  }

  /** 供释义页渲染：当前词 + 默认 1~3 个最有价值的近义词 */
  function displayFor(word, limit) {
    var hit = forWord(word);
    if (!hit) return null;
    var n = limit || 3;
    var e = hit.entry;
    var picked = hit.others.slice(0, n);
    var ids = {};
    picked.forEach(function (x) { ids[x.w] = 1; });
    ids[hit.current.w] = 1;
    return {
      id: e.id, head: e.head, level: e.level || '', lang: e.lang,
      current: wordLink(hit.current, e.lang),
      others: picked.map(function (x) { return wordLink(x, e.lang); }),
      total: hit.others.length,
      canExpand: hit.others.length > picked.length,
      contrasts: (e.contrasts || []).filter(function (c) {
        return ids[c.a] || ids[c.b];
      }),
      examples: (e.examples || []).filter(function (x) {
        return ids[x.focus] || ids[hit.current.w];
      }).slice(0, 4),
      pitfalls: e.pitfalls || [],
      source: e.source || null
    };
  }

  function favorites() {
    var ids = db().synFav || [];
    return ids.map(byId).filter(function (e) { return e && valid(e); });
  }
  function isFav(id) { return (db().synFav || []).indexOf(id) >= 0; }
  function toggleFav(id) {
    var list = db().synFav || (db().synFav = []);
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.unshift(id);
    if (list.length > 40) list.length = 40;
    save();
    return i < 0;
  }

  function search(q) {
    q = norm(q);
    if (!q) return [];
    return entries().filter(function (e) {
      var hay = [e.head, e.level].concat((e.words || []).map(function (x) {
        return x.w + ' ' + x.core + ' ' + x.scene;
      })).join(' ');
      return norm(hay).indexOf(q) >= 0;
    });
  }

  function recommend(lang, limit) {
    var stats = db().synStats || {};
    var fav = {};
    (db().synFav || []).forEach(function (id) { fav[id] = 1; });
    return entries(lang).sort(function (a, b) {
      var fa = fav[a.id] ? -1 : 0, fb = fav[b.id] ? -1 : 0;
      if (fa !== fb) return fa - fb;
      return (stats[a.id] || 0) - (stats[b.id] || 0);
    }).slice(0, limit || 3).map(function (e) {
      return {
        id: e.id, kind: 'synonym', lang: e.lang, title: e.head,
        note: (e.words || []).map(function (x) { return x.w; }).join(' / '),
        cfg: { kbQuiz: e.id }
      };
    });
  }

  function record(entryId, correct, extra) {
    var st = db().synStats || (db().synStats = {});
    var t = st[entryId] || (st[entryId] = { views: 0, attempts: 0, correct: 0 });
    t.attempts++;
    if (correct) t.correct++;
    if (extra && extra.view) t.views++;
    save();
    return t;
  }
  function noteView(entryId) {
    var st = db().synStats || (db().synStats = {});
    var t = st[entryId] || (st[entryId] = { views: 0, attempts: 0, correct: 0 });
    t.views++;
    save();
  }

  /* 辨析题：直接使用编辑校验过的题目，答案必须唯一 */
  function buildQuiz(entryId, n) {
    var e = byId(entryId);
    if (!e || !valid(e)) return [];
    var out = [];
    (e.quiz || []).forEach(function (q, i) {
      var answerN = q.options.filter(function (o) { return o === q.answer; }).length;
      if (answerN !== 1) return;
      out.push({
        id: 'synq-' + e.id + '-' + i,
        kind: 'synonym', type: 'synonym', lang: e.lang,
        entryId: e.id,
        knowledgePoint: e.id,
        knowledgeLabel: e.head + ' 近义辨析',
        stem: q.stem,
        options: q.options.slice(),
        answer: q.answer,
        explanation: q.explanation || '',
        difficulty: e.level || '未分级',
        origin: 'editorial-template',
        generatedByAI: false,
        source: {
          name: 'TAPIN 编辑整理（非真实语料）',
          ids: (e.source && e.source.ids) || ['tapin-editorial'],
          note: (e.source && e.source.note) || ''
        },
        reviewStatus: 'verified'
      });
    });
    if (n && out.length > n) out = out.slice(0, n);
    return out;
  }

  /** 混合多组辨析题：先按条目轮转，避免一次只考同一组 */
  function buildMixed(lang, n) {
    var list = entries(lang);
    var out = [];
    var pools = list.map(function (e) { return buildQuiz(e.id); });
    var guard = 0;
    while (out.length < (n || 6) && guard < 200) {
      var moved = false;
      for (var i = 0; i < pools.length && out.length < (n || 6); i++) {
        if (pools[i].length) { out.push(pools[i].shift()); moved = true; }
      }
      if (!moved) break;
      guard++;
    }
    return out;
  }

  function startQuiz(lang, opts) {
    opts = opts || {};
    var params = { lang: lang || S.activeLang() };
    if (opts.entryId) params.entryId = opts.entryId;
    if (opts.limit) params.limit = opts.limit;
    W.App.go('syn-quiz', params);
  }

  function stats() {
    var list = entries();
    var byLang = { ja: 0, en: 0 };
    list.forEach(function (e) { byLang[e.lang] = (byLang[e.lang] || 0) + 1; });
    var words = 0;
    list.forEach(function (e) { words += (e.words || []).length; });
    return { entries: list.length, byLang: byLang, words: words, favorites: favorites().length };
  }

  W.Syn = {
    init: init,
    reset: function () { cache = null; init(); },
    entries: entries,
    byId: byId,
    valid: valid,
    forWord: forWord,
    displayFor: displayFor,
    search: search,
    stats: stats,
    favorites: favorites,
    isFav: isFav,
    toggleFav: toggleFav,
    recommend: recommend,
    record: record,
    noteView: noteView,
    buildQuiz: buildQuiz,
    buildMixed: buildMixed,
    startQuiz: startQuiz,
    clip: clip
  };
})(window.WF = window.WF || {});
