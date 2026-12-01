﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 核心数据层
 * 职责：持久化、数据模型、每日队列、会话、结算、经验/段位/成就、导入导出。
 * 所有写入都经过 save()，所有结算都带幂等保护。
 */
(function (W) {
  'use strict';

  var KEY = 'wordflow.db.v1';
  var SCHEMA = 2;
  var DAY = 86400000;

  /* ------------------------------ 工具 ------------------------------ */
  function todayKey(d) {
    var t = d ? new Date(d) : new Date();
    var m = String(t.getMonth() + 1).padStart(2, '0');
    var day = String(t.getDate()).padStart(2, '0');
    return t.getFullYear() + '-' + m + '-' + day;
  }
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function seededShuffle(arr, seed) {
    var rnd = mulberry32(seed >>> 0);
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ------------------------------ 默认库 ------------------------------ */
  function defaultSettings() {
    return {
      dailyNew: 10,
      dailyReview: 5,
      order: 'sequential',
      profile: { name: 'TAPIN 学习者' },
      questionRatio: { meaning: 30, listening: 20, cloze: 20, relation: 15, spelling: 15 },
      extraStageEnabled: true,
      animation: 'full',       // full | reduced
      backgroundFx: true,
      fontScale: 1,
      sfx: { enabled: true, volume: 0.7, combo: true, result: true, haptic: true },
      notif: {
        enabled: true, intervalMin: 60, startHour: 9, endHour: 22,
        dnd: false, pausedToday: false, pausedUntil: 0,
        consecutiveIgnore: 0, lastPushAt: 0, nextAt: 0
      },
      ai: { endpoint: '', enabled: false }
    };
  }

  /* 语言知识库初始结构：与 js/kb-core.js 的字段约定保持一致 */
  function defaultKB() {
    return {
      items: {},            // 候选/已入库知识条目
      materials: [],        // 采集素材（含来源与授权）
      sources: {},          // 来源运行状态
      questions: {},        // 自动生成题目
      tasks: {},            // 异步任务
      taskLog: [],          // 任务日志
      audit: [],            // 审计流水
      schedule: { enabled: false, hour: 3, lastRunDay: '', lastRunAt: 0 },
      synFav: [],           // 收藏的近义词组
      synStats: {},         // 近义辨析浏览统计
      quizStats: {},        // 知识库练习统计（不写每日任务）
      seq: 0
    };
  }

  function defaultDB() {
    return {
      schemaVersion: SCHEMA,
      createdAt: Date.now(),
      activeLang: 'ja',
      settings: defaultSettings(),
      exp: { ja: 0, en: 0 },
      streak: { ja: { days: 0, lastDay: null }, en: { days: 0, lastDay: null } },
      plans: {
        ja: { lang: 'ja', dictId: 'jlpt-n5', dailyNew: 10, dailyReview: 5, order: 'sequential', startDate: todayKey(), endDate: todayKey(Date.now() + 90 * 86400000), weekdays: [0, 1, 2, 3, 4, 5, 6], updatedAt: Date.now() },
        en: { lang: 'en', dictId: 'cefr-b1', dailyNew: 10, dailyReview: 5, order: 'sequential', startDate: todayKey(), endDate: todayKey(Date.now() + 90 * 86400000), weekdays: [0, 1, 2, 3, 4, 5, 6], updatedAt: Date.now() }
      },
      progress: {},            // wordId -> progress
      queues: {},              // lang -> daily queue
      sessions: {},            // sessionId -> session
      currentSession: {},      // lang -> sessionId
      settlements: {},         // settlementId -> settlement
      events: [],              // 不可变学习事件流水
      notifHistory: [],        // 通知历史
      notifStats: {},          // dayKey -> {pushed, answered, correct, words:[], timeMs}
      customWords: [],
      customDicts: [],
      grammar: {},             // grammarId -> {views, firstAt, lastAt, name, level, example}
      achievements: {},        // id -> {unlockedAt}
      expLog: [],              // {dayKey, lang, amount, source}
      meta: { questionCounter: 0 },
      /* 自由学习：当日状态、行为计数、主题兴趣、推荐反馈 */
      dailyMood: { day: '', mood: '', at: 0 },
      freeStats: { starts: 0, adds: 0, cuts: 0, pauses: 0, ends: 0 },
      interest: { ja: {}, en: {} },
      recLog: [],              // {id, action, at, day}
      prefs: { count: 0 },     // 最近一次用户自定义数量
      kb: defaultKB(),         // 语言知识库
      kbWords: []              // 知识库新增词条（持久化后启动时重新挂载）
    };
  }

  /* ------------------------------ 词库索引 ------------------------------ */
  var ALL_WORDS = [];
  var WORD_MAP = {};
  var DICT_WORDS = {};
  var EXAM_META = null;

  /* 紧凑语料展开：字段顺序与 tools/import/build_corpus.py 保持一致 */
  /* 例句中文译文：语料自带优先，缺失时读取离线批量生成的 SENT_ZH 映射 */
  function sentZh(lang, text) {
    var m = W.SENT_ZH && W.SENT_ZH[lang];
    return (m && text && m[text]) || '';
  }

  /* 辞书罗马字必须是口语实际读音：
   * 助词 は→wa、へ→e、を→o；こんにちは/こんばんは 词尾读 wa；
   * では 系列（ではない・ではありません）读 dewa。 */
  var ROMAJI_SAY = {
    'は': 'wa', 'へ': 'e', 'を': 'o',
    'では': 'dewa', 'には': 'niwa', 'とは': 'towa',
    'からは': 'karawa', 'までは': 'madewa', 'へは': 'ewa',
    'こんにちは': 'konnichiwa', 'こんばんは': 'konbanwa',
    'ではない': 'dewanai', 'ではありません': 'dewaarimasen',
    'ではなく': 'dewanaku', 'ではないか': 'dewanaika'
  };
  function fixRomaji(kana, romaji) {
    if (!romaji) return romaji;
    var k = String(kana || '').trim();
    if (ROMAJI_SAY[k]) return ROMAJI_SAY[k];
    if (k.indexOf('では') === 0) return String(romaji).replace(/^deha/, 'dewa').replace(/(\s)deha/g, '$1dewa');
    return romaji;
  }

  /* 词库中文释义清洗：MT 参考释义里常混入整段未翻译英文或英文括注，
   * 展示与选择题只保留真正的中文义项，避免出现「lively (party...)」这类选项。 */
  function cleanZh(s) {
    if (!s) return '';
    var src = String(s);
    var out = [];
    src.split(/[；;]/).forEach(function (part) {
      var x = String(part || '').trim();
      if (!x) return;
      x = x.replace(/[（(][^（）()]*[A-Za-z][^（）()]*[）)]/g, '')
        .replace(/[（(]\s*[）)]/g, '')
        .trim();
      /* 必须含有汉字：纯拉丁、纯数字年代、全角字母、符号串一律拒绝，
         否则这些参考释义会原样出现在词卡与选择题里 */
      if (!/[\u3400-\u9fff]/.test(x)) return;
      var latin = (x.match(/[A-Za-z]/g) || []).length;
      var cjk = (x.match(/[\u3400-\u9fff]/g) || []).length;
      if (latin >= 3 && cjk <= 1) return;
      if (out.indexOf(x) < 0) out.push(x);
    });
    return out.join('；');
  }

  /* 纯数字检索别名：只读取 data/dict-numeric-alias.js 的只读表，
   * 不修改词条本身，也不影响 ALL_WORDS、词书计数与计划词池。 */
  function numericAliases(lang, id) {
    var table = W.DICT_NUMERIC_ALIASES;
    return table && table[lang] ? table[lang][id] || null : null;
  }

  function expandJa(t) {
    var zh = (W.ZH_OVERRIDES || {})[t[0]] || [];
    var senses = t[6].map(function (s, i) {
      /* 人工校订的释义优先级最高，其次才是构建期写入的参考释义 */
      var defZh = zh[i] || cleanZh(s[2] || '');
      return { pos: s[0], def: defZh || s[1], defEn: s[1] || '', defZh: defZh };
    });
    var out = {
      id: t[0], lang: 'ja', spelling: t[1], normalizedSpelling: t[1],
      kana: t[2], romaji: fixRomaji(t[2], t[3] || null), ipa: null, pitch: null,
      pos: t[5], level: t[4] || '未分级', senses: senses,
      example: t[7] ? { text: t[7][0], trans: t[7][2] || sentZh('ja', t[7][0]), transEn: t[7][1] || '', source: t[7][3] || '', scene: '例句库' } : null,
      collocations: [], synonyms: [], antonyms: t[10] || [], confusables: [],
      forms: t[8] || [], readings: t[9] || [], grammar: '',
      audio: null, sourceId: 'jmdict', license: 'CC BY-SA 4.0 (JMdict / EDRDG)',
      generatedByAI: false, reviewStatus: 'reviewed', dicts: t[11] || [], zhSource: t[12] || ''
    };
    var aliases = numericAliases('ja', t[0]);
    if (aliases) out.aliases = aliases;
    return out;
  }

  function expandEn(t) {
    /* 人工校订的释义优先，其余沿用构建期写入的中文参考释义 */
    var zh = (W.ZH_OVERRIDES_EN || {})[t[0]] || [];
    var senses = t[5].map(function (s, i) {
      var defZh = zh[i] || s[1] || '';
      return { pos: s[0], def: defZh || s[2], defEn: s[2] || '', defZh: defZh };
    });
    var out = {
      id: t[0], lang: 'en', spelling: t[1], normalizedSpelling: t[1].toLowerCase(),
      kana: null, romaji: null, ipa: t[2] || null, pitch: null,
      pos: t[4], level: t[3] || '未分级', senses: senses,
      example: t[6] ? { text: t[6][0], trans: t[6][2] || sentZh('en', t[6][0]), transEn: t[6][1] || '', source: t[6][3] || '', scene: '例句库' } : null,
      collocations: [], synonyms: t[8] || [], antonyms: t[9] || [], confusables: [],
      forms: t[7] || [], readings: [], grammar: '', freq: t[10] || 0,
      senseGroups: t[12] || [],
      audio: null, sourceId: 'cefr-ecdict-ewn', license: 'CEFR-J / MIT (ECDICT) / WordNet License',
      generatedByAI: false, reviewStatus: 'reviewed', dicts: t[11] || [], zhSource: ''
    };
    var aliases = numericAliases('en', t[0]);
    if (aliases) out.aliases = aliases;
    return out;
  }

  function buildIndex() {
    var extras = W.CORPUS_EXTRAS || {};
    var known = {};
    (W.DICTS || []).forEach(function (d) { known[d.id] = 1; });
    var seen = {};
    var byKey = {};
    var byRead = {};
    ALL_WORDS = [];
    WORD_MAP = {};
    DICT_WORDS = {};
    (W.DICTS || []).forEach(function (d) { DICT_WORDS[d.id] = []; });

    function pushUnique(arr, vals) {
      (vals || []).forEach(function (v) {
        if (v && arr.indexOf(v) < 0) arr.push(v);
      });
    }

    /* 合并同一词头的信息：读音、词形、义项都不能因同形判断被丢弃 */
    function mergeDetails(hit, w) {
      hit.readings = hit.readings || [];
      pushUnique(hit.readings, [w.kana].concat(w.readings || []));
      var self = hit.readings.indexOf(hit.kana);
      if (self >= 0) hit.readings.splice(self, 1);
      hit.forms = hit.forms || [];
      pushUnique(hit.forms, w.forms);
      hit.antonyms = hit.antonyms || [];
      pushUnique(hit.antonyms, w.antonyms);
      hit.senses = hit.senses || [];
      (w.senses || []).forEach(function (s) {
        var dup = hit.senses.some(function (h) {
          return (h.defEn || h.def) === (s.defEn || s.def);
        });
        if (!dup) hit.senses.push(s);
      });
      if (!hit.example && w.example) hit.example = w.example;
      if (!hit.zhSource && w.zhSource) hit.zhSource = w.zhSource;
    }

    /* 同一 id、或“同拼写 + 同读音”的词头视为同一条词；同形异读词
       （如 上手 じょうず / うわて）保留为独立词条，读音和义项互不覆盖 */
    function add(w) {
      var spellKey = w.lang + '|' + (w.normalizedSpelling || w.spelling);
      var readKey = spellKey + '|' + (w.kana || '');
      var hit = seen[w.id] || byRead[readKey];
      if (hit) {
        /* 合并后仍保留 id 别名，专题/考试索引才能按 id 找到合并后的词条 */
        if (!WORD_MAP[w.id]) WORD_MAP[w.id] = hit;
        hit.dicts = hit.dicts || [];
        (w.dicts || []).forEach(function (did) {
          if (known[did] && hit.dicts.indexOf(did) < 0) hit.dicts.push(did);
        });
        mergeDetails(hit, w);
        return hit;
      }
      w.dicts = (w.dicts || []).filter(function (did) { return known[did]; });
      seen[w.id] = w;
      byRead[readKey] = w;
      /* 拼写索引保留首个同形词，供英语考试索引等旧逻辑按拼写定位 */
      if (!byKey[spellKey]) byKey[spellKey] = w;
      ALL_WORDS.push(w);
      WORD_MAP[w.id] = w;
      return w;
    }

    (W.JA_WORDS || []).concat(W.EN_WORDS || []).forEach(add);
    (W.JA_CORPUS || []).forEach(function (t) { add(expandJa(t)); });
    (extras.jaTopicCorpus || []).forEach(function (t) { add(expandJa(t)); });
    (W.EN_CORPUS || []).forEach(function (t) { add(expandEn(t)); });
    (extras.enExamCorpus || []).forEach(function (t) { add(expandEn(t)); });

    /* 分类索引：只追加归属，词条本体仍只有一份 */
    var jaIdx = extras.jaTopicIndex || {};
    Object.keys(jaIdx).forEach(function (wid) {
      var w = WORD_MAP[wid];
      if (!w) return;
      (jaIdx[wid] || []).forEach(function (did) {
        if (known[did] && w.dicts.indexOf(did) < 0) w.dicts.push(did);
      });
    });
    var enIdx = extras.enExamIndex || {};
    Object.keys(enIdx).forEach(function (spell) {
      var w = byKey['en|' + spell];
      if (!w) return;
      (enIdx[spell] || []).forEach(function (did) {
        if (known[did] && w.dicts.indexOf(did) < 0) w.dicts.push(did);
      });
    });

    /* JLPT 考试语料（构建期真实抽取产物）：
       1) 审核通过的缺失词进入日语通用词库（ja-unrated），复用 id 与学习进度；
       2) 已存在词条不复制、不改写，只在词条上挂考试关联（等级/题型/角色/来源）。
       词条原文与题目原文不入库，考试统计只表示已采集资料中的出现情况。 */
    var exam = W.JLPT_EXAM;
    if (exam) {
      (exam.newWords || []).forEach(function (nw) {
        var senses = (nw.senses || []).map(function (s) {
          return { pos: s.pos, def: s.def_zh || s.def_en || s.gloss || '', defEn: s.def_en || '', defZh: s.def_zh || '' };
        });
        add({
          id: nw.id, lang: 'ja', spelling: nw.spelling, normalizedSpelling: nw.spelling,
          kana: nw.kana, romaji: fixRomaji(nw.kana, nw.romaji || null), ipa: null, pitch: null,
          pos: nw.pos, level: nw.level || '未分级', levelSource: 'exam-context',
          senses: senses, example: null, collocations: [], synonyms: [], antonyms: [], confusables: [],
          forms: [], readings: [], grammar: '', audio: null,
          sourceId: 'jlpt-official-samples',
          license: nw.license || 'CC BY-SA 4.0 (JMdict) / MIT (ECDICT)',
          generatedByAI: false, reviewStatus: nw.reviewStatus || 'auto-imported',
          dicts: ['ja-unrated'], zhSource: 'JMdict 3.6.2 + ECDICT',
          examConfidence: nw.confidence || 'B'
        });
      });
      var links = exam.index || {};
      Object.keys(links).forEach(function (wid) {
        var w = WORD_MAP[wid];
        if (!w) return;
        var t = links[wid] || [];
        var rc = t[2] || [];
        w.exam = {
          levels: t[0] || [],
          types: t[1] || [],
          roles: { stem: rc[0] || 0, option: rc[1] || 0, answer: rc[2] || 0 },
          count: t[3] || 0,
          questions: t[4] || 0,
          materials: (t[5] || []).map(function (i) { return (exam.materials[i] || {}).id; }).filter(Boolean)
        };
      });
      EXAM_META = exam;
    }

    /* 同拼写同读音的词条会合并，语料 id 与最终词条 id 可能不同；
       合并完成后按最终 id 与义项序号再补一次人工释义，只填空缺不覆盖 */
    ALL_WORDS.forEach(function (w) {
      var ov = (W.ZH_OVERRIDES && W.ZH_OVERRIDES[w.id]) || (W.ZH_OVERRIDES_EN && W.ZH_OVERRIDES_EN[w.id]);
      if (!ov) return;
      (w.senses || []).forEach(function (s, i) {
        if (!ov[i] || /[\u3400-\u9fff]/.test(s.defZh || '')) return;
        s.defZh = ov[i];
        if (!/[\u3400-\u9fff]/.test(s.def || '')) s.def = ov[i];
      });
    });

    ALL_WORDS.forEach(function (w) {
      w.dicts.forEach(function (did) {
        if (!DICT_WORDS[did]) DICT_WORDS[did] = [];
        DICT_WORDS[did].push(w);
      });
    });
    /* 专项辞书：通用词库未收录的专属词优先，让词表首屏呈现该分类特有词汇；
       考试辞书再按词性/CEFR 等级/词频排序，专题辞书保持导入顺序 */
    var LV_RANK = { C2: 1, C1: 2, B2: 3, B1: 4, A2: 5, A1: 6 };
    var DICT_KIND = {};
    (W.DICTS || []).forEach(function (d) { DICT_KIND[d.id] = d.kind; });
    function inGeneral(w) {
      return (w.dicts || []).some(function (did) {
        return DICT_KIND[did] === '分级' || DICT_KIND[did] === '未分级';
      });
    }
    (W.DICTS || []).forEach(function (d) {
      if ((d.kind !== '考试' && d.kind !== '专题') || !DICT_WORDS[d.id]) return;
      var isExam = d.kind === '考试';
      DICT_WORDS[d.id].sort(function (a, b) {
        var ea = inGeneral(a) ? 1 : 0, eb = inGeneral(b) ? 1 : 0;
        if (ea !== eb) return ea - eb;
        if (!isExam) return 0;
        var ia = a.pos === 'interjection' ? 1 : 0, ib = b.pos === 'interjection' ? 1 : 0;
        if (ia !== ib) return ia - ib;
        var ra = LV_RANK[a.level]; if (ra === undefined) ra = 0;
        var rb = LV_RANK[b.level]; if (rb === undefined) rb = 0;
        if (ra !== rb) return ra - rb;
        var fa = a.freq || 0, fb = b.freq || 0;
        if (!!fa !== !!fb) return fa ? -1 : 1;
        if (fa && fb && fa !== fb) return fa - fb;
        return a.spelling < b.spelling ? -1 : a.spelling > b.spelling ? 1 : 0;
      });
    });
    if (W.Questions && W.Questions.resetNearCache) W.Questions.resetNearCache();
  }

  /** 把持久化的个人词条重新挂回内存索引（启动 / 导入 / 重置后调用） */
  function indexCustomWords() {
    var list = (db && db.customWords) || [];
    if (!DICT_WORDS['user-custom']) DICT_WORDS['user-custom'] = [];
    list.forEach(function (w) {
      if (!WORD_MAP[w.id]) {
        WORD_MAP[w.id] = w;
        ALL_WORDS.push(w);
      }
      if (DICT_WORDS['user-custom'].indexOf(w) < 0) DICT_WORDS['user-custom'].push(w);
    });
  }

  /** 把知识库新增词条重新挂回内存索引（启动 / 导入 / 重置后调用） */
  function indexKbWords() {
    var list = (db && db.kbWords) || [];
    list.forEach(function (stored) {
      var w = WORD_MAP[stored.id];
      if (!w) {
        w = stored;
        WORD_MAP[w.id] = w;
        ALL_WORDS.push(w);
      }
      (w.dicts || []).forEach(function (did) {
        if (!DICT_WORDS[did]) DICT_WORDS[did] = [];
        if (DICT_WORDS[did].indexOf(w) < 0) DICT_WORDS[did].push(w);
      });
    });
  }

  /* ------------------------------ 迁移 ------------------------------ */
  function migrate(db) {
    if (!db) return defaultDB();
    if (!db.grammar) db.grammar = {};
    /* 辞书换代：旧计划指向已下架的辞书 id 时回退到默认辞书，学习进度不受影响 */
    var valid = {};
    (W.DICTS || []).forEach(function (d) { valid[d.id] = 1; });
    ['ja', 'en'].forEach(function (lang) {
      var p = db.plans && db.plans[lang];
      if (!p) return;
      if (!valid[p.dictId]) p.dictId = lang === 'ja' ? 'jlpt-n5' : 'cefr-b1';
    });
    if (db.schemaVersion === SCHEMA) return ensureKb(ensureFree(db));
    // v0 -> v2：补齐缺失字段
    var base = defaultDB();
    Object.keys(base).forEach(function (k) {
      if (db[k] === undefined) db[k] = base[k];
    });
    db.settings = Object.assign(defaultSettings(), db.settings || {});
    db.settings.profile = Object.assign({ name: 'TAPIN 学习者' }, db.settings.profile || {});
    db.settings.notif = Object.assign(defaultSettings().notif, db.settings.notif || {});
    db.settings.sfx = Object.assign(defaultSettings().sfx, db.settings.sfx || {});
    db.schemaVersion = SCHEMA;
    return ensureKb(ensureFree(db));
  }

  /* 自由学习相关字段：无论 schema 版本都补齐，避免旧数据缺少计数器 */
  function ensureFree(db) {
    if (!db.dailyMood) db.dailyMood = { day: '', mood: '', at: 0 };
    if (!db.freeStats) db.freeStats = { starts: 0, adds: 0, cuts: 0, pauses: 0, ends: 0 };
    ['starts', 'adds', 'cuts', 'pauses', 'ends'].forEach(function (k) {
      if (typeof db.freeStats[k] !== 'number') db.freeStats[k] = 0;
    });
    if (!db.interest) db.interest = { ja: {}, en: {} };
    if (!db.interest.ja) db.interest.ja = {};
    if (!db.interest.en) db.interest.en = {};
    if (!Array.isArray(db.recLog)) db.recLog = [];
    if (!db.prefs) db.prefs = { count: 0 };
    return db;
  }

  /* 知识库字段：旧数据没有 kb 时补齐，结构损坏时重建，但不动学习进度 */
  function ensureKb(db) {
    var base = defaultKB();
    if (!db.kb || typeof db.kb !== 'object') db.kb = base;
    Object.keys(base).forEach(function (k) {
      if (db.kb[k] === undefined) db.kb[k] = base[k];
    });
    if (!db.kb.items || typeof db.kb.items !== 'object') db.kb.items = {};
    if (!Array.isArray(db.kb.materials)) db.kb.materials = [];
    if (!db.kb.sources || typeof db.kb.sources !== 'object') db.kb.sources = {};
    if (!db.kb.questions || typeof db.kb.questions !== 'object') db.kb.questions = {};
    if (!db.kb.tasks || typeof db.kb.tasks !== 'object') db.kb.tasks = {};
    if (!Array.isArray(db.kb.taskLog)) db.kb.taskLog = [];
    if (!Array.isArray(db.kb.audit)) db.kb.audit = [];
    if (!Array.isArray(db.kb.synFav)) db.kb.synFav = [];
    if (!Array.isArray(db.kbWords)) db.kbWords = [];
    return db;
  }

  /* ------------------------------ 持久化 ------------------------------ */
  var db = null;
  var memoryOnly = false;
  var saveTimer = null;

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) db = migrate(JSON.parse(raw));
      else db = defaultDB();
    } catch (e) {
      console.warn('[TAPIN] localStorage 不可用，转入内存模式', e);
      memoryOnly = true;
      db = defaultDB();
    }
    return db;
  }
  function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (memoryOnly || !db) return;
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { console.warn('[TAPIN] 保存失败', e); }
  }
  function save(immediate) {
    if (memoryOnly) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (immediate) { flush(); return; }
    saveTimer = setTimeout(flush, 120);
  }

  /* ------------------------------ 进度 ------------------------------ */
  function newProgress(wordId) {
    var w = WORD_MAP[wordId];
    return {
      wordId: wordId,
      lang: w ? w.lang : 'ja',
      state: 'new',          // new | learning | mastered
      mastery: 0,
      formalAttempts: 0,
      formalCorrect: 0,
      formalWrong: 0,
      notifAttempts: 0,
      notifCorrect: 0,
      notifWrong: 0,
      streak: 0,
      lastStudiedAt: 0,
      lastReviewedAt: 0,
      firstLearnedAt: 0,
      subjective: 0,         // 0 未评 | 1 不会 | 2 有印象 | 3 基本认识 | 4 熟练使用
      starred: false,
      hidden: false,
      hiddenAt: 0,
      wrongTypes: {},
      dueAt: 0,
      avgMs: 0
    };
  }

  function prog(wordId) {
    if (!db.progress[wordId]) db.progress[wordId] = newProgress(wordId);
    return db.progress[wordId];
  }

  /** 只读进度：不创建进度记录（大词库统计/列表必须用这个） */
  function progOrNull(wordId) {
    return (db && db.progress[wordId]) || null;
  }

  function progressOfLang(lang) {
    return Object.keys(db.progress)
      .map(function (id) { return db.progress[id]; })
      .filter(function (p) { return p.lang === lang; });
  }

  /* ------------------------------ 词库查询 ------------------------------ */
  function wordsOfDict(dictId) { return (DICT_WORDS[dictId] || []).slice(); }
  function wordsOfLang(lang) {
    return ALL_WORDS.filter(function (w) { return w.lang === lang; });
  }
  function allWords() { return ALL_WORDS.slice(); }
  function word(id) { return WORD_MAP[id] || null; }
  function dict(id) {
    return (W.DICTS || []).filter(function (d) { return d.id === id; })[0] || null;
  }
  function dictStats(dictId) {
    var ws = DICT_WORDS[dictId] || [];
    var total = 0, learned = 0, mastered = 0;
    for (var i = 0; i < ws.length; i++) {
      var p = db.progress[ws[i].id];
      if (p && p.hidden) continue;
      total++;
      if (!p) continue;
      if (p.state === 'learning' || p.state === 'mastered') learned++;
      if (p.state === 'mastered') mastered++;
    }
    return {
      total: total,
      learned: learned,
      unlearned: total - learned,
      mastered: mastered,
      rate: total ? Math.round(mastered / total * 100) : 0
    };
  }

  /* ------------------------------ 经验 / 段位 / 连续天数 ------------------------------ */
  var RANKS = [
    { min: 0, name: '见习', color: 'dim' },
    { min: 200, name: '初心者', color: 'cyan' },
    { min: 600, name: '进阶', color: 'violet' },
    { min: 1400, name: '熟练', color: 'pink' },
    { min: 2800, name: '能手', color: 'violet' },
    { min: 5200, name: '达人', color: 'pink' },
    { min: 9000, name: '师匠', color: 'cyan' }
  ];
  function rankOf(lang) {
    var e = db.exp[lang] || 0;
    var r = RANKS[0], next = null;
    for (var i = 0; i < RANKS.length; i++) {
      if (e >= RANKS[i].min) { r = RANKS[i]; next = RANKS[i + 1] || null; }
    }
    var span = next ? next.min - r.min : 1;
    var into = next ? e - r.min : 1;
    return { name: r.name, color: r.color, exp: e, nextAt: next ? next.min : null, pct: next ? clamp(into / span, 0, 1) : 1 };
  }

  function addExp(lang, amount, source) {
    if (!amount) return 0;
    db.exp[lang] = (db.exp[lang] || 0) + amount;
    db.expLog.push({ dayKey: todayKey(), lang: lang, amount: amount, source: source, at: Date.now() });
    if (db.expLog.length > 3000) db.expLog = db.expLog.slice(-2500);
    return amount;
  }

  function notifExpToday(lang) {
    var dk = todayKey();
    return db.expLog.filter(function (l) {
      return l.dayKey === dk && l.lang === lang && l.source === 'notification';
    }).reduce(function (s, l) { return s + l.amount; }, 0);
  }

  function touchStreak(lang) {
    var s = db.streak[lang] || (db.streak[lang] = { days: 0, lastDay: null });
    var dk = todayKey();
    if (s.lastDay === dk) return s.days;
    var y = todayKey(Date.now() - DAY);
    if (s.lastDay === y) s.days += 1;
    else s.days = 1;
    s.lastDay = dk;
    return s.days;
  }

  /* ------------------------------ 每日队列 ------------------------------ */
  function orderWords(list, order, seed, dictId) {
    if (order === 'random') return seededShuffle(list, seed);
    return list.slice();
  }

  function buildQueue(lang, force) {
    var plan = db.plans[lang];
    if (!plan) return null;
    var dk = todayKey();
    var existing = db.queues[lang];
    var activeId = db.currentSession[lang];
    var active = activeId && db.sessions[activeId] && !db.sessions[activeId].finishedAt;
    if (active && !force) return existing;           // 会话进行中不重建
    if (active && force) { existing = existing || {}; existing.stale = true; return existing; }
    if (!force && existing && existing.date === dk && existing.dictId === plan.dictId && !existing.stale) return existing;

    var dictWords = wordsOfDict(plan.dictId).filter(function (w) {
      var p = db.progress[w.id];
      return !(p && p.hidden);
    });
    var seen = {};
    var news = dictWords.filter(function (w) {
      if (seen[w.id]) return false;
      seen[w.id] = 1;
      var p = db.progress[w.id];
      return !p || p.state === 'new';
    });
    var seed = dk.split('-').join('') * 1 + (lang === 'en' ? 7 : 0);
    if (plan.order === 'random') news = seededShuffle(news, seed);
    news = news.slice(0, Math.max(0, plan.dailyNew));

    var pool = progressOfLang(lang).filter(function (p) {
      return !p.hidden && p.state !== 'new' && WORD_MAP[p.wordId];
    });
    var ranked = pool.map(function (p) {
      return { p: p, s: W.SRS ? W.SRS.reviewWeight(p, WORD_MAP[p.wordId]) : 0 };
    }).sort(function (a, b) { return b.s - a.s; })
      .slice(0, Math.max(0, plan.dailyReview))
      .map(function (x) { return x.p.wordId; });

    var items = news.map(function (w) { return { wordId: w.id, kind: 'new' }; })
      .concat(ranked.map(function (id) { return { wordId: id, kind: 'review' }; }));

    var queue = {
      date: dk,
      lang: lang,
      dictId: plan.dictId,
      order: plan.order,
      seed: seed,
      items: items,
      cursor: 0,
      createdAt: Date.now()
    };
    db.queues[lang] = queue;
    return queue;
  }

  function queueOf(lang) {
    var dk = todayKey();
    var q = db.queues[lang];
    if (!q || q.date !== dk) return buildQueue(lang);
    return q;
  }

  /* ------------------------------ 会话 ------------------------------ */
  function makeQuestion(wordObj, lang, index, sessionId, kind, forceTypes) {
    var pool = wordsOfLang(wordObj.lang);
    var q = W.Questions.build(wordObj, pool, {
      index: index, sessionId: sessionId, db: db,
      kind: kind === 'review' ? 'review' : 'new',
      forceTypes: forceTypes && forceTypes.length ? forceTypes : null
    });
    return q;
  }

  function startSession(lang) {
    var curId = db.currentSession[lang];
    if (curId && db.sessions[curId] && !db.sessions[curId].finishedAt) {
      return db.sessions[curId];
    }
    var queue = queueOf(lang);
    if (!queue) return null;
    var rest = queue.items.slice(queue.cursor);
    if (!rest.length) return null;

    var sessionId = uid('sess');
    var queueOffset = queue.cursor;
    var items = rest.map(function (it, i) {
      var w = WORD_MAP[it.wordId];
      var q = makeQuestion(w, lang, queue.cursor + i, sessionId, it.kind);
      return {
        wordId: it.wordId,
        kind: it.kind,
        question: q,
        answered: false,
        correct: null,
        hintUsed: false,
        skipped: false,
        choiceId: null,
        submitted: false,
        timeMs: 0,
        answeredAt: 0
      };
    });

    var session = {
      id: sessionId,
      lang: lang,
      kind: 'formal',
      date: todayKey(),
      dictId: queue.dictId,
      queueOffset: queueOffset,
      items: items,
      startAt: Date.now(),
      finishedAt: 0,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      wrongCount: 0,
      skipCount: 0,
      hintCount: 0,
      settlementId: null,
      exposed: {}          // 通知栏接触记录
    };
    db.sessions[sessionId] = session;
    db.currentSession[lang] = sessionId;
    save();
    return session;
  }

  function session(id) { return db.sessions[id] || null; }

  /** 复习计划：首次进入必须选择，之后持久化直接进入 */
  function reviewConfig(lang) {
    db.reviewCfg = db.reviewCfg || {};
    var c = db.reviewCfg[lang];
    if (!c || !c.chosen) return { chosen: false, range: 'due', order: 'weak' };
    return c;
  }

  function setReviewConfig(lang, cfg) {
    db.reviewCfg = db.reviewCfg || {};
    db.reviewCfg[lang] = {
      chosen: true,
      range: (cfg && cfg.range) || 'due',
      order: (cfg && cfg.order) || 'weak'
    };
    save();
  }

  /** 独立复习会话：候选来自当前语言全部已学单词，不占用正式队列游标 */
  function startReview(lang, mode, order, limit) {
    var curId = db.currentSession[lang];
    var cur = curId && db.sessions[curId];
    if (cur && !cur.finishedAt) return { ok: false, reason: 'active', session: cur };

    var now = Date.now();
    var learned = progressOfLang(lang).filter(function (p) {
      return !p.hidden && p.state !== 'new' && WORD_MAP[p.wordId];
    });
    var list;
    if (mode === 'starred') list = learned.filter(function (p) { return p.starred; });
    else if (mode === 'wrong') list = learned.filter(function (p) { return (p.formalWrong || 0) > 0; });
    else if (mode === 'due') list = learned.filter(function (p) { return !p.dueAt || p.dueAt <= now; });
    else if (mode === 'all') list = learned.slice();
    else if (mode === 'random') {
      list = learned.slice().sort(function () { return Math.random() - 0.5; });
    } else {
      list = learned.slice().sort(function (a, b) {
        var wa = W.SRS ? W.SRS.reviewWeight(a, WORD_MAP[a.wordId]) : 0;
        var wb = W.SRS ? W.SRS.reviewWeight(b, WORD_MAP[b.wordId]) : 0;
        return wb - wa;
      });
    }
    if (order === 'random') {
      list = list.slice().sort(function () { return Math.random() - 0.5; });
    } else if (order === 'weak') {
      list = list.slice().sort(function (a, b) {
        var wa = W.SRS ? W.SRS.reviewWeight(a, WORD_MAP[a.wordId]) : 0;
        var wb = W.SRS ? W.SRS.reviewWeight(b, WORD_MAP[b.wordId]) : 0;
        return wb - wa;
      });
    }
    var limit = Math.max(1, Math.min(40, limit || (db.plans[lang] && db.plans[lang].dailyReview) || 5));
    var picks = list.slice(0, limit);
    if (!picks.length) return { ok: false, reason: 'empty' };

    var sessionId = uid('rev');
    var items = picks.map(function (p, i) {
      return {
        wordId: p.wordId,
        kind: 'review',
        question: makeQuestion(WORD_MAP[p.wordId], lang, i, sessionId, 'review'),
        answered: false,
        correct: null,
        hintUsed: false,
        skipped: false,
        choiceId: null,
        submitted: false,
        timeMs: 0,
        answeredAt: 0
      };
    }).filter(function (it) { return !!it.question; });
    if (!items.length) return { ok: false, reason: 'no-question' };

    var s = {
      id: sessionId,
      lang: lang,
      kind: 'review',
      mode: mode || 'smart',
      date: todayKey(),
      dictId: db.plans[lang].dictId,
      queueOffset: 0,
      freeQueue: true,
      items: items,
      startAt: Date.now(),
      finishedAt: 0,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      wrongCount: 0,
      skipCount: 0,
      hintCount: 0,
      settlementId: null,
      exposed: {}
    };
    db.sessions[sessionId] = s;
    db.currentSession[lang] = sessionId;
    save();
    return { ok: true, session: s };
  }

  /* ------------------------------ 自由学习会话 ------------------------------ */
  /* 自由学习没有固定任务：数量、组成、难度全部来自用户当下选择 */
  function toItems(lang, sessionId, picks, forceTypes, offset) {
    var out = [], seen = {};
    (picks || []).forEach(function (it) {
      var wid = it && it.wordId;
      if (!wid || seen[wid]) return;
      var w = WORD_MAP[wid];
      if (!w) return;
      var q = makeQuestion(w, lang, offset + out.length, sessionId, it.kind === 'review' ? 'review' : 'new', forceTypes);
      if (!q) return;
      seen[wid] = 1;
      out.push({
        wordId: wid,
        kind: it.kind === 'review' ? 'review' : 'new',
        question: q,
        answered: false,
        correct: null,
        hintUsed: false,
        skipped: false,
        choiceId: null,
        submitted: false,
        timeMs: 0,
        answeredAt: 0
      });
    });
    return out;
  }

  function startFree(lang, cfg) {
    cfg = cfg || {};
    var curId = db.currentSession[lang];
    var cur = curId && db.sessions[curId];
    if (cur && !cur.finishedAt) return { ok: false, reason: 'active', session: cur };

    var sessionId = uid('free');
    var forceTypes = cfg.forceTypes || [];
    var items = toItems(lang, sessionId, cfg.items, forceTypes, 0);
    if (!items.length) return { ok: false, reason: 'empty' };

    var planObj = plan(lang);
    var s = {
      id: sessionId,
      lang: lang,
      kind: 'free',
      type: cfg.type || 'mixed',
      title: cfg.title || '',
      reason: cfg.reason || '',
      mood: (dailyMood().mood || ''),
      date: todayKey(),
      dictId: cfg.dictId || planObj.dictId,
      queueOffset: 0,
      freeQueue: true,
      cfg: {
        mix: cfg.mix || 'mix',
        forceTypes: forceTypes.slice(),
        difficulty: cfg.difficulty || 'normal',
        dictId: cfg.dictId || planObj.dictId,
        scope: cfg.scope || '',
        ratio: cfg.ratio || null
      },
      items: items,
      plannedCount: items.length,
      startAt: Date.now(),
      finishedAt: 0,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      wrongCount: 0,
      skipCount: 0,
      hintCount: 0,
      settlementId: null,
      exposed: {}
    };
    db.sessions[sessionId] = s;
    db.currentSession[lang] = sessionId;
    db.freeStats.starts++;
    if (cfg.count) db.prefs.count = cfg.count;
    save();
    return { ok: true, session: s };
  }

  /** 学习过程中追加数量（新题追加在末尾，已答题不受影响） */
  function extendSession(sessionId, picks) {
    var s = db.sessions[sessionId];
    if (!s) return { ok: false, reason: 'no-session' };
    if (s.finishedAt) return { ok: false, reason: 'finished' };
    var cfg = s.cfg || {};
    var forceTypes = cfg.forceTypes || [];
    var exist = {};
    s.items.forEach(function (it) { exist[it.wordId] = 1; });
    var fresh = (picks || []).filter(function (it) { return it && !exist[it.wordId]; });
    var items = toItems(s.lang, sessionId, fresh, forceTypes, s.items.length);
    if (!items.length) return { ok: false, reason: 'empty' };
    s.items = s.items.concat(items);
    s.plannedCount = s.items.length;
    db.freeStats.adds++;
    save(true);
    return { ok: true, session: s, added: items.length };
  }

  /** 学习过程中减少数量：只移除末尾未作答的题，已答题永远保留 */
  function trimSession(sessionId, n) {
    var s = db.sessions[sessionId];
    if (!s) return { ok: false, reason: 'no-session' };
    if (s.finishedAt) return { ok: false, reason: 'finished' };
    var lastSubmitted = -1;
    s.items.forEach(function (it, i) { if (it.submitted) lastSubmitted = i; });
    var removable = s.items.length - lastSubmitted - 2; /* 至少保留当前一题 */
    if (removable <= 0) return { ok: false, reason: 'last', removed: 0, session: s };
    var count = Math.min(Math.max(1, n || 1), removable);
    s.items.splice(s.items.length - count, count);
    s.plannedCount = s.items.length;
    db.freeStats.cuts++;
    save(true);
    return { ok: true, removed: count, session: s };
  }

  /** 提前结束：未答项不计入完成度，结算按实际参与量，避免少学拉低评级 */
  function finishEarly(sessionId) {
    var s = db.sessions[sessionId];
    if (!s) return { ok: false, reason: 'no-session' };
    if (s.finishedAt) return { ok: true, session: s, already: true };
    var answered = s.items.filter(function (it) { return it.submitted; }).length;
    if (!answered) return { ok: false, reason: 'empty' };
    s.items = s.items.filter(function (it) { return it.submitted; });
    s.endedEarly = true;
    s.finishedAt = Date.now();
    s.combo = 0;
    db.freeStats.ends++;
    save(true);
    return { ok: true, session: s, answered: answered };
  }

  /** 未完成/待结算会话：用于首页“继续上次”与学习入口恢复 */
  function pendingSession(lang) {
    var id = db.currentSession[lang];
    var s = id && db.sessions[id];
    if (!s) return null;
    if (s.settlementId) {
      db.currentSession[lang] = null;
      save();
      return null;
    }
    return s;
  }

  /** 放弃一次尚未答题的会话（用户改选其他学习方式时清理，不产生结算） */
  function discardSession(sessionId) {
    var s = db.sessions[sessionId];
    if (!s) return false;
    var answered = (s.items || []).some(function (it) { return it.submitted; });
    if (answered) return false;
    delete db.sessions[sessionId];
    Object.keys(db.currentSession || {}).forEach(function (k) {
      if (db.currentSession[k] === sessionId) db.currentSession[k] = null;
    });
    save(true);
    return true;
  }

  function pauseSession(sessionId) {
    if (!db.sessions[sessionId]) return false;
    db.freeStats.pauses++;
    save();
    return true;
  }

  /* ------------------------------ 当日状态与偏好 ------------------------------ */
  function dailyMood() {
    var dk = todayKey();
    if (!db.dailyMood || db.dailyMood.day !== dk) return { day: dk, mood: '', at: 0 };
    return db.dailyMood;
  }

  function setDailyMood(mood) {
    db.dailyMood = { day: todayKey(), mood: mood || '', at: Date.now() };
    save();
    return db.dailyMood;
  }

  function noteInterest(lang, topicId, delta) {
    if (!topicId) return;
    db.interest[lang] = db.interest[lang] || {};
    var v = (db.interest[lang][topicId] || 0) + (delta || 1);
    db.interest[lang][topicId] = clamp(v, -20, 40);
    save();
  }

  function noteRec(lang, recId, action) {
    db.recLog.push({ id: recId, type: action, at: Date.now(), day: todayKey(), lang: lang });
    if (db.recLog.length > 300) db.recLog = db.recLog.slice(-240);
    save();
  }

  function learningDays(lang) {
    var seen = {}, n = 0;
    (db.events || []).forEach(function (e) {
      if (e.lang !== lang || e.skipped) return;
      var k = todayKey(e.at);
      if (!seen[k]) { seen[k] = 1; n++; }
    });
    Object.keys(db.sessions || {}).forEach(function (id) {
      var s = db.sessions[id];
      if (!s || s.lang !== lang || !s.finishedAt) return;
      var answered = (s.items || []).some(function (it) { return it.submitted; });
      if (!answered) return;
      var k = s.date || todayKey(s.startAt);
      if (!seen[k]) { seen[k] = 1; n++; }
    });
    return n;
  }

  function todayLearned(lang) {
    var dk = todayKey(), seen = {}, fresh = {}, answered = 0, correct = 0;
    (db.events || []).forEach(function (e) {
      if (e.lang !== lang || e.skipped) return;
      if (todayKey(e.at) !== dk) return;
      answered++;
      if (e.correct) correct++;
      seen[e.wordId] = 1;
      if (e.sessionKind === 'new') fresh[e.wordId] = 1;
    });
    return {
      day: dk,
      answered: answered,
      correct: correct,
      words: Object.keys(seen).length,
      newWords: Object.keys(fresh).length
    };
  }

  function recordAnswer(sessionId, index, payload) {
    var s = db.sessions[sessionId];
    if (!s) return { ok: false, reason: 'no-session' };
    var item = s.items[index];
    if (!item) return { ok: false, reason: 'no-item' };
    if (item.submitted) return { ok: false, reason: 'duplicate', item: item };

    var correct = !!payload.correct;
    item.submitted = true;
    item.answered = !payload.skipped;
    item.skipped = !!payload.skipped;
    item.correct = payload.skipped ? null : correct;
    item.choiceId = payload.choiceId || null;
    item.hintUsed = !!payload.hintUsed;
    item.timeMs = payload.timeMs || 0;
    item.answeredAt = Date.now();

    if (payload.skipped) {
      s.skipCount++;
      s.combo = 0;
    } else if (correct) {
      s.correctCount++;
      s.combo++;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
    } else {
      s.wrongCount++;
      s.combo = 0;
    }
    if (payload.hintUsed) s.hintCount++;

    // 不可变学习事件
    var ev = {
      id: uid('ev'),
      eventId: 'ev-' + sessionId + '-' + index,
      sessionId: sessionId,
      questionId: item.question.id,
      wordId: item.wordId,
      lang: s.lang,
      type: item.question.type,
      typeLabel: item.question.typeLabel,
      answer: payload.choiceId || payload.text || null,
      correctAnswer: item.question.answerId,
      correct: payload.skipped ? null : correct,
      hintUsed: !!payload.hintUsed,
      skipped: !!payload.skipped,
      ms: item.timeMs,
      at: Date.now(),
      source: s.kind === 'review' ? 'app_review' : 'app_formal',
      sessionKind: item.kind
    };
    db.events.push(ev);
    if (db.events.length > 4000) db.events = db.events.slice(-3000);

    // 更新用户进度（正式学习证据）
    var p = prog(item.wordId);
    if (!p.hidden) {
      p.formalAttempts++;
      if (payload.skipped) {
        // 跳过不计入正确/错误，但仍留下接触记录
      } else if (correct) {
        p.formalCorrect++;
        p.streak = (p.streak || 0) + 1;
        if (item.hintUsed) p.mastery = clamp(p.mastery + 4, 0, 100);
        else p.mastery = clamp(p.mastery + (item.kind === 'new' ? 18 : 10), 0, 100);
      } else {
        p.formalWrong++;
        p.streak = 0;
        p.mastery = clamp(p.mastery - 8, 0, 100);
        var t = item.question.type;
        p.wrongTypes[t] = (p.wrongTypes[t] || 0) + 1;
      }
      p.lastStudiedAt = Date.now();
      if (item.kind === 'review') p.lastReviewedAt = Date.now();
      if (!p.firstLearnedAt && (p.state !== 'new' || correct && !payload.skipped)) p.firstLearnedAt = Date.now();
      if (p.state === 'new' && (correct || p.formalAttempts >= 1) && !payload.skipped) p.state = 'learning';
      if (p.mastery >= 85 && p.streak >= 2) p.state = 'mastered';
      if (p.avgMs) p.avgMs = Math.round(p.avgMs * 0.8 + item.timeMs * 0.2);
      else p.avgMs = item.timeMs;
      if (W.SRS) W.SRS.schedule(p, WORD_MAP[item.wordId]);
    }

    // 经验
    var gained = 0;
    if (!payload.skipped) {
      gained = correct ? (item.kind === 'new' ? 12 : 8) : 3;
      if (item.hintUsed && correct) gained = Math.max(3, Math.round(gained * 0.6));
      addExp(s.lang, gained, s.kind === 'review' ? 'review' : 'formal');
      touchStreak(s.lang);
    }
    item.expGained = gained;

    // 推进队列游标（以会话起始偏移 + 已提交数量为准，避免重复推进）
    var q = db.queues[s.lang];
    if (q && !s.freeQueue) {
      var submitted = s.items.filter(function (it) { return it.submitted; }).length;
      q.cursor = Math.min(q.items.length, (s.queueOffset || 0) + submitted);
    }

    var finished = s.items.every(function (it) { return it.submitted; });
    if (finished) s.finishedAt = Date.now();
    /* 答题是最高价值写入：同步落盘，防止后台回收/刷新丢最后一次记录 */
    save(true);
    return { ok: true, item: item, session: s, finished: finished, expGained: gained };
  }

  function sessionSummary(s) {
    var total = s.items.length;
    var answered = s.items.filter(function (i) { return i.submitted && !i.skipped; }).length;
    var correct = s.correctCount;
    var skip = s.skipCount;
    var elapsed = (s.finishedAt || Date.now()) - s.startAt;
    return {
      total: total,
      answered: answered,
      correct: correct,
      wrong: s.wrongCount,
      skipped: skip,
      maxCombo: s.maxCombo,
      hintCount: s.hintCount,
      elapsedMs: elapsed,
      completion: total ? (s.items.filter(function (i) { return i.submitted; }).length / total) : 0,
      fullCombo: total > 0 && correct === total && s.wrongCount === 0 && skip === 0 && s.hintCount === 0
    };
  }

  /* ------------------------------ 结算 ------------------------------ */
  function settleFormal(sessionId) {
    var s = db.sessions[sessionId];
    if (!s) return null;
    if (s.settlementId && db.settlements[s.settlementId]) return db.settlements[s.settlementId];

    var sum = sessionSummary(s);
    var grade = W.Grade.compute(s);

    var settlement = {
      id: 'st-' + sessionId,
      sessionId: sessionId,
      lang: s.lang,
      kind: s.kind || 'formal',
      date: s.date,
      dictId: s.dictId,
      formalCompletion: sum.completion * 100,
      formalScore: grade.score,
      formalGrade: grade.grade,
      correctCount: sum.correct,
      totalCount: sum.total,
      wrongCount: sum.wrong,
      skipped: sum.skipped,
      hintCount: sum.hintCount,
      maxCombo: sum.maxCombo,
      elapsedMs: sum.elapsedMs,
      fullCombo: sum.fullCombo,
      extra: {
        eligible: false, status: 'locked', wordId: null, difficulty: null,
        answer: null, correct: null, bonus: 0, settled: false
      },
      finalScore: grade.score,
      finalGrade: grade.grade,
      expGained: 0,
      settled: false,
      createdAt: Date.now()
    };
    settlement.extra.eligible = W.Grade.extraEligible(s, grade);
    if (settlement.extra.eligible) settlement.extra.status = 'available';

    s.settlementId = settlement.id;
    if (db.currentSession[s.lang] === sessionId) db.currentSession[s.lang] = null;
    db.settlements[settlement.id] = settlement;
    save(true);
    return settlement;
  }

  function settlement(id) { return db.settlements[id] || null; }

  /** 结算正式发放（幂等） */
  function commitSettlement(settlementId) {
    var st = db.settlements[settlementId];
    if (!st || st.settled) return st;
    var bonusExp = Math.round(st.formalScore * 1.2) + (st.fullCombo ? 50 : 0);
    st.expGained = addExp(st.lang, bonusExp, 'settlement');
    st.settled = true;
    checkAchievements(st.lang);
    save(true);
    return st;
  }

  /** EXTRA STAGE：生成挑战题（幂等） */
  function prepareExtra(settlementId) {
    var st = db.settlements[settlementId];
    if (!st) return { ok: false, reason: 'no-settlement' };
    if (!st.extra.eligible) return { ok: false, reason: 'not-eligible' };
    if (st.extra.wordId) return { ok: true, extra: st.extra, settlement: st };
    var pick = W.Grade.pickExtraWord(st, WORD_MAP, wordsOfLang(st.lang), db);
    if (!pick) return { ok: false, reason: 'no-word' };
    st.extra.wordId = pick.word.id;
    st.extra.difficulty = pick.difficulty;
    st.extra.question = pick.question;
    st.extra.status = 'ready';
    save(true);
    return { ok: true, extra: st.extra, settlement: st };
  }

  /** EXTRA STAGE 提交（幂等：每个结算只有一次机会） */
  function submitExtra(settlementId, payload) {
    var st = db.settlements[settlementId];
    if (!st) return { ok: false, reason: 'no-settlement' };
    if (st.extra.settled) return { ok: false, reason: 'already-settled', settlement: st };
    if (!st.extra.wordId) return { ok: false, reason: 'not-prepared' };
    if (payload.skipped) {
      st.extra.status = 'skipped';
      st.extra.correct = null;
      st.extra.answer = null;
      st.extra.bonus = 0;
    } else {
      st.extra.answer = payload.choiceId || null;
      st.extra.correct = !!payload.correct;
      st.extra.bonus = payload.correct ? 1 : 0;
      st.extra.status = payload.correct ? 'success' : 'failed';
    }
    st.extra.settled = true;
    st.extra.settledAt = Date.now();
    st.finalScore = Math.min(101, st.formalScore + st.extra.bonus);
    st.finalGrade = W.Grade.gradeFor(st.finalScore);

    var ev = {
      id: uid('ev'),
      eventId: 'extra-' + settlementId,
      sessionId: st.sessionId,
      questionId: st.extra.question ? st.extra.question.id : null,
      wordId: st.extra.wordId,
      lang: st.lang,
      type: 'extra',
      typeLabel: 'EXTRA STAGE',
      answer: st.extra.answer,
      correctAnswer: st.extra.question ? st.extra.question.answerId : null,
      correct: st.extra.correct,
      hintUsed: false,
      skipped: !!payload.skipped,
      ms: payload.timeMs || 0,
      at: Date.now(),
      source: 'extra_challenge'
    };
    db.events.push(ev);

    if (st.extra.correct) {
      addExp(st.lang, 60, 'extra');
      var p = prog(st.extra.wordId);
      p.notifCorrect += 0; // 不增加正式掌握
      p.extraSeen = true;
      p.mastery = clamp(p.mastery + 3, 0, 100);
    }
    checkAchievements(st.lang);
    save(true);
    return { ok: true, settlement: st };
  }

  /* ------------------------------ 成就 ------------------------------ */
  var ACHIEVEMENTS = [
    { id: 'first-session', name: '第一课', desc: '完成第一次正式学习', icon: '★' },
    { id: 'streak-3', name: '三日连击', desc: '连续学习 3 天', icon: 'Ⅲ' },
    { id: 'streak-7', name: '一周不辍', desc: '连续学习 7 天', icon: 'Ⅶ' },
    { id: 'combo-20', name: '连击 20', desc: '单轮最大 Combo 达到 20', icon: '♫' },
    { id: 'combo-50', name: '连击 50', desc: '单轮最大 Combo 达到 50', icon: '♬' },
    { id: 'full-combo', name: 'FULL COMBO', desc: '达成一次 FULL COMBO', icon: '✦' },
    { id: 'sss', name: 'SSS 达成', desc: '获得 100% SSS', icon: '❖' },
    { id: 'sssp', name: 'SSS+ 突破', desc: '在 EXTRA STAGE 中突破到 101%', icon: '✸' },
    { id: 'master-50', name: '掌握 50 词', desc: '正式掌握 50 个单词', icon: '◆' },
    { id: 'notif-100', name: '通知学习者', desc: '通知栏累计答题 100 次', icon: '☏' }
  ];

  function achievementList() {
    return ACHIEVEMENTS.map(function (a) {
      return Object.assign({}, a, { unlocked: !!db.achievements[a.id], at: db.achievements[a.id] || null });
    });
  }

  function unlock(id) {
    if (!db.achievements[id]) {
      db.achievements[id] = Date.now();
      if (W.Audio) W.Audio.play('achievement');
      return true;
    }
    return false;
  }

  function checkAchievements(lang) {
    var p = progressOfLang(lang).filter(function (x) { return x.state === 'mastered'; }).length;
    var maxCombo = 0;
    Object.keys(db.sessions).forEach(function (k) {
      var s = db.sessions[k];
      if (s.lang === lang && s.maxCombo > maxCombo) maxCombo = s.maxCombo;
    });
    if (Object.keys(db.sessions).length) unlock('first-session');
    if ((db.streak[lang] || {}).days >= 3) unlock('streak-3');
    if ((db.streak[lang] || {}).days >= 7) unlock('streak-7');
    if (maxCombo >= 20) unlock('combo-20');
    if (maxCombo >= 50) unlock('combo-50');
    if (p >= 50) unlock('master-50');
    var notifTotal = (db.notifStats ? Object.keys(db.notifStats).reduce(function (s, k) {
      return s + (db.notifStats[k].answered || 0);
    }, 0) : 0);
    if (notifTotal >= 100) unlock('notif-100');
  }

  /* ------------------------------ 设置 ------------------------------ */
  function settings() { return db.settings; }
  function patchSettings(patch) {
    deepMerge(db.settings, patch);
    save();
    return db.settings;
  }
  function deepMerge(target, src) {
    Object.keys(src).forEach(function (k) {
      var v = src[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        if (!target[k] || typeof target[k] !== 'object') target[k] = {};
        deepMerge(target[k], v);
      } else {
        target[k] = v;
      }
    });
    return target;
  }

  function plan(lang) {
    if (!db.plans[lang]) db.plans[lang] = { lang: lang, dictId: lang === 'ja' ? 'jlpt-n5' : 'cefr-b1', dailyNew: 10, dailyReview: 5, order: 'sequential', updatedAt: Date.now() };
    var p = db.plans[lang];
    /* 计划新增字段：周期与学习日只影响计划进度统计，不阻止手动学习 */
    if (!p.startDate) p.startDate = todayKey();
    if (!p.endDate) p.endDate = todayKey(Date.now() + 90 * 86400000);
    if (!Array.isArray(p.weekdays) || !p.weekdays.length) p.weekdays = [0, 1, 2, 3, 4, 5, 6];
    if (p.paused === undefined) p.paused = false;
    return p;
  }
  function savePlan(lang, patch) {
    var p = plan(lang);
    Object.assign(p, patch, { updatedAt: Date.now() });
    /* 取消固定计划：偏好只影响推荐参考，不再重建“今日任务”队列 */
    save();
    return p;
  }
  /* 暂停/恢复计划：只影响今日目标是否计入本周达标，不阻止手动学习 */
  function setPlanPaused(lang, paused) {
    var p = plan(lang);
    p.paused = !!paused;
    if (p.paused) p.pausedAt = Date.now();
    else { p.resumedAt = Date.now(); p.pausedAt = 0; }
    p.updatedAt = Date.now();
    save();
    return p;
  }

  /* ------------------------------ 隐藏 / 重点 ------------------------------ */
  function setHidden(wordId, hidden) {
    var p = prog(wordId);
    p.hidden = !!hidden;
    p.hiddenAt = hidden ? Date.now() : 0;
    var q = db.queues[p.lang];
    if (q && hidden) {
      // 从当前队列移除，但保留历史学习记录
      var removedBefore = q.items.slice(0, q.cursor).filter(function (i) { return i.wordId === wordId; }).length;
      q.items = q.items.filter(function (i) { return i.wordId !== wordId; });
      q.cursor = Math.max(0, q.cursor - removedBefore);
    }
    save();
    return p;
  }
  function setStarred(wordId, starred) {
    var p = prog(wordId);
    p.starred = !!starred;
    save();
    return p;
  }
  function setSubjective(wordId, level) {
    var p = prog(wordId);
    p.subjective = level;
    save();
    return p;
  }
  function hiddenWords(lang) {
    return progressOfLang(lang).filter(function (p) { return p.hidden; });
  }

  /* 知识库注册词条：不复制既有词条，只补充辞书归属；新词持久化到 db.kbWords */
  function registerWords(dictId, list) {
    var added = [], merged = [];
    var k = db ? db.kb : null;
    (list || []).forEach(function (raw) {
      if (!raw || !raw.id || !raw.spelling) return;
      var w = WORD_MAP[raw.id];
      if (w) {
        w.dicts = w.dicts || [];
        if (w.dicts.indexOf(dictId) < 0) w.dicts.push(dictId);
        if (!DICT_WORDS[dictId]) DICT_WORDS[dictId] = [];
        if (DICT_WORDS[dictId].indexOf(w) < 0) DICT_WORDS[dictId].push(w);
        merged.push(w);
        return;
      }
      raw.dicts = raw.dicts || [];
      if (raw.dicts.indexOf(dictId) < 0) raw.dicts.push(dictId);
      WORD_MAP[raw.id] = raw;
      ALL_WORDS.push(raw);
      if (!DICT_WORDS[dictId]) DICT_WORDS[dictId] = [];
      DICT_WORDS[dictId].push(raw);
      if (k) {
        if (!db.kbWords) db.kbWords = [];
        if (!db.kbWords.some(function (x) { return x.id === raw.id; })) db.kbWords.push(raw);
      }
      added.push(raw);
    });
    if (W.Questions && W.Questions.resetNearCache) W.Questions.resetNearCache();
    save();
    return { added: added, merged: merged };
  }

  /* ------------------------------ 个人词库 ------------------------------ */
  function addCustomWord(raw) {
    var spelling = (raw.spelling || '').trim();
    if (!spelling) return { ok: false, reason: 'empty' };
    var lang = raw.lang === 'en' ? 'en' : 'ja';
    var norm = lang === 'en' ? spelling.toLowerCase() : spelling;
    var dup = allWords().filter(function (w) { return w.lang === lang && (w.normalizedSpelling === norm || (w.kana && w.kana === raw.kana)); })[0];
    if (dup) return { ok: false, reason: 'duplicate', word: dup };
    var id = 'custom-' + lang + '-' + norm.replace(/\s+/g, '-') + '-' + Math.random().toString(36).slice(2, 5);
    var w = {
      id: id, lang: lang, spelling: spelling, normalizedSpelling: norm,
      kana: raw.kana || null, romaji: null, ipa: raw.ipa || null, pitch: null,
      pos: raw.pos || '未标注', level: raw.level || '自定义',
      senses: [{ pos: raw.pos || '词条', def: raw.def || '（未填写释义）' }],
      example: raw.example ? { text: raw.example, trans: raw.trans || '', scene: '自定义' } : null,
      collocations: [], synonyms: [], antonyms: [], confusables: [], forms: [],
      grammar: '', audio: null, sourceId: 'user-custom', license: '用户自建',
      generatedByAI: false, reviewStatus: 'unreviewed',
      dicts: ['user-custom'], custom: true
    };
    db.customWords.push(w);
    WORD_MAP[w.id] = w;
    ALL_WORDS.push(w);
    if (!DICT_WORDS['user-custom']) DICT_WORDS['user-custom'] = [];
    DICT_WORDS['user-custom'].push(w);
    save();
    return { ok: true, word: w };
  }

  function removeCustomWord(wordId) {
    var idx = db.customWords.findIndex(function (w) { return w.id === wordId; });
    if (idx < 0) return false;
    db.customWords.splice(idx, 1);
    ALL_WORDS = ALL_WORDS.filter(function (w) { return w.id !== wordId; });
    delete WORD_MAP[wordId];
    DICT_WORDS['user-custom'] = (DICT_WORDS['user-custom'] || []).filter(function (w) { return w.id !== wordId; });
    save();
    return true;
  }

  /* ------------------------------ 导入 / 导出 ------------------------------ */
  var BACKUP_KEY = 'tapin.import.backup.v1';
  function exportData() {
    return JSON.stringify({
      app: 'TAPIN', schemaVersion: SCHEMA, exportedAt: new Date().toISOString(),
      db: db
    }, null, 2);
  }
  /* 应用导入数据：失败时完整回滚到导入前内存状态，不留下半成品 */
  function applyIncoming(incoming) {
    var prev = db;
    try {
      db = migrate(incoming);
      buildIndex();
      indexCustomWords();
      indexKbWords();
      save(true);
    } catch (err) {
      db = prev;
      try { buildIndex(); indexCustomWords(); indexKbWords(); } catch (e2) { /* 索引恢复失败不掩盖原始错误 */ }
      throw err;
    }
  }
  function importData(text) {
    var parsed = JSON.parse(text);
    var incoming = parsed.db || parsed;
    if (!incoming || !incoming.schemaVersion) throw new Error('不是有效的 TAPIN 数据');
    var snap = null;
    try { snap = JSON.stringify({ at: Date.now(), db: db }); } catch (e) { /* 无法序列化时仍允许导入 */ }
    applyIncoming(incoming);
    if (snap) {
      try { localStorage.setItem(BACKUP_KEY, snap); } catch (e) { /* 备份失败不影响导入结果 */ }
    }
    return true;
  }
  function importBackupInfo() {
    try {
      var raw = localStorage.getItem(BACKUP_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.at || !parsed.db) return null;
      return { at: parsed.at };
    } catch (e) { return null; }
  }
  function restoreImportBackup() {
    var raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) throw new Error('没有可恢复的导入前备份');
    var parsed = JSON.parse(raw);
    if (!parsed || !parsed.db || !parsed.db.schemaVersion) throw new Error('导入前备份已损坏');
    applyIncoming(parsed.db);
    return true;
  }
  function resetData() {
    db = defaultDB();
    buildIndex();
    save(true);
  }

  /* ------------------------------ 统计 ------------------------------ */
  function stats(lang) {
    var dk = todayKey();
    var learned = progressOfLang(lang);
    var formalEvents = db.events.filter(function (e) { return e.lang === lang && (e.source === 'app_formal' || e.source === 'app_review' || e.source === 'ai_training'); });
    var notifEvents = db.events.filter(function (e) { return e.lang === lang && e.source === 'notification'; });
    var todayEvents = formalEvents.filter(function (e) { return todayKey(e.at) === dk; });
    var todayNotif = notifEvents.filter(function (e) { return todayKey(e.at) === dk; });

    var settled = Object.keys(db.settlements).map(function (k) { return db.settlements[k]; })
      .filter(function (s) { return s.lang === lang && s.settled; });

    var grades = {};
    (W.Grade.THRESHOLDS || []).forEach(function (t) { grades[t.grade] = 0; });
    settled.forEach(function (s) { if (grades[s.finalGrade] !== undefined) grades[s.finalGrade]++; });

    var typeStats = {};
    formalEvents.forEach(function (e) {
      if (!typeStats[e.type]) typeStats[e.type] = { type: e.type, label: e.typeLabel, total: 0, correct: 0 };
      typeStats[e.type].total++;
      if (e.correct) typeStats[e.type].correct++;
    });

    var notifDay = db.notifStats[dk] || { pushed: 0, answered: 0, correct: 0, words: [], timeMs: 0 };
    var notifAll = { pushed: 0, answered: 0, correct: 0, timeMs: 0 };
    Object.keys(db.notifStats).forEach(function (k) {
      var n = db.notifStats[k];
      notifAll.pushed += n.pushed || 0;
      notifAll.answered += n.answered || 0;
      notifAll.correct += n.correct || 0;
      notifAll.timeMs += n.timeMs || 0;
    });

    var todayFormal = {
      correct: todayEvents.filter(function (e) { return e.correct === true; }).length,
      wrong: todayEvents.filter(function (e) { return e.correct === false; }).length,
      total: todayEvents.filter(function (e) { return !e.skipped; }).length,
      newWords: todayEvents.filter(function (e) { return e.sessionKind === 'new' && e.correct; }).length,
      reviewWords: todayEvents.filter(function (e) { return e.sessionKind === 'review' && e.correct; }).length
    };

    return {
      dayKey: dk,
      streak: (db.streak[lang] || {}).days || 0,
      exp: db.exp[lang] || 0,
      rank: rankOf(lang),
      learnedCount: learned.filter(function (p) { return p.state !== 'new'; }).length,
      masteredCount: learned.filter(function (p) { return p.state === 'mastered'; }).length,
      totalWords: wordsOfLang(lang).length,
      todayFormal: todayFormal,
      todayNotif: notifDay,
      notifAll: notifAll,
      settled: settled,
      grades: grades,
      typeStats: Object.keys(typeStats).map(function (k) { return typeStats[k]; })
        .map(function (t) { t.accuracy = t.total ? Math.round(t.correct / t.total * 100) : 0; return t; }),
      maxCombo: settled.reduce(function (m, s) { return Math.max(m, s.maxCombo || 0); }, 0),
      fullCombos: settled.filter(function (s) { return s.fullCombo; }).length,
      extraSuccess: settled.filter(function (s) { return s.extra && s.extra.status === 'success'; }).length,
      notifConversion: computeConversion(lang)
    };
  }

  /** 通知接触 → 正式学习转化（按词去重，只统计触达之后的正式作答） */
  function computeConversion(lang) {
    var touched = {};
    db.events.forEach(function (e) {
      if (e.lang !== lang || e.source !== 'notification' || !e.wordId) return;
      if (!(e.wordId in touched) || e.at < touched[e.wordId]) touched[e.wordId] = e.at || 0;
    });
    var converted = {};
    var formalAfter = db.events.filter(function (e) {
      if (e.lang !== lang || e.skipped) return false;
      if (e.source !== 'app_formal' && e.source !== 'app_review') return false;
      if (!(e.wordId in touched)) return false;
      if ((e.at || 0) < touched[e.wordId]) return false;
      converted[e.wordId] = true;
      return true;
    });
    var correct = formalAfter.filter(function (e) { return e.correct; }).length;
    var ids = Object.keys(touched);
    var convN = Object.keys(converted).length;
    return {
      contacted: ids.length,
      converted: convN,
      rate: ids.length ? Math.round(convN / ids.length * 100) : 0,
      accuracy: formalAfter.length ? Math.round(correct / formalAfter.length * 100) : 0
    };
  }

  /** AI 情景训练作答：只写统计事件，不进入 SRS/正式掌握 */
  function recordAiAnswer(p) {
    p = p || {};
    if (!p.wordId) return null;
    var ev = {
      id: uid('ev'),
      eventId: 'ev-ai-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      sessionId: null,
      questionId: p.questionId || null,
      wordId: p.wordId,
      lang: p.lang || 'ja',
      type: p.type || 'ai-scene',
      typeLabel: p.typeLabel || 'AI 情景训练',
      answer: p.answer || null,
      correctAnswer: p.correctAnswer || null,
      correct: !!p.correct,
      hintUsed: false,
      skipped: false,
      ms: Math.max(0, p.ms || 0),
      at: Date.now(),
      source: 'ai_training'
    };
    db.events.push(ev);
    if (db.events.length > 4000) db.events = db.events.slice(-3000);
    save(true);
    return ev;
  }

  /** 历史进步对比：与上一次正式会话比较 */
  function progressCompare(lang, currentSessionId) {
    var cur = db.sessions[currentSessionId];
    if (!cur) return null;
    var curKind = cur.kind || 'formal';
    var others = Object.keys(db.sessions).map(function (k) { return db.sessions[k]; })
      .filter(function (s) {
        return s.lang === lang && s.id !== currentSessionId && s.finishedAt && s.settlementId &&
          (s.kind || 'formal') === curKind;
      })
      .sort(function (a, b) { return b.finishedAt - a.finishedAt; });
    if (!others.length) return null;
    var prev = others[0];
    var curAcc = cur.items.filter(function (i) { return i.submitted && !i.skipped; });
    var prevAcc = prev.items.filter(function (i) { return i.submitted && !i.skipped; });
    var c = curAcc.length ? curAcc.filter(function (i) { return i.correct; }).length / curAcc.length : 0;
    var p = prevAcc.length ? prevAcc.filter(function (i) { return i.correct; }).length / prevAcc.length : 0;
    return {
      prevDate: prev.date,
      curAcc: Math.round(c * 1000) / 10,
      prevAcc: Math.round(p * 1000) / 10,
      pp: Math.round((c - p) * 1000) / 10,
      relative: p > 0 ? Math.round((c - p) / p * 1000) / 10 : null
    };
  }

  /* ------------------------------ 语法学习记录 ------------------------------ */
  function recordGrammarView(grammarId, meta) {
    if (!grammarId) return null;
    if (!db.grammar) db.grammar = {};
    var rec = db.grammar[grammarId];
    if (!rec) {
      rec = db.grammar[grammarId] = {
        views: 0, firstAt: 0, lastAt: 0, name: '', level: '', example: ''
      };
    }
    rec.views++;
    rec.lastAt = Date.now();
    if (!rec.firstAt) rec.firstAt = rec.lastAt;
    if (meta) {
      if (meta.name) rec.name = meta.name;
      if (meta.level) rec.level = meta.level;
      if (meta.example) rec.example = meta.example;
    }
    save();
    return rec;
  }

  function grammarRecords() {
    if (!db.grammar) db.grammar = {};
    return db.grammar;
  }

  /* ------------------------------ 对外 API ------------------------------ */
  W.Store = {
    boot: function () { buildIndex(); load(); indexCustomWords(); indexKbWords(); },
    // 数据访问
    db: function () { return db; },
    save: save,
    flush: function () { flush(); },
    todayKey: todayKey,
    uid: uid,
    word: word,
    wordsOfDict: wordsOfDict,
    wordsOfLang: wordsOfLang,
    reviewConfig: reviewConfig,
    setReviewConfig: setReviewConfig,
    allWords: allWords,
    dict: dict,
    dictStats: dictStats,
    dictWords: wordsOfDict,
    /* JLPT 考试语料：元数据 + 词条考试关联 + 条件筛选（只读，不改学习数据） */
    examMeta: function () { return EXAM_META; },
    examOf: function (wordId) {
      var w = WORD_MAP[wordId];
      return w ? w.exam || null : null;
    },
    examWords: function (filter) {
      filter = filter || {};
      var out = [];
      ALL_WORDS.forEach(function (w) {
        var e = w.exam;
        if (!e) return;
        if (filter.level && e.levels.indexOf(filter.level) < 0) return;
        if (filter.type && e.types.indexOf(filter.type) < 0) return;
        if (filter.material && e.materials.indexOf(filter.material) < 0) return;
        if (filter.role && !(e.roles[filter.role] > 0)) return;
        if (filter.minCount && e.count < filter.minCount) return;
        if (filter.lang && w.lang !== filter.lang) return;
        out.push(w);
      });
      out.sort(function (a, b) { return (b.exam.count - a.exam.count) || (a.spelling < b.spelling ? -1 : 1); });
      return out;
    },
    // 语言
    activeLang: function () { return db.activeLang; },
    setActiveLang: function (lang) {
      db.activeLang = lang;
      save();
      return lang;
    },
    // 进度
    prog: prog,
    progOrNull: progOrNull,
    progressOfLang: progressOfLang,
    setHidden: setHidden,
    setStarred: setStarred,
    setSubjective: setSubjective,
    hiddenWords: hiddenWords,
    // 经验
    exp: function (lang) { return db.exp[lang] || 0; },
    rankOf: rankOf,
    addExp: addExp,
    notifExpToday: notifExpToday,
    // 队列/会话
    queueOf: queueOf,
    buildQueue: buildQueue,
    startSession: startSession,
    startReview: startReview,
    startFree: startFree,
    extendSession: extendSession,
    trimSession: trimSession,
    finishEarly: finishEarly,
    pendingSession: pendingSession,
    pauseSession: pauseSession,
    discardSession: discardSession,
    session: session,
    recordAnswer: recordAnswer,
    sessionSummary: sessionSummary,
    // 当日状态 / 兴趣 / 推荐反馈
    dailyMood: dailyMood,
    setDailyMood: setDailyMood,
    noteInterest: noteInterest,
    noteRec: noteRec,
    learningDays: learningDays,
    todayLearned: todayLearned,
    // 结算
    settleFormal: settleFormal,
    settlement: settlement,
    commitSettlement: commitSettlement,
    prepareExtra: prepareExtra,
    submitExtra: submitExtra,
    // 成就
    achievements: achievementList,
    unlock: unlock,
    checkAchievements: checkAchievements,
    // 设置/计划
    settings: settings,
    patchSettings: patchSettings,
    plan: plan,
    savePlan: savePlan,
    setPlanPaused: setPlanPaused,
    // 个人词库
    addCustomWord: addCustomWord,
    removeCustomWord: removeCustomWord,
    registerWords: registerWords,
    customWords: function () { return db.customWords; },
    // 数据
    exportData: exportData,
    importData: importData,
    importBackupInfo: importBackupInfo,
    restoreImportBackup: restoreImportBackup,
    resetData: resetData,
    // 语法学习记录
    recordGrammarView: recordGrammarView,
    grammarRecords: grammarRecords,
    // 统计
    stats: stats,
    recordAiAnswer: recordAiAnswer,
    progressCompare: progressCompare,
    // 增量写入（通知模块使用）
    persist: save,
    memoryOnly: function () { return memoryOnly; }
  };
})(window.WF = window.WF || {});
