/* TAPIN 辞书引擎｜词条模型层
 * 统一词条结构、TAPIN 词库适配、质量分级、去重签名与校验。
 * 只做数据整形，不检索、不排序、不触碰页面。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;

  var QUALITY = { VERIFIED: 'verified', REVIEWED: 'reviewed', UNREVIEWED: 'unreviewed', AI: 'ai' };
  var QUALITY_SCORE = { verified: 3, reviewed: 2, unreviewed: 1, ai: 0 };

  /* 词条类型：标准词汇之外的俚语、方言、热梗、流行文化与新词必须显式标注，
   * 前端据此展示类型标识，排序据此区分正式词条与候选词条。 */
  var ENTRY_TYPES = [
    'standard', 'proper-noun', 'slang', 'dialect', 'meme',
    'pop-culture', 'neologism', 'loanword', 'scenario', 'abbreviation'
  ];
  var ENTRY_TYPE_SET = Object.create(null);
  ENTRY_TYPES.forEach(function (t) { ENTRY_TYPE_SET[t] = 1; });

  var store = {
    byId: Object.create(null),
    list: [],
    builtAt: 0,
    stats: null
  };

  function str(v) { return v == null ? '' : String(v); }

  function arr(v) {
    if (!v) return [];
    if (D.util.isArray(v)) return v;
    return [v];
  }

  function han(s) { return T.RE_HAN.test(str(s)); }

  /* 中文释义：优先 defZh，其次含汉字的 def；日语允许假名释义但中文界面必须有中文。 */
  function zhOf(sense) {
    var zh = str(sense.defZh).trim();
    if (zh) return zh;
    var def = str(sense.def).trim();
    if (def && han(def)) return def;
    return '';
  }

  function enOf(sense) {
    var en = str(sense.defEn).trim();
    if (en) return en;
    return '';
  }

  function posFamily(pos) {
    var p = str(pos).toLowerCase();
    if (!p) return 'other';
    if (/verb|动词|動詞/.test(p)) return 'verb';
    if (/noun|名词|名詞/.test(p)) return 'noun';
    if (/adj|形容/.test(p)) return 'adj';
    if (/adv|副詞|副词/.test(p)) return 'adv';
    if (/pron|代名|代词/.test(p)) return 'pron';
    if (/prep|介詞|介词/.test(p)) return 'prep';
    if (/conj|接續|接续|连接/.test(p)) return 'conj';
    if (/particle|助詞|助词/.test(p)) return 'particle';
    if (/interj|感叹|感嘆/.test(p)) return 'interj';
    if (/num|数詞|数词/.test(p)) return 'num';
    return 'other';
  }

  /* 质量分级：AI 生成内容一律降级并打标，不得与人工校验词条等同。 */
  function qualityOf(raw) {
    if (raw.generatedByAI) return QUALITY.AI;
    var review = str(raw.reviewStatus).toLowerCase();
    if (review === 'verified' || review === 'approved') return QUALITY.VERIFIED;
    if (review === 'reviewed') return QUALITY.REVIEWED;
    return QUALITY.UNREVIEWED;
  }

  /* 语言标识不再只有 ja/en：中文专名、俚语与方言以 zh 进入辞书，
   * 但 dictOnly 词条不得进入学习词池（由上层按 dictionaryOnly 过滤）。 */
  function langOf(raw) {
    var l = str(raw.lang || 'ja').toLowerCase();
    if (l === 'jp') l = 'ja';
    if (l === 'cn' || l === 'cmn' || l === 'zh-cn' || l === 'zh-hans' || l === 'zh-hant') l = 'zh';
    if (!/^[a-z]{2,3}$/.test(l)) l = 'ja';
    return l;
  }

  function entryTypeOf(raw) {
    var t = str(raw.entryType || '').toLowerCase();
    if (t && ENTRY_TYPE_SET[t]) return t;
    if (raw.memeStatus) return 'meme';
    if (raw.region && !raw.level) return 'dialect';
    return 'standard';
  }

  function refOf(item) {
    if (!item) return null;
    if (typeof item === 'string') {
      var s = str(item).trim();
      return s ? { url: s, title: '', publisher: '', retrievedAt: '', verified: false } : null;
    }
    var url = str(item.url || item.href || '').trim();
    if (!url) return null;
    return {
      url: url,
      title: str(item.title || ''),
      publisher: str(item.publisher || item.site || ''),
      retrievedAt: str(item.retrievedAt || item.retrieved || ''),
      verified: item.verified === true
    };
  }

  function aliasList(raw, headwordKey) {
    var out = [];
    var seen = Object.create(null);
    function push(text, type, lang) {
      var t = str(text).trim();
      if (!t || T.key(t) === headwordKey) return;
      var k = T.key(t) + '|' + type;
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ text: t, type: type, lang: str(lang || '') });
    }
    arr(raw.aliases).forEach(function (item) {
      if (item && typeof item === 'object') {
        push(item.text || item.name || item.value, str(item.type || 'alias'), item.lang);
      } else {
        push(item, 'alias', '');
      }
    });
    arr(raw.officialNames).forEach(function (t) { push(t, 'official', ''); });
    arr(raw.shortNames).forEach(function (t) { push(t, 'short', ''); });
    arr(raw.abbreviations).forEach(function (t) { push(t, 'abbr', ''); });
    arr(raw.translations).forEach(function (item) {
      if (item && typeof item === 'object') push(item.text || item.name, 'translit', item.lang);
      else push(item, 'translit', '');
    });
    arr(raw.formerNames).forEach(function (t) { push(t, 'former', ''); });
    arr(raw.colloquialNames).forEach(function (t) { push(t, 'colloquial', ''); });
    return out.slice(0, D.config.maxAliasesPerEntry || 24);
  }

  function synonymNotes(raw) {
    return arr(raw.synonymNotes).map(function (item) {
      if (!item) return null;
      if (typeof item === 'string') return { word: item, difference: '' };
      var w = str(item.word || item.text || '').trim();
      if (!w) return null;
      return { word: w, difference: str(item.difference || item.note || '') };
    }).filter(Boolean).slice(0, 12);
  }

  function normalize(raw) {
    var lang = langOf(raw);
    var headword = str(raw.spelling || raw.term || raw.word || '').trim();
    var headwordKey = T.key(headword);
    var reading = str(raw.kana || raw.reading || '').trim();
    var romaji = str(raw.romaji || '').trim();

    var senses = arr(raw.senses).map(function (s) {
      return {
        pos: str(s.pos || raw.pos || ''),
        defZh: zhOf(s),
        defEn: enOf(s),
        raw: str(s.def || '')
      };
    }).filter(function (s) { return s.defZh || s.defEn || s.raw; });

    var zhSenses = senses.filter(function (s) { return s.defZh; });
    var primaryZh = zhSenses.length ? zhSenses[0].defZh : '';
    var primaryEn = (senses.filter(function (s) { return s.defEn; })[0] || {}).defEn || '';

    var readings = D.util.uniq(arr(raw.readings).map(function (r) { return str(r).trim(); }))
      .filter(function (r) { return r && T.key(r) !== headwordKey; })
      .slice(0, D.config.maxReadingsPerEntry);

    var forms = D.util.uniq(arr(raw.forms).map(function (f) { return str(f).trim(); }))
      .filter(function (f) { return f && T.key(f) !== headwordKey; })
      .slice(0, D.config.maxFormsPerEntry);

    var dicts = arr(raw.dicts).map(str).filter(Boolean);
    var levels = [];
    if (raw.level) levels.push(str(raw.level));
    dicts.forEach(function (id) {
      var d = dictById(id);
      if (d && d.level && levels.indexOf(str(d.level)) < 0) levels.push(str(d.level));
    });

    var quality = qualityOf(raw);
    var entryType = entryTypeOf(raw);
    var aliases = aliasList(raw, headwordKey);
    var pinyin = D.util.uniq(arr(raw.pinyin).map(function (p) {
      return str(p && p.text ? p.text : p).trim().toLowerCase();
    }).filter(Boolean)).slice(0, 8);
    var regions = D.util.uniq(arr(raw.regions || raw.region).map(function (r) { return str(r).trim(); }).filter(Boolean));
    var usageScenes = D.util.uniq(arr(raw.usageScenes || raw.scenes).map(function (r) { return str(r).trim(); }).filter(Boolean)).slice(0, 12);
    var sourceRefs = arr(raw.sourceRefs || raw.sources).map(refOf).filter(Boolean).slice(0, 12);
    var sourceUrl = str(raw.sourceUrl || (sourceRefs[0] && sourceRefs[0].url) || '');
    var verified = raw.verified === true || quality === QUALITY.VERIFIED;
    var lastVerifiedAt = str(raw.lastVerifiedAt || raw.verifiedAt || '');
    /* 词典专用词条：中文专名 / 梗 / 方言只做检索，不进入学习与考试词池。 */
    var dictionaryOnly = raw.dictionaryOnly === true || raw.dictOnly === true || lang !== 'ja' && lang !== 'en' && entryType !== 'standard';

    return {
      entryId: str(raw.id || (lang + '-' + headwordKey)),
      lang: lang,
      headword: headword,
      headwordKey: headwordKey,
      headwordCompact: T.compact(headword),
      reading: reading,
      readingKey: reading ? T.key(reading) : '',
      romaji: romaji,
      romajiKey: romaji ? T.compact(romaji) : '',
      pinyin: pinyin,
      aliases: aliases,
      aliasKeys: aliases.map(function (a) { return { key: T.key(a.text), compact: T.compact(a.text), type: a.type, lang: a.lang }; }),
      entryType: entryType,
      domain: str(raw.domain || raw.category || ''),
      register: str(raw.register || ''),
      regions: regions,
      audience: str(raw.audience || ''),
      connotation: str(raw.connotation || ''),
      offensivenessRisk: str(raw.offensivenessRisk || (raw.offensive ? 'medium' : 'none')),
      usageScenes: usageScenes,
      memeStatus: str(raw.memeStatus || ''),
      originalMeaning: str(raw.originalMeaning || ''),
      derivedMeaning: str(raw.derivedMeaning || ''),
      currentUsage: str(raw.currentUsage || ''),
      standardMeaning: str(raw.standardMeaning || ''),
      colloquialMeaning: str(raw.colloquialMeaning || ''),
      origin: str(raw.origin || ''),
      sourceRefs: sourceRefs,
      sourceUrl: sourceUrl,
      verified: verified,
      lastVerifiedAt: lastVerifiedAt,
      unverified: raw.unverified === true || (!verified && raw.reviewStatus !== 'reviewed'),
      dictionaryOnly: dictionaryOnly,
      synonymNotes: synonymNotes(raw),
      pos: str(raw.pos || ''),
      posFamily: posFamily(raw.pos),
      levels: levels,
      dictIds: dicts,
      senses: senses,
      primaryZh: primaryZh,
      primaryEn: primaryEn,
      forms: forms,
      formKeys: forms.map(T.key),
      readings: readings,
      readingKeys: readings.map(T.key),
      synonyms: D.util.uniq(arr(raw.synonyms).map(str).filter(Boolean)),
      antonyms: D.util.uniq(arr(raw.antonyms).map(str).filter(Boolean)),
      confusables: D.util.uniq(arr(raw.confusables).map(str).filter(Boolean)),
      collocations: D.util.uniq(arr(raw.collocations).map(str).filter(Boolean)),
      example: raw.example && raw.example.text ? {
        text: str(raw.example.text),
        trans: str(raw.example.trans),
        scene: str(raw.example.scene)
      } : null,
      examples: arr(raw.examples).map(function (ex) {
        if (!ex) return null;
        if (typeof ex === 'string') return { text: ex, trans: '', scene: '' };
        return { text: str(ex.text || ''), trans: str(ex.trans || ''), scene: str(ex.scene || '') };
      }).filter(function (ex) { return ex && ex.text; }).slice(0, 6),
      grammar: str(raw.grammar),
      ipa: str(raw.ipa),
      pitch: raw.pitch == null ? '' : str(raw.pitch),
      audio: str(raw.audio),
      freq: typeof raw.freq === 'number' ? raw.freq : null,
      sourceId: str(raw.sourceId),
      license: str(raw.license),
      ai: !!raw.generatedByAI,
      quality: quality,
      qualityScore: QUALITY_SCORE[quality],
      updatedAt: str(raw.updatedAt || ''),
      raw: raw
    };
  }

  function dictById(id) {
    var list = W.DICTS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* 唯一性签名：同一语言下「表記 + 读音」视为同一条目；同形异读保留为独立条目。
   * 俚语/方言/热梗等扩展词条带类型签名，可与标准词条并存而不覆盖标准释义。 */
  function signature(entry) {
    var base = entry.lang + '|' + entry.headwordKey + '|' + entry.readingKey;
    return entry.entryType && entry.entryType !== 'standard' ? base + '|' + entry.entryType : base;
  }

  function validate(entry) {
    var issues = [];
    if (!entry.entryId) issues.push('missing-id');
    if (!entry.headword) issues.push('missing-headword');
    if (entry.lang === 'ja' && !entry.reading && !entry.dictionaryOnly) issues.push('missing-reading');
    if (!entry.senses.length) issues.push('missing-sense');
    if (!entry.primaryZh) issues.push('missing-zh');
    if (entry.ai) issues.push('ai-generated');
    if (entry.quality === QUALITY.UNREVIEWED) issues.push('unreviewed');
    return issues;
  }

  function build(words, options) {
    var opts = options || {};
    var t0 = D.util.now();
    var list = [];
    var byId = Object.create(null);
    var signatureMap = Object.create(null);
    var duplicates = [];
    var missingZh = 0;
    var missingReading = 0;

    (words || []).forEach(function (raw) {
      var entry = normalize(raw);
      if (!entry.headword) return;
      if (entry.lang === 'ja' && !entry.reading) missingReading++;
      if (!entry.primaryZh) missingZh++;
      var sig = signature(entry);
      if (signatureMap[sig]) {
        duplicates.push({ signature: sig, keep: signatureMap[sig].entryId, drop: entry.entryId });
        return;
      }
      signatureMap[sig] = entry;
      if (byId[entry.entryId]) {
        duplicates.push({ signature: sig, keep: byId[entry.entryId].entryId, drop: entry.entryId, reason: 'id' });
        return;
      }
      byId[entry.entryId] = entry;
      list.push(entry);
    });

    store.list = list;
    store.byId = byId;
    store.builtAt = D.util.now();
    store.stats = summarize(list, {
      source: opts.source || 'unknown',
      duplicates: duplicates,
      missingZh: missingZh,
      missingReading: missingReading,
      buildMs: store.builtAt - t0
    });
    D.log.info('MODEL_READY', '词条模型构建完成', {
      entries: list.length,
      duplicates: duplicates.length,
      buildMs: store.stats.buildMs
    });
    return store.stats;
  }

  function summarize(list, extra) {
    extra = extra || {};
    var byLang = {};
    var byQuality = {};
    var byPos = {};
    var bySource = {};
    var byType = {};
    var senses = 0;
    var withExample = 0;
    var withForms = 0;
    var withZh = 0;
    var withAliases = 0;
    var withSources = 0;
    var unverified = 0;
    list.forEach(function (e) {
      byLang[e.lang] = (byLang[e.lang] || 0) + 1;
      byQuality[e.quality] = (byQuality[e.quality] || 0) + 1;
      byPos[e.posFamily] = (byPos[e.posFamily] || 0) + 1;
      bySource[e.sourceId || 'unknown'] = (bySource[e.sourceId || 'unknown'] || 0) + 1;
      byType[e.entryType || 'standard'] = (byType[e.entryType || 'standard'] || 0) + 1;
      senses += e.senses.length;
      if (e.example) withExample++;
      if (e.forms.length) withForms++;
      if (e.primaryZh) withZh++;
      if (e.aliases && e.aliases.length) withAliases++;
      if (e.sourceRefs && e.sourceRefs.length) withSources++;
      if (e.unverified) unverified++;
    });
    return {
      total: list.length,
      byLang: byLang,
      byQuality: byQuality,
      byPos: byPos,
      bySource: bySource,
      byType: byType,
      senses: senses,
      withZh: withZh,
      withExample: withExample,
      withForms: withForms,
      withAliases: withAliases,
      withSources: withSources,
      unverified: unverified,
      builtAt: store.builtAt,
      duplicates: (extra.duplicates || []).length,
      duplicateSamples: (extra.duplicates || []).slice(0, 20),
      missingZh: extra.missingZh || 0,
      missingReading: extra.missingReading || 0,
      source: extra.source || 'unknown',
      buildMs: extra.buildMs || 0
    };
  }

  function get(entryId) {
    return store.byId[entryId] || null;
  }

  function all() { return store.list; }

  function size() { return store.list.length; }

  function isReady() { return store.list.length > 0; }

  function stats() { return store.stats; }

  /* 供上层页面直接复用 TAPIN 原始词条对象（详情页、收藏、进度）。 */
  function raw(entryId) {
    var e = store.byId[entryId];
    return e ? e.raw : null;
  }

  function reset() {
    store.byId = Object.create(null);
    store.list = [];
    store.builtAt = 0;
    store.stats = null;
  }

  D.model = {
    VERSION: D.VERSION.model,
    QUALITY: QUALITY,
    ENTRY_TYPES: ENTRY_TYPES,
    entryTypeOf: entryTypeOf,
    langOf: langOf,
    normalize: normalize,
    build: build,
    rebuild: build,
    get: get,
    raw: raw,
    all: all,
    size: size,
    isReady: isReady,
    stats: stats,
    summarize: summarize,
    signature: signature,
    validate: validate,
    qualityOf: qualityOf,
    posFamily: posFamily,
    reset: reset,
    _store: store
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
