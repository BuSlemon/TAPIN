/* TAPIN 辞书引擎｜索引层
 * 表記 / 表記紧凑 / 汉字折叠 / 读音 / 罗马音 / 词形 / 搭配 / 关联 / 汉字 / 释义 多路索引。
 * 基础索引随模型构建；释义、汉字、关联索引首次查询时惰性构建。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;

  var state = {
    entries: [],
    built: false,
    builtAt: 0,
    maps: Object.create(null),
    keys: Object.create(null),
    builtLazy: Object.create(null),
    edgeFirst: null,
    edgeLast: null
  };

  var EN_STOP = ('a an the of to in on for with and or but is are was were be been being ' +
    'that this these those it its as at by from into over under about after before ' +
    'one ones someone something thing things person people way ways used using use ' +
    'often especially usually etc e g ie').split(/\s+/);

  var EN_STOP_SET = Object.create(null);
  EN_STOP.forEach(function (w) { EN_STOP_SET[w] = 1; });

  function map(name) {
    if (!state.maps[name]) state.maps[name] = new Map();
    return state.maps[name];
  }

  function addTo(name, key, idx) {
    if (!key) return;
    var m = map(name);
    var list = m.get(key);
    if (!list) { m.set(key, [idx]); return; }
    if (list[list.length - 1] !== idx) list.push(idx);
  }

  function reverseText(s) {
    return Array.from(String(s || '')).reverse().join('');
  }

  /* CJK 二元组索引：用于部分覆盖与模糊召回。拉丁词不建二元组，避免索引膨胀。 */
  function addCjkBigrams(text, idx) {
    var chars = Array.from(String(text || ''));
    if (chars.length < 2) return;
    for (var i = 0; i < chars.length - 1; i++) {
      if (!T.RE_HAN.test(chars[i]) && !T.RE_HAN.test(chars[i + 1])) continue;
      addTo('bigram', chars[i] + chars[i + 1], idx);
    }
  }

  /* 指定索引的 CJK 二元组：释义反查用，避免与表記 bigram 混用。 */
  function addCjkBigramsTo(name, text, idx) {
    var chars = Array.from(String(text || ''));
    for (var i = 0; i < chars.length - 1; i++) {
      if (T.RE_HAN.test(chars[i]) && T.RE_HAN.test(chars[i + 1])) {
        addTo(name, chars[i] + chars[i + 1], idx);
      }
    }
  }

  function build(entries, opts) {
    var t0 = D.util.now();
    state.entries = entries || [];
    state.maps = Object.create(null);
    state.keys = Object.create(null);
    state.builtLazy = Object.create(null);
    state.edgeFirst = new Map();
    state.edgeLast = new Map();
    state.built = true;

    function edgeAdd(m, ch, len, idx) {
      if (!ch) return;
      var k = ch + '|' + len;
      var list = m.get(k);
      if (!list) { m.set(k, [idx]); return; }
      if (list[list.length - 1] !== idx) list.push(idx);
    }

    state.entries.forEach(function (e, idx) {
      addTo('head', e.headwordKey, idx);
      addTo('headCompact', T.compact(e.headword), idx);
      if (D.cjk) addTo('fold', D.cjk.fold(e.headwordKey), idx);
      edgeAdd(state.edgeFirst, e.headwordCompact.charAt(0), e.headwordCompact.length, idx);
      edgeAdd(state.edgeLast, e.headwordCompact.charAt(e.headwordCompact.length - 1), e.headwordCompact.length, idx);

      /* 后缀索引：反写表記后做前缀检索，支持「方舟」「ダーク」这类词尾查询。 */
      addTo('suffix', reverseText(e.headwordCompact), idx);
      /* CJK 二元组：用于模糊匹配与部分覆盖判定，避免只靠首尾字分桶。 */
      addCjkBigrams(e.headwordCompact, idx);

      if (e.readingKey) {
        addTo('kana', e.readingKey, idx);
        addTo('kanaCompact', T.compact(e.reading), idx);
        if (D.cjk) {
          addTo('kanaNoLong', D.cjk.foldKana(e.reading), idx);
          addTo('kanaStem', D.cjk.stripLong(D.cjk.foldKana(e.reading)), idx);
        }
      }
      e.readingKeys.forEach(function (k) { addTo('readingAlt', k, idx); });
      if (e.reading && D.cjk) {
        var kanaSound = D.cjk.kanaSound(e.reading);
        if (kanaSound) addTo('kanaSound', kanaSound, idx);
      }

      var romajiKey = e.romajiKey;
      if (!romajiKey && e.reading && D.cjk) romajiKey = D.cjk.normalizeRomaji(D.cjk.kanaToRomaji(e.reading));
      if (romajiKey) {
        addTo('romaji', romajiKey, idx);
        /* 长音、促音与训令式差异的宽松键：只用于补召回，命中后分数低于精确罗马音。 */
        var loose = D.cjk ? D.cjk.normalizeRomaji(romajiKey) : '';
        if (loose && loose !== romajiKey) addTo('romajiLoose', loose, idx);
        var said = D.cjk ? D.cjk.particleRomaji(e.reading) : '';
        if (said) addTo('romajiSay', D.cjk.normalizeRomaji(said), idx);
      }

      /* 别名 / 官方名 / 简称 / 跨语言名 / 拼音：专有名词的关键召回通道。 */
      (e.aliasKeys || []).forEach(function (a) {
        addTo('alias', a.key, idx);
        addTo('aliasCompact', a.compact, idx);
        if (D.cjk) addTo('fold', D.cjk.fold(a.key), idx);
        addCjkBigrams(a.compact, idx);
      });
      (e.pinyin || []).forEach(function (p) {
        var full = T.compact(p);
        addTo('pinyin', full, idx);
        if (!D.cjk) return;
        D.cjk.pinyinInitials(p).forEach(function (init) {
          if (init.length >= 2) addTo('pinyinInitial', init, idx);
        });
        var sound = D.cjk.pinyinSound(full);
        if (sound) addTo('pinyinSound', sound, idx);
      });
      /* 英文音近索引：phone/fone、color/colour 等听写与拼写误差。 */
      if (D.cjk && e.lang === 'en') {
        var phonetic = D.cjk.phoneticKey(e.headword);
        if (phonetic) addTo('phonetic', phonetic, idx);
        (e.aliasKeys || []).forEach(function (a) {
          var aliasPhonetic = D.cjk.phoneticKey(a.key);
          if (aliasPhonetic) addTo('phonetic', aliasPhonetic, idx);
        });
      }
      addTo('type', e.entryType || 'standard', idx);
      if (e.domain) addTo('domain', T.compact(e.domain), idx);

      e.formKeys.forEach(function (k) { addTo('form', k, idx); });
      e.collocations.forEach(function (c) { addTo('collocation', T.compact(c), idx); });
      e.synonyms.forEach(function (s) { addTo('rel', T.compact(s), idx); });
      e.antonyms.forEach(function (s) { addTo('rel', T.compact(s), idx); });
      e.confusables.forEach(function (s) { addTo('rel', T.compact(s), idx); });
    });

    state.keys.head = sortedKeys(map('head'));
    state.keys.kana = sortedKeys(map('kana'));
    state.keys.romaji = sortedKeys(map('romaji'));
    state.keys.form = sortedKeys(map('form'));
    state.keys.headCompact = sortedKeys(map('headCompact'));
    state.keys.alias = sortedKeys(map('alias'));
    state.keys.aliasCompact = sortedKeys(map('aliasCompact'));
    state.keys.pinyin = sortedKeys(map('pinyin'));
    state.keys.pinyinInitial = sortedKeys(map('pinyinInitial'));
    state.keys.suffix = sortedKeys(map('suffix'));

    state.builtAt = D.util.now();
    D.log.info('INDEX_READY', '基础索引构建完成', {
      entries: state.entries.length,
      headKeys: state.keys.head.length,
      kanaKeys: state.keys.kana.length,
      romajiKeys: state.keys.romaji.length,
      ms: state.builtAt - t0
    });
    return D.index.stats();
  }

  function sortedKeys(m) {
    var out = [];
    m.forEach(function (_v, k) { out.push(k); });
    out.sort();
    return out;
  }

  /* 惰性索引：释义 / 汉字 / 关联近义。首次调用时构建，之后复用。 */
  var LAZY = {
    kanji: buildKanji,
    def: buildDef,
    sense: buildSense
  };

  function ensure(name) {
    if (!state.built) return false;
    if (name === 'kanji' || name === 'def' || name === 'sense') {
      if (!state.builtLazy[name]) {
        var t0 = D.util.now();
        LAZY[name]();
        state.builtLazy[name] = D.util.now() - t0;
        D.log.info('INDEX_LAZY', '惰性索引构建完成', { name: name, ms: state.builtLazy[name] });
      }
    }
    return true;
  }

  function buildKanji() {
    state.entries.forEach(function (e, idx) {
      var chars = Object.create(null);
      Array.from(e.headword).forEach(function (ch) {
        if (!T.RE_HAN.test(ch)) return;
        chars[ch] = 1;
        if (D.cjk) {
          D.cjk.variantsOf(ch).forEach(function (v) { chars[v] = 1; });
        }
      });
      Object.keys(chars).forEach(function (ch) { addTo('kanji', ch, idx); });
    });
  }

  function buildDef() {
    state.entries.forEach(function (e, idx) {
      var tokens = Object.create(null);
      /* 中文主释义同样进入反向检索：用户输入「学习」应能反查到日语/英语词条。 */
      tokenizeZh(e.primaryZh).forEach(function (t) { tokens[t] = 1; });
      tokenizeZh(e.shortDef).forEach(function (t) { tokens[t] = 1; });
      e.senses.forEach(function (s) {
        tokenizeZh(s.defZh).forEach(function (t) { tokens[t] = 1; });
        tokenizeEn(s.defEn).forEach(function (t) { tokens[t] = 1; });
      });
      /* 单字释义（吃，食用）只索引首段首字，兼顾单字查询又不放大索引体积。 */
      var lead = leadHan(e.primaryZh);
      if (lead) tokens[lead] = 1;
      Object.keys(tokens).forEach(function (t) { addTo('def', t, idx); });
      /* 二元组用于「多字释义包含」反查，支持部分覆盖与语序容错。 */
      addCjkBigramsTo('defBigram', e.primaryZh, idx);
      addCjkBigramsTo('defBigram', e.shortDef, idx);
      e.senses.forEach(function (s) { addCjkBigramsTo('defBigram', s.defZh, idx); });
    });
  }

  function leadHan(zh) {
    var seg = String(zh || '').split(/[\s\u3000,，、;；.。!！?？:：/|()（）]+/)[0] || '';
    var chars = Array.from(seg);
    if (chars.length === 1 && T.RE_HAN.test(chars[0])) return chars[0];
    return '';
  }

  /* 近义词释义扩展：英文 WordNet 同义组，用于查“苹果”得到 apple 之外的近义条目。 */
  function buildSense() {
    state.entries.forEach(function (e, idx) {
      var groups = e.raw && e.raw.senseGroups;
      if (!D.util.isArray(groups)) return;
      groups.slice(0, 2).forEach(function (g) {
        if (!D.util.isArray(g) || !D.util.isArray(g[1])) return;
        g[1].slice(0, 6).forEach(function (term) { addTo('sense', T.compact(term), idx); });
      });
    });
  }

  function tokenizeZh(text) {
    var out = [];
    var s = String(text || '');
    if (!s) return out;
    s.split(/[\s\u3000,，、;；.。!！?？:：/|()（）\[\]【】<>《》「」]+/).forEach(function (seg) {
      var x = seg.trim();
      if (!x || !T.RE_HAN.test(x)) return;
      if (T.charLen(x) >= 2) out.push(x);
      /* 长释义补前两字，兼顾“苹果树”这类复合词的短词查询 */
      if (T.charLen(x) > 4) out.push(Array.from(x).slice(0, 2).join(''));
    });
    return D.util.uniq(out);
  }

  function tokenizeEn(text) {
    var s = String(text || '').toLowerCase();
    if (!s) return [];
    var out = [];
    (s.match(/[a-z][a-z'-]{2,}/g) || []).forEach(function (w) {
      var x = w.replace(/^[-']+|[-']+$/g, '');
      if (x.length < 3 || EN_STOP_SET[x]) return;
      out.push(x);
    });
    return D.util.uniq(out).slice(0, 24);
  }

  function lookup(name, key) {
    if (!state.built || !key) return [];
    var m = state.maps[name];
    return (m && m.get(key)) || [];
  }

  function idxToEntries(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = state.entries[list[i]];
      if (e) out.push(e);
    }
    return out;
  }

  function prefix(kind, key, limit) {
    if (!state.built || !key) return [];
    var keys = state.keys[kind];
    if (!keys || !keys.length) return [];
    var m = state.maps[kind === 'head' ? 'head' : kind];
    if (!m) return [];
    var lo = lowerBound(keys, key);
    var out = [];
    var max = limit || D.config.prefixScan;
    for (var i = lo; i < keys.length && out.length < max; i++) {
      if (keys[i].indexOf(key) !== 0) break;
      var list = m.get(keys[i]) || [];
      for (var j = 0; j < list.length && out.length < max; j++) {
        out.push({ entry: state.entries[list[j]], key: keys[i] });
      }
    }
    return out;
  }

  /* 后缀匹配：反写索引上的前缀扫描，返回真实词尾命中的词条。 */
  function suffix(key, limit) {
    var rev = reverseText(T.compact(key));
    if (!rev) return [];
    return prefix('suffix', rev, limit).map(function (x) {
      return { entry: x.entry, key: reverseText(x.key) };
    });
  }

  function lowerBound(keys, key) {
    var lo = 0, hi = keys.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (keys[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function stats() {
    var m = state.maps;
    return {
      entries: state.entries.length,
      built: state.built,
      builtAt: state.builtAt,
      maps: {
        head: m.head ? m.head.size : 0,
        headCompact: m.headCompact ? m.headCompact.size : 0,
        fold: m.fold ? m.fold.size : 0,
        kana: m.kana ? m.kana.size : 0,
        kanaCompact: m.kanaCompact ? m.kanaCompact.size : 0,
        kanaNoLong: m.kanaNoLong ? m.kanaNoLong.size : 0,
        readingAlt: m.readingAlt ? m.readingAlt.size : 0,
        romaji: m.romaji ? m.romaji.size : 0,
        romajiLoose: m.romajiLoose ? m.romajiLoose.size : 0,
        form: m.form ? m.form.size : 0,
        alias: m.alias ? m.alias.size : 0,
        aliasCompact: m.aliasCompact ? m.aliasCompact.size : 0,
        pinyin: m.pinyin ? m.pinyin.size : 0,
        pinyinInitial: m.pinyinInitial ? m.pinyinInitial.size : 0,
        pinyinSound: m.pinyinSound ? m.pinyinSound.size : 0,
        kanaSound: m.kanaSound ? m.kanaSound.size : 0,
        phonetic: m.phonetic ? m.phonetic.size : 0,
        defBigram: m.defBigram ? m.defBigram.size : 0,
        suffix: m.suffix ? m.suffix.size : 0,
        bigram: m.bigram ? m.bigram.size : 0,
        type: m.type ? m.type.size : 0,
        collocation: m.collocation ? m.collocation.size : 0,
        rel: m.rel ? m.rel.size : 0,
        kanji: m.kanji ? m.kanji.size : 0,
        def: m.def ? m.def.size : 0,
        sense: m.sense ? m.sense.size : 0
      },
      lazy: state.builtLazy
    };
  }

  function reset() {
    state.entries = [];
    state.built = false;
    state.maps = Object.create(null);
    state.keys = Object.create(null);
    state.builtLazy = Object.create(null);
    state.edgeFirst = null;
    state.edgeLast = null;
  }

  function ready() { return state.built; }

  /* 预热惰性索引：由应用在首帧后空闲时调用，避免用户首次检索承担整段构建耗时。 */
  function warm() {
    if (!state.built) return { ms: 0, lazy: state.builtLazy };
    var t0 = D.util.now();
    ensure('sense');
    ensure('kanji');
    ensure('def');
    return { ms: D.util.now() - t0, lazy: state.builtLazy };
  }

  function entryList() { return state.entries; }

  function collectEdge(map, key, out, seen) {
    if (!map) return;
    var ids = map.get(key);
    if (!ids) return;
    for (var i = 0; i < ids.length; i++) {
      if (seen[ids[i]]) continue;
      seen[ids[i]] = 1;
      out.push(state.entries[ids[i]]);
    }
  }

  /* 纠错候选：按「首字 + 长度」「末字 + 长度」分桶，避免全表扫描。
   * 首字或末字保持正确的常见漏字、错字输入都能进入候选。 */
  function edgeCandidates(text) {
    var k = T.compact(text);
    if (!k) return [];
    var out = [];
    var seen = Object.create(null);
    var len = k.length;
    var first = k.charAt(0);
    var last = k.charAt(len - 1);
    for (var d = -2; d <= 2; d++) {
      var n = len + d;
      if (n < 1) continue;
      collectEdge(state.edgeFirst, first + '|' + n, out, seen);
      collectEdge(state.edgeLast, last + '|' + n, out, seen);
    }
    return out;
  }

  D.index = {
    VERSION: D.VERSION.index,
    build: build,
    ensure: ensure,
    warm: warm,
    ready: ready,
    stats: stats,
    reset: reset,
    entries: entryList,
    head: function (key) { return idxToEntries(lookup('head', key)); },
    headIndices: function (key) { return lookup('head', key); },
    headCompact: function (key) { return idxToEntries(lookup('headCompact', key)); },
    fold: function (key) { return idxToEntries(lookup('fold', key)); },
    kana: function (key) { return idxToEntries(lookup('kana', key)); },
    kanaCompact: function (key) { return idxToEntries(lookup('kanaCompact', key)); },
    kanaNoLong: function (key) { return idxToEntries(lookup('kanaNoLong', key)); },
    kanaStem: function (key) { return idxToEntries(lookup('kanaStem', key)); },
    readingAlt: function (key) { return idxToEntries(lookup('readingAlt', key)); },
    romaji: function (key) { return idxToEntries(lookup('romaji', key)); },
    romajiLoose: function (key) { return idxToEntries(lookup('romajiLoose', key)); },
    romajiSay: function (key) { return idxToEntries(lookup('romajiSay', key)); },
    form: function (key) { return idxToEntries(lookup('form', key)); },
    alias: function (key) { return idxToEntries(lookup('alias', key)); },
    aliasCompact: function (key) { return idxToEntries(lookup('aliasCompact', key)); },
    pinyin: function (key) { return idxToEntries(lookup('pinyin', key)); },
    pinyinInitial: function (key) { return idxToEntries(lookup('pinyinInitial', key)); },
    pinyinSound: function (key) { return idxToEntries(lookup('pinyinSound', key)); },
    kanaSound: function (key) { return idxToEntries(lookup('kanaSound', key)); },
    phonetic: function (key) { return idxToEntries(lookup('phonetic', key)); },
    defBigram: function (key) { ensure('def'); return idxToEntries(lookup('defBigram', key)); },
    bigram: function (key) { return idxToEntries(lookup('bigram', key)); },
    typeOf: function (type) { return idxToEntries(lookup('type', type)); },
    domain: function (key) { return idxToEntries(lookup('domain', key)); },
    suffix: suffix,
    collocation: function (key) { return idxToEntries(lookup('collocation', key)); },
    rel: function (key) { return idxToEntries(lookup('rel', key)); },
    kanji: function (ch) { ensure('kanji'); return idxToEntries(lookup('kanji', ch)); },
    def: function (token) { ensure('def'); return idxToEntries(lookup('def', token)); },
    sense: function (key) { ensure('sense'); return idxToEntries(lookup('sense', key)); },
    prefix: prefix,
    edgeCandidates: edgeCandidates,
    tokenizeZh: tokenizeZh,
    tokenizeEn: tokenizeEn,
    leadHan: leadHan,
    _state: state
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
