/* TAPIN 知识库配套出题
 * 只从已验证/已标注的知识条目生成客观题：题干可复核、答案唯一、干扰项互不相同。
 * 每道题都关联 knowledgePoint（条目 id）并保存来源、解析、难度与校验状态。
 */
(function (W) {
  'use strict';
  var S = W.Store;

  var MAX_PER_ITEM = 12;
  var MAX_TOTAL = 400;
  var POS_ZH = {
    n: '名词', v: '动词', adj: '形容词', adv: '副词', 'adj-na': '形容动词',
    'adj-i': '形容词', noun: '名词', verb: '动词', adjective: '形容词',
    adverb: '副词', preposition: '介词', conjunction: '连词', pronoun: '代词',
    interjection: '感叹词', auxiliary: '助动词', particle: '助词', '名詞': '名词', '動詞': '动词'
  };

  function db() { return S.db().kb; }
  function save() { S.save(); }
  function hash(s) { return W.KB ? W.KB.hash(s) : String(s).length; }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function rnd(seed) {
    var a = seed >>> 0;
    return function () {
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pickDistinct(pool, exclude, n, seed) {
    var seen = {};
    seen[norm(exclude)] = 1;
    var arr = [];
    pool.forEach(function (x) {
      var k = norm(typeof x === 'string' ? x : x.key);
      if (!k || seen[k]) return;
      seen[k] = 1;
      arr.push(x);
    });
    var r = rnd(seed);
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr.slice(0, n);
  }
  function shuffleOptions(options, seed) {
    var r = rnd(seed);
    var a = options.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function init() {
    var k = db();
    if (!k.questions) k.questions = {};
    return k.questions;
  }

  function items(filter) { return W.KB.items(filter); }
  function questionList(filter) {
    filter = filter || {};
    var list = Object.keys(db().questions || {}).map(function (id) { return db().questions[id]; });
    list = list.filter(function (q) {
      if (filter.lang && q.lang !== langOf(q)) return false;
      if (filter.itemId && q.itemId !== filter.itemId) return false;
      if (filter.status && q.reviewStatus !== filter.status) return false;
      return true;
    });
    list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    if (filter.limit) list = list.slice(0, filter.limit);
    return list;
  }
  function langOf(q) { return q.lang || 'ja'; }
  function question(id) { return db().questions[id] || null; }

  function sourceOf(it) {
    var p = (it.provenance || [])[0] || {};
    return {
      sourceId: p.sourceId || '', name: p.title || (W.KB_SOURCE_MAP[p.sourceId] || {}).name || '知识库',
      url: p.url || '', license: p.license || '', materialId: p.materialId || '',
      excerpt: clip(p.excerpt || '', 120)
    };
  }

  function wordPool(lang) {
    return S.wordsOfLang(lang).filter(function (w) {
      return w.senses && w.senses[0] && w.senses[0].def;
    });
  }

  function makeQ(it, type, stem, answer, options, explanation, extra) {
    if (!answer || options.length < 3) return null;
    if (options.indexOf(answer) < 0) return null;
    if (options.filter(function (o) { return o === answer; }).length !== 1) return null;
    var uniq = {};
    for (var i = 0; i < options.length; i++) {
      if (!options[i] || uniq[options[i]]) return null;
      uniq[options[i]] = 1;
    }
    var id = 'kbq-' + type + '-' + hash(it.id + '|' + stem);
    return {
      id: id, itemId: it.id, type: type, scope: 'kb',
      lang: it.lang, knowledgePoint: it.id,
      knowledgeLabel: it.payload.name || it.payload.spelling || it.payload.phrase || it.payload.title || it.id,
      stem: stem, options: options, answer: answer, explanation: explanation || '',
      difficulty: it.level || '未分级',
      origin: it.origin || 'corpus', generatedByAI: !!it.generatedByAI,
      reviewStatus: it.status === 'verified' ? 'verified' : 'ai-assisted',
      source: sourceOf(it),
      createdAt: Date.now(),
      knowledgeType: it.type
    };
  }

  /* 词汇：释义 / 词性 / 语境 / 拼写（英语） */
  function vocabQuestions(it) {
    var p = it.payload || {};
    var w = S.word(p.wordId);
    var def = p.def || (w && w.senses[0] && w.senses[0].def) || '';
    if (!w || !def) return [];
    var out = [];
    var pool = wordPool(it.lang);
    var defs = pool.map(function (x) {
      return { key: x.senses[0].def, v: x.senses[0].def };
    }).filter(function (x) { return norm(x.v) !== norm(def); });
    var wrong = pickDistinct(defs, def, 3, hash(it.id + 'def')).map(function (x) { return x.v; });
    if (wrong.length === 3) {
      out.push(makeQ(it, 'kb-meaning',
        '「' + w.spelling + '」最接近下列哪个意思？', def,
        shuffleOptions([def].concat(wrong), hash(it.id + 'def-o')),
        '释义来自词库词条（' + (w.license || '已授权词库') + '）。' + (p.excerpt ? '语料原句：' + clip(p.excerpt, 90) : ''),
        { wordId: w.id }));
    }
    var pos = POS_ZH[w.pos] || w.pos;
    if (pos) {
      var posPool = [];
      Object.keys(POS_ZH).forEach(function (k) { if (POS_ZH[k] !== pos) posPool.push(POS_ZH[k]); });
      var pWrong = pickDistinct(posPool, pos, 3, hash(it.id + 'pos'));
      out.push(makeQ(it, 'kb-pos',
        '「' + w.spelling + '」的词性是？', pos,
        shuffleOptions([pos].concat(pWrong), hash(it.id + 'pos-o')),
        '词性依据词库标注：' + w.pos, { wordId: w.id }));
    }
    if (p.excerpt && norm(p.excerpt).indexOf(norm(w.spelling)) >= 0) {
      out.push(makeQ(it, 'kb-context',
        '「' + clip(p.excerpt, 120) + '」\n句中「' + w.spelling + '」的意思是？', def,
        shuffleOptions([def].concat(wrong.length === 3 ? wrong : []), hash(it.id + 'ctx-o')),
        '结合素材上下文与词库释义判断。' + (p.excerpt ? '原句来自：' + sourceOf(it).name : ''),
        { wordId: w.id }));
    }
    if (it.lang === 'en' && p.excerpt && norm(p.excerpt).indexOf(norm(w.spelling)) >= 0 && w.spelling.length >= 3) {
      var samePos = pool.filter(function (x) {
        return x.id !== w.id && x.pos === w.pos && norm(x.spelling) !== norm(w.spelling);
      }).map(function (x) { return x.spelling; });
      var sWrong = pickDistinct(samePos, w.spelling, 3, hash(it.id + 'spell'));
      if (sWrong.length === 3) {
        var blank = p.excerpt.replace(new RegExp(w.spelling.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '____');
        out.push(makeQ(it, 'kb-spelling',
          '根据语境补全单词：\n「' + clip(blank, 130) + '」', w.spelling,
          shuffleOptions([w.spelling].concat(sWrong), hash(it.id + 'spell-o')),
          '原句来自素材，空格处应填 ' + w.spelling + '。', { wordId: w.id }));
      }
    }
    /* 近义词辨析：仅在可靠辨析条目存在时追加 */
    if (W.Syn) {
      var hit = W.Syn.forWord(w);
      if (hit) {
        var qs = W.Syn.buildQuiz(hit.entry.id, 2);
        qs.forEach(function (q) {
          out.push({
            id: 'kbq-syn-' + hash(it.id + q.id), itemId: it.id, type: 'kb-synonym',
            scope: 'kb', lang: it.lang, knowledgePoint: hit.entry.id,
            knowledgeLabel: hit.entry.head + ' 近义辨析',
            stem: q.stem, options: q.options.slice(), answer: q.answer,
            explanation: q.explanation, difficulty: q.difficulty,
            origin: 'editorial-template', generatedByAI: false,
            reviewStatus: it.status === 'verified' ? 'verified' : 'ai-assisted',
            source: q.source, createdAt: Date.now(), knowledgeType: 'synonym',
            wordId: w.id
          });
        });
      }
    }
    return out;
  }

  /* 语法：结构识别 + 含义判断 */
  function grammarQuestions(it) {
    var p = it.payload || {};
    if (!p.name || !p.meaning || !p.example) return [];
    var out = [];
    var all = it.lang === 'ja'
      ? ((W.GrammarJa && W.GrammarJa.bank) || [])
      : (W.KB_GRAMMAR_EN || []);
    var names = all.map(function (g) { return { key: g.name, v: g.name }; })
      .filter(function (x) { return norm(x.v) !== norm(p.name); });
    var nWrong = pickDistinct(names, p.name, 3, hash(it.id + 'gname'));
    if (nWrong.length === 3) {
      out.push(makeQ(it, 'kb-grammar-name',
        '「' + clip(p.example, 120) + '」\n这句话使用了哪项语法？', p.name,
        shuffleOptions([p.name].concat(nWrong.map(function (x) { return x.v; })), hash(it.id + 'gname-o')),
        '该句在素材中真实出现，匹配形式「' + p.pattern + '」。' + (p.formation ? '接续：' + p.formation : ''),
        { grammarId: p.grammarId }));
    }
    var means = all.map(function (g) { return { key: g.meaning, v: g.meaning }; })
      .filter(function (x) { return norm(x.v) !== norm(p.meaning); });
    var mWrong = pickDistinct(means, p.meaning, 3, hash(it.id + 'gmean'));
    if (mWrong.length === 3) {
      out.push(makeQ(it, 'kb-grammar-meaning',
        '「' + p.name + '」在这句话中表达什么含义？\n「' + clip(p.example, 110) + '」', p.meaning,
        shuffleOptions([p.meaning].concat(mWrong.map(function (x) { return x.v; })), hash(it.id + 'gmean-o')),
        (p.explanation || p.meaning) + (p.pitfall ? ' 易错点：' + p.pitfall : ''),
        { grammarId: p.grammarId }));
    }
    if (p.formation) {
      out.push(makeQ(it, 'kb-grammar-form',
        '「' + p.name + '」的接续方式是？', p.formation,
        shuffleOptions([p.formation].concat(
          pickDistinct(all.map(function (g) { return { key: g.formation, v: g.formation }; })
            .filter(function (x) { return x.v && norm(x.v) !== norm(p.formation); }),
            p.formation, 3, hash(it.id + 'gform')).map(function (x) { return x.v; })),
          hash(it.id + 'gform-o')),
        '接续依据语法库条目：' + p.formation, { grammarId: p.grammarId }));
    }
    return out.filter(Boolean);
  }

  /* 表达：含义选择 */
  function expressionQuestions(it) {
    var p = it.payload || {};
    if (!p.phrase || !p.meaning) return [];
    var pool = [];
    if (it.lang === 'en') {
      ((W.KB_PHRASES || [])).forEach(function (x) {
        if (x.lang === it.lang && x.meaning !== p.meaning) pool.push({ key: x.meaning, v: x.meaning });
      });
    } else {
      ((W.KB_PHRASES || [])).forEach(function (x) {
        if (x.lang === it.lang && x.meaning !== p.meaning) pool.push({ key: x.meaning, v: x.meaning });
      });
    }
    var wrong = pickDistinct(pool, p.meaning, 3, hash(it.id + 'phrase'));
    if (wrong.length < 3) return [];
    var q = makeQ(it, 'kb-expression',
      '「' + p.phrase + '」在句中的意思最接近？', p.meaning,
      shuffleOptions([p.meaning].concat(wrong.map(function (x) { return x.v; })), hash(it.id + 'phrase-o')),
      (p.usage || '') + (p.note ? ' 说明：' + p.note : ''),
      { phrase: p.phrase });
    return q ? [q] : [];
  }

  /* 阅读：词义推断 + 原文细节（均为可在摘录中核对的客观题） */
  function readingQuestions(it) {
    var p = it.payload || {};
    if (!p.excerpt || p.knowledgeOnly) return [];
    var out = [];
    var words = (p.focusWords || []).map(function (sp) {
      return S.allWords().filter(function (w) {
        return w.lang === it.lang && norm(w.spelling) === norm(sp) && w.senses && w.senses[0] && w.senses[0].def;
      })[0];
    }).filter(Boolean);
    if (!words.length) return [];
    var w = words[0];
    var def = w.senses[0].def;
    var pool = wordPool(it.lang).map(function (x) {
      return { key: x.senses[0].def, v: x.senses[0].def };
    }).filter(function (x) { return norm(x.v) !== norm(def); });
    var wrong = pickDistinct(pool, def, 3, hash(it.id + 'rdef'));
    if (wrong.length === 3) {
      out.push(makeQ(it, 'kb-reading-word',
        '阅读摘录：「' + clip(p.excerpt, 140) + '」\n文中「' + w.spelling + '」的意思是？', def,
        shuffleOptions([def].concat(wrong.map(function (x) { return x.v; })), hash(it.id + 'rdef-o')),
        '摘录来自 ' + sourceOf(it).name + '，词义依据已授权词库。', { wordId: w.id }));
    }
    var present = words.map(function (x) { return x.spelling; });
    var absent = wordPool(it.lang).filter(function (x) {
      return present.indexOf(x.spelling) < 0 && norm(p.excerpt).indexOf(norm(x.spelling)) < 0;
    }).slice(0, 30).map(function (x) { return { key: x.spelling, v: x.spelling }; });
    var aWrong = pickDistinct(absent, present[0], 3, hash(it.id + 'rdet'));
    if (aWrong.length === 3 && present[0]) {
      out.push(makeQ(it, 'kb-reading-detail',
        '根据阅读摘录，下列哪个词在原文中出现过？\n「' + clip(p.excerpt, 120) + '」', present[0],
        shuffleOptions([present[0]].concat(aWrong.map(function (x) { return x.v; })), hash(it.id + 'rdet-o')),
        '答案可在摘录原文中直接核对。', {}));
    }
    return out;
  }

  function buildFor(it) {
    if (!it || it.status !== 'verified') return [];
    var list = [];
    if (it.type === 'vocab') list = vocabQuestions(it);
    else if (it.type === 'grammar') list = grammarQuestions(it);
    else if (it.type === 'expression') list = expressionQuestions(it);
    else if (it.type === 'reading') list = readingQuestions(it);
    return list.filter(function (q) {
      return q && q.options && q.options.length >= 3 && q.options.indexOf(q.answer) >= 0;
    }).slice(0, MAX_PER_ITEM);
  }

  function prune() {
    var k = db();
    var list = Object.keys(k.questions || {}).map(function (id) { return k.questions[id]; });
    if (list.length <= MAX_TOTAL) return;
    list.sort(function (a, b) {
      var ra = a.reviewStatus === 'verified' ? 0 : 1;
      var rb = b.reviewStatus === 'verified' ? 0 : 1;
      return (rb - ra) || ((b.createdAt || 0) - (a.createdAt || 0));
    });
    var keep = list.slice(0, MAX_TOTAL);
    k.questions = {};
    keep.forEach(function (q) { k.questions[q.id] = q; });
  }

  function generateFor(itemId) {
    var it = W.KB.item(itemId);
    if (!it) return { ok: false, reason: 'missing', created: 0 };
    if (it.status !== 'verified') return { ok: false, reason: 'not-verified', created: 0 };
    var k = db();
    var qs = buildFor(it);
    var created = 0, skipped = 0;
    qs.forEach(function (q) {
      if (k.questions[q.id]) { skipped++; return; }
      k.questions[q.id] = q;
      created++;
    });
    prune();
    if (created) save();
    return { ok: true, created: created, skipped: skipped, total: qs.length };
  }

  function generateAll(lang) {
    var list = W.KB.items({ status: 'verified', lang: lang });
    var created = 0, items = 0;
    list.forEach(function (it) {
      if (it.virtual) return;
      var r = generateFor(it.id);
      if (r.created) { created += r.created; items++; }
    });
    return { created: created, items: items, scanned: list.length };
  }

  function rebuild(lang) {
    var k = db();
    var keep = {};
    Object.keys(k.questions || {}).forEach(function (id) {
      var q = k.questions[id];
      if (lang && q.lang !== lang) keep[id] = q;
    });
    k.questions = keep;
    save();
    return generateAll(lang);
  }

  function answer(questionId, choice) {
    var q = question(questionId);
    if (!q) return null;
    var correct = q.answer === choice;
    var st = db().quizStats || (db().quizStats = {});
    var t = st.total || (st.total = { attempts: 0, correct: 0 });
    t.attempts++;
    if (correct) t.correct++;
    var by = st[q.knowledgePoint] || (st[q.knowledgePoint] = { attempts: 0, correct: 0, lastAt: 0 });
    by.attempts++;
    if (correct) by.correct++;
    by.lastAt = Date.now();
    save();
    return { correct: correct, answer: q.answer, explanation: q.explanation, source: q.source };
  }

  function stats() {
    var k = db();
    var list = Object.keys(k.questions || {}).map(function (id) { return k.questions[id]; });
    var byType = {};
    list.forEach(function (q) { byType[q.type] = (byType[q.type] || 0) + 1; });
    var st = k.quizStats || {};
    var total = st.total || { attempts: 0, correct: 0 };
    return {
      total: list.length,
      verified: list.filter(function (q) { return q.reviewStatus === 'verified'; }).length,
      ai: list.filter(function (q) { return q.reviewStatus !== 'verified'; }).length,
      byType: byType,
      attempts: total.attempts || 0,
      accuracy: total.attempts ? Math.round(total.correct / total.attempts * 100) : null
    };
  }

  function quizFor(lang, opts) {
    opts = opts || {};
    if (opts.itemId) {
      var it = W.KB.item(opts.itemId);
      var direct = it && it.status === 'verified' ? buildFor(it) : [];
      if (direct.length) return direct.slice(0, opts.limit || direct.length);
    }
    if (opts.entryId && W.Syn) return W.Syn.buildQuiz(opts.entryId, opts.limit || 6);
    var pool = questionList({ lang: lang });
    if (!pool.length) pool = generateAll(lang).created ? questionList({ lang: lang }) : [];
    return pool.slice(0, opts.limit || 6);
  }

  W.KBGen = {
    init: init,
    questions: questionList,
    question: question,
    generateFor: generateFor,
    generateAll: generateAll,
    rebuild: rebuild,
    answer: answer,
    stats: stats,
    quizFor: quizFor,
    buildFor: buildFor
  };
})(window.WF = window.WF || {});
