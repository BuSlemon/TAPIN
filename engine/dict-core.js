/* TAPIN 辞书引擎｜核心层
 * 命名空间、版本、配置、日志、错误、文本归一化、输入识别。
 * 不依赖任何页面与 WF.Store，可单独在 Node 工具链中运行。
 */
(function (W) {
  'use strict';

  var NS = W.WF = W.WF || {};
  var D = NS.DictEngine = NS.DictEngine || {};

  D.VERSION = {
    engine: '1.0.0',
    model: '1.0',
    index: '1.0',
    rank: '1.0',
    api: 'v1'
  };

  D.config = {
    maxQueryLength: 120,
    maxResults: 60,
    maxFormsPerEntry: 8,
    maxReadingsPerEntry: 8,
    prefixScan: 120,
    substringCandidates: 400,
    fuzzyCandidates: 240,
    kanjiCandidates: 160,
    definitionCandidates: 80,
    fuzzyMaxDistance: 2,
    lazyIndexes: true,
    debug: false
  };

  /* ------------------------------ 日志 ------------------------------ */
  var LOGS = [];
  var LOG_LIMIT = 200;
  function log(level, code, msg, detail) {
    var item = { at: Date.now(), level: level, code: code, msg: msg, detail: detail || null };
    LOGS.push(item);
    if (LOGS.length > LOG_LIMIT) LOGS.shift();
    if (D.config.debug && W.console) {
      var fn = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
      W.console[fn]('[dict/' + code + '] ' + msg, detail || '');
    }
    return item;
  }
  D.log = {
    info: function (code, msg, detail) { return log('info', code, msg, detail); },
    warn: function (code, msg, detail) { return log('warn', code, msg, detail); },
    error: function (code, msg, detail) { return log('error', code, msg, detail); },
    debug: function (code, msg, detail) { return log('debug', code, msg, detail); },
    list: function (level, limit) {
      return LOGS.filter(function (x) { return !level || x.level === level; }).slice(-(limit || 50));
    },
    clear: function () { LOGS.length = 0; }
  };

  /* ------------------------------ 错误 ------------------------------ */
  D.ERRORS = {
    INVALID_QUERY: '查询参数不合法',
    QUERY_TOO_LONG: '查询过长',
    ENGINE_NOT_READY: '辞书引擎正在初始化',
    ENTRY_NOT_FOUND: '词条不存在',
    INVALID_FORMAT: '导入格式不支持',
    PARSE_FAILED: '导入内容解析失败',
    IMPORT_EMPTY: '导入内容没有有效词条',
    BATCH_NOT_FOUND: '导入批次不存在',
    TIMEOUT: '查询超时',
    CANCELLED: '查询已取消'
  };
  D.error = function (code, message, detail) {
    return {
      code: code,
      message: message || D.ERRORS[code] || '辞书引擎错误',
      detail: detail || null
    };
  };

  /* ------------------------------ 基础工具 ------------------------------ */
  function now() { return Date.now(); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function uid(prefix) {
    return (prefix || 'id') + '-' + now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function hash(str) {
    var h = 2166136261;
    var s = String(str == null ? '' : str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isArray(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function uniq(arr) {
    var out = [], seen = Object.create(null);
    (arr || []).forEach(function (v) {
      if (v === null || v === undefined || v === '') return;
      var k = String(v);
      if (seen[k]) return;
      seen[k] = 1; out.push(v);
    });
    return out;
  }

  D.util = {
    now: now, clamp: clamp, uid: uid, hash: hash, hasOwn: hasOwn,
    isArray: isArray, uniq: uniq
  };

  /* ------------------------------ 文本归一 ------------------------------ */
  function safeNormalize(s, form) {
    try { return String(s).normalize(form); }
    catch (e) { return String(s); }
  }

  /* 全半角、大小写、换行与首尾空白统一；保留原始输入用于展示。 */
  function nfkc(s) { return safeNormalize(s, 'NFKC'); }
  function nfc(s) { return safeNormalize(s, 'NFC'); }
  function lower(s) { return String(s == null ? '' : s).toLowerCase(); }

  function collapseSpace(s) {
    return String(s == null ? '' : s).replace(/[\s\u3000]+/g, ' ').trim();
  }

  function stripPunct(s) {
    return String(s == null ? '' : s)
      .replace(/[\s\u3000]/g, '')
      .replace(/[·・,，.。!！?？'"“”‘’()（）\[\]【】{}<>《》〈〉…—–\-_/\\|:：;；~～`^+=*&%$#@]/g, '');
  }

  /* 索引键：NFKC + 小写 + 空白折叠。所有通道共用同一规则。 */
  function key(s) {
    return collapseSpace(nfkc(nfc(s))).toLowerCase();
  }

  /* 紧凑键：去掉空白与常见标点，用于罗马音、拼写纠错与长句片段。 */
  function compact(s) {
    return stripPunct(key(s));
  }

  function charLen(s) { return Array.from(String(s || '')).length; }

  var RE_HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
  var RE_HIRA = /[\u3041-\u309F]/;
  var RE_KATA = /[\u30A1-\u30FF\u31F0-\u31FF]/;
  var RE_KANA = /[\u3041-\u309F\u30A1-\u30FF\u31F0-\u31FF]/;
  var RE_LATIN = /[A-Za-z\u00C0-\u024F]/;
  var RE_DIGIT = /[0-9０-９]/;

  function scriptOf(ch) {
    if (RE_HIRA.test(ch)) return 'hira';
    if (RE_KATA.test(ch)) return 'kata';
    if (RE_HAN.test(ch)) return 'han';
    if (RE_LATIN.test(ch)) return 'latin';
    if (RE_DIGIT.test(ch)) return 'digit';
    return 'other';
  }

  function countScripts(s) {
    var out = { han: 0, hira: 0, kata: 0, latin: 0, digit: 0, other: 0, total: 0 };
    Array.from(String(s || '')).forEach(function (ch) {
      var t = scriptOf(ch);
      out[t] = (out[t] || 0) + 1;
      out.total++;
    });
    return out;
  }

  function scriptLabel(counts) {
    if (counts.kana || counts.hira || counts.kata) return 'ja';
    if (counts.han) return 'han';
    if (counts.latin) return 'latin';
    return 'unknown';
  }

  /* 输入识别：语言、脚本、长度类型、是否链接/邮箱、关键布尔标记。 */
  D.detect = function (input, hint) {
    var raw = String(input == null ? '' : input);
    var trimmed = raw.trim();
    var c = countScripts(trimmed);
    var hasKana = !!(c.hira || c.kata);
    var hasHan = !!c.han;
    var hasLatin = !!c.latin;
    var language = 'unknown';
    if (hasKana) language = 'ja';
    else if (hasHan) language = (hint === 'ja' || hint === 'en') ? hint : 'han';
    else if (hasLatin) language = 'en';
    var len = charLen(trimmed);
    /* 中日文无空格分词，同样字符数承载的信息量远高于英文：超过 10 字按句子处理。 */
    var cjkText = (language === 'ja' || language === 'han') && !/[\s\u3000]/.test(trimmed);
    var type = cjkText
      ? (len <= 1 ? 'char' : len <= 6 ? 'word' : len <= 10 ? 'phrase' : 'sentence')
      : (len <= 1 ? 'char' : len <= 12 ? 'word' : len <= 30 ? 'phrase' : 'sentence');
    var isUrl = /^(https?:\/\/|www\.)/i.test(trimmed) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    var isRomajiCandidate = !hasKana && !hasHan && /^[a-z\u00C0-\u024F' \-.]+$/i.test(trimmed) && /[aeiouy]/i.test(trimmed);
    var isNumber = /^[0-9０-９.,，]+$/.test(trimmed);
    return {
      raw: raw,
      query: trimmed,
      length: len,
      type: type,
      script: scriptLabel(c),
      counts: c,
      language: language,
      hasKana: hasKana,
      hasHan: hasHan,
      hasLatin: hasLatin,
      isUrl: isUrl,
      isNumber: isNumber,
      isRomajiCandidate: isRomajiCandidate,
      hasSpace: /[\s\u3000]/.test(trimmed)
    };
  };

  /* 查询变体：归一、简繁/中日折叠、假名折叠、罗马音互转。
   * 返回 [{text, kind}]，供各通道按需取用；不做未经证实的“纠错”。 */
  D.variants = function (input, detected) {
    var d = detected || D.detect(input);
    var q = d.query;
    var out = [];
    var seen = Object.create(null);
    function add(text, kind) {
      var t = String(text == null ? '' : text).trim();
      if (!t) return;
      var k = kind + '|' + t;
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ text: t, kind: kind });
    }
    add(q, 'raw');
    add(nfc(q), 'nfc');
    add(nfkc(q), 'nfkc');
    add(key(q), 'key');
    add(compact(q), 'compact');
    if (D.cjk) {
      var folded = D.cjk.fold(q);
      if (folded !== q) add(folded, 'fold');
      var simp = D.cjk.toSimp(q);
      if (simp !== q) add(simp, 'simp');
      var trad = D.cjk.toTrad(q);
      if (trad !== q) add(trad, 'trad');
      if (RE_KANA.test(q)) {
        add(D.cjk.hiraToKata(q), 'kata');
        add(D.cjk.kataToHira(q), 'hira');
        add(D.cjk.stripLong(D.cjk.kataToHira(q)), 'hiraNoLong');
        /* 混合汉字与假名的查询只取假名部分转罗马音会产生残片（如“成行き”→“ki”），
           造成错误的高分命中，因此仅纯假名查询才生成罗马音变体。 */
        if (!D.text.hasHan(q)) {
          var rm = D.cjk.kanaToRomaji(q);
          add(rm, 'romaji');
          D.cjk.romajiVariants(q).forEach(function (r) { add(r, 'romajiVar'); });
          add(D.cjk.particleRomaji(q), 'romajiSay');
        }
      } else if (d.isRomajiCandidate) {
        var kana = D.cjk.romajiToKana(q);
        if (kana) {
          add(kana, 'kanaFromRomaji');
          add(D.cjk.hiraToKata(kana), 'kataFromRomaji');
        }
        add(D.cjk.normalizeRomaji(q), 'romajiKey');
      }
    }
    /* 多词查询：额外把按空格/标点切开的片段作为候选，不替换整句。 */
    if (d.hasSpace || /[,，、;；/|]/.test(q)) {
      q.split(/[\s\u3000,，、;；/|]+/).forEach(function (tok) {
        if (tokenLen(tok) >= 1) add(tok, 'token');
      });
    }
    return out;
  };
  function tokenLen(s) { return charLen(s); }

  /* Damerau-Levenshtein（相邻换位算一次编辑），带最大距离提前退出。 */
  D.editDistance = function (a, b, max) {
    var A = Array.from(String(a || ''));
    var B = Array.from(String(b || ''));
    var la = A.length, lb = B.length;
    var limit = typeof max === 'number' ? max : Infinity;
    if (Math.abs(la - lb) > limit) return limit + 1;
    if (!la) return lb;
    if (!lb) return la;
    var prev2 = null, prev = [], cur = [];
    for (var j = 0; j <= lb; j++) prev[j] = j;
    for (var i = 1; i <= la; i++) {
      cur = [i];
      var rowMin = i;
      for (var j2 = 1; j2 <= lb; j2++) {
        var cost = A[i - 1] === B[j2 - 1] ? 0 : 1;
        var v = Math.min(prev[j2] + 1, cur[j2 - 1] + 1, prev[j2 - 1] + cost);
        if (prev2 && i > 1 && j2 > 1 && A[i - 1] === B[j2 - 2] && A[i - 2] === B[j2 - 1]) {
          v = Math.min(v, prev2[j2 - 2] + 1);
        }
        cur[j2] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > limit) return limit + 1;
      prev2 = prev; prev = cur;
    }
    return prev[lb];
  };

  D.text = {
    nfc: nfc, nfkc: nfkc, lower: lower, key: key, compact: compact,
    collapseSpace: collapseSpace, stripPunct: stripPunct,
    charLen: charLen, countScripts: countScripts, scriptOf: scriptOf,
    hasHan: function (s) { return RE_HAN.test(String(s || '')); },
    hasKana: function (s) { return RE_KANA.test(String(s || '')); },
    hasLatin: function (s) { return RE_LATIN.test(String(s || '')); },
    RE_HAN: RE_HAN, RE_HIRA: RE_HIRA, RE_KATA: RE_KATA, RE_KANA: RE_KANA
  };
})(typeof window !== 'undefined' ? window : global);
