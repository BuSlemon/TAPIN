/* TAPIN 辞书引擎｜关系层
 * 同义 / 反义 / 关联 / 词形 / 表記变体 / 搭配 / 翻译 七类关系。
 * 每条关系都带来源与置信度；人工关系可按批次撤销，并持久化到本地。
 * 所有跨语言翻译都由“中文释义线索”推导，不编造未经数据支持的对译。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;
  var STORE_KEY = 'tapin.dict.relations.manual.v1';
  var TYPES = ['synonym', 'antonym', 'related', 'form', 'variant', 'collocation', 'translation'];

  var state = {
    built: false,
    builtAt: 0,
    graph: Object.create(null),
    manual: [],
    batchSeq: 0
  };

  function emptyGroups() {
    var g = Object.create(null);
    TYPES.forEach(function (t) { g[t] = []; });
    return g;
  }

  function edge(type, target, meta) {
    return {
      type: type,
      entryId: target ? target.entryId : null,
      headword: target ? target.headword : (meta.label || ''),
      reading: target ? target.reading : '',
      lang: target ? target.lang : (meta.lang || ''),
      label: meta.label || (target ? target.headword : ''),
      source: meta.source || 'entry',
      confidence: typeof meta.confidence === 'number' ? meta.confidence : 0.5,
      resolved: !!target,
      batchId: meta.batchId || '',
      addedAt: meta.addedAt || 0
    };
  }

  function push(graph, id, e) {
    var g = graph[id] || (graph[id] = emptyGroups());
    var list = g[e.type];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      if (list[i].entryId === e.entryId && list[i].label === e.label && list[i].source === e.source) return;
    }
    list.push(e);
  }

  /* 同义 / 反义是双向关系，两个方向都写入，展示时无需再反查。 */
  function link(graph, fromId, toId, type, meta) {
    var a = D.model.get(fromId);
    var b = D.model.get(toId);
    if (!a || !b) return;
    push(graph, fromId, edge(type, b, meta));
    push(graph, toId, edge(type, a, meta));
  }

  function resolve(text, lang) {
    var raw = String(text || '').trim();
    if (!raw) return null;
    var key = T.key(raw);
    var cands = [];
    if (lang) cands = D.index.head(key).filter(function (e) { return e.lang === lang; });
    if (!cands.length) cands = D.index.head(key);
    if (!cands.length && T.RE_KANA.test(raw)) {
      cands = D.index.kana(D.cjk.kataToHira(raw));
    }
    if (!cands.length && D.text.hasHan(raw)) {
      cands = D.index.fold(D.cjk.fold(key));
    }
    return cands.length ? cands[0] : null;
  }

  function build(entries, opts) {
    var list = entries || D.model.all();
    var graph = Object.create(null);
    var started = Date.now();
    var foldGroups = Object.create(null);

    list.forEach(function (e) {
      e.synonyms.forEach(function (s) {
        var target = resolve(s, e.lang);
        if (target && target.entryId !== e.entryId) link(graph, e.entryId, target.entryId, 'synonym', { source: 'entry.synonyms', confidence: 0.9 });
        else if (!target) push(graph, e.entryId, edge('synonym', null, { label: s, source: 'entry.synonyms', confidence: 0.6 }));
      });
      e.antonyms.forEach(function (s) {
        var target = resolve(s, e.lang);
        if (target && target.entryId !== e.entryId) link(graph, e.entryId, target.entryId, 'antonym', { source: 'entry.antonyms', confidence: 0.9 });
        else if (!target) push(graph, e.entryId, edge('antonym', null, { label: s, source: 'entry.antonyms', confidence: 0.6 }));
      });
      e.confusables.forEach(function (s) {
        var target = resolve(s, e.lang);
        if (target && target.entryId !== e.entryId) link(graph, e.entryId, target.entryId, 'related', { source: 'entry.confusables', confidence: 0.75 });
        else if (!target) push(graph, e.entryId, edge('related', null, { label: s, source: 'entry.confusables', confidence: 0.5 }));
      });
      e.collocations.forEach(function (s) {
        push(graph, e.entryId, edge('collocation', null, { label: s, source: 'entry.collocations', confidence: 0.7 }));
      });
      e.forms.forEach(function (s) {
        push(graph, e.entryId, edge('form', null, { label: s, source: 'entry.forms', confidence: 0.8 }));
      });
      /* 表記变体：同一汉字折叠组内的不同表記（學習 / 学習）。 */
      if (D.text.hasHan(e.headword)) {
        var fk = e.lang + '|' + D.cjk.fold(e.headwordKey || e.headword);
        (foldGroups[fk] || (foldGroups[fk] = [])).push(e);
      }
    });

    Object.keys(foldGroups).forEach(function (k) {
      var group = foldGroups[k];
      if (group.length < 2) return;
      for (var i = 0; i < group.length; i++) {
        for (var j = i + 1; j < group.length && j <= i + 5; j++) {
          if (group[i].headword === group[j].headword) continue;
          link(graph, group[i].entryId, group[j].entryId, 'variant', { source: 'unihan-variant', confidence: 0.8 });
        }
      }
    });

    state.graph = graph;
    state.built = true;
    state.builtAt = started;
    if (!opts || opts.loadManual !== false) loadManual();
    D.log.info('RELATIONS_READY', '关系网络构建完成', {
      edges: countEdges(),
      entries: Object.keys(graph).length,
      ms: Date.now() - started
    });
    return { edges: countEdges(), entries: Object.keys(graph).length, ms: Date.now() - started };
  }

  function countEdges() {
    var n = 0;
    Object.keys(state.graph).forEach(function (id) {
      TYPES.forEach(function (t) { n += state.graph[id][t].length; });
    });
    return n;
  }

  /* 跨语言翻译：只接受「中文释义片段 = 对端主释义」的精确对译，且不从括注、
     例句式说明里抠字眼，避免把“中国”与“包括……”误连成翻译关系。结果仍只作候选。 */
  function glossSegments(zh) {
    return String(zh || '')
      .split(/[\s\u3000,，、;；.。!！?？:：/|()（）【】\[\]「」『』]+/)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  function translations(entryId, opts) {
    var e = D.model.get(entryId);
    if (!e) return [];
    var limit = (opts && opts.limit) || 8;
    var other = e.lang === 'ja' ? 'en' : 'ja';
    var seen = Object.create(null);
    var out = [];
    var words = [];
    e.senses.slice(0, 4).forEach(function (s) {
      var zh = s.defZh || '';
      var full = zh.trim();
      if (full && words.indexOf(full) < 0) words.push(full);
      glossSegments(zh).forEach(function (seg) { if (words.indexOf(seg) < 0) words.push(seg); });
      var lead = D.index.leadHan(zh);
      if (lead && words.indexOf(lead) < 0) words.push(lead);
    });
    for (var i = 0; i < words.length && out.length < limit; i++) {
      var hits = D.index.def(words[i]);
      for (var j = 0; j < hits.length && out.length < limit; j++) {
        var hit = hits[j];
        if (hit.lang !== other || seen[hit.entryId]) continue;
        if (T.key(hit.primaryZh) !== T.key(words[i])) continue;
        seen[hit.entryId] = 1;
        out.push({
          type: 'translation',
          entryId: hit.entryId,
          headword: hit.headword,
          reading: hit.reading,
          lang: hit.lang,
          label: hit.headword,
          via: words[i],
          source: 'zh-gloss',
          confidence: T.charLen(words[i]) >= 2 ? 0.7 : 0.55,
          resolved: true
        });
      }
    }
    /* 优先多字释义线索，再按词条质量与词频排序。 */
    out.sort(function (a, b) {
      var ea = D.model.get(a.entryId);
      var eb = D.model.get(b.entryId);
      return b.confidence - a.confidence ||
        (eb ? eb.qualityScore : 0) - (ea ? ea.qualityScore : 0) ||
        (eb ? eb.freq || 0 : 0) - (ea ? ea.freq || 0 : 0);
    });
    return out;
  }

  function of(entryId, opts) {
    if (!state.built) build();
    var entry = D.model.get(entryId);
    if (!entry) return null;
    var groups = emptyGroups();
    var src = state.graph[entryId];
    if (src) {
      TYPES.forEach(function (t) {
        if (t === 'translation') return;
        groups[t] = src[t].slice();
      });
    }
    if (!opts || opts.translation !== false) {
      groups.translation = translations(entryId, opts);
    }
    /* 人工关系最后合并，保证展示顺序稳定：数据关系 → 推导关系 → 人工关系。 */
    state.manual.forEach(function (m) {
      if (m.from === entryId) groups[m.type] = (groups[m.type] || []).concat([manualEdge(m)]);
      else if (m.to === entryId && (m.type === 'synonym' || m.type === 'antonym' || m.type === 'related')) {
        groups[m.type] = (groups[m.type] || []).concat([manualEdge(m, true)]);
      }
    });
    return {
      entryId: entryId,
      headword: entry.headword,
      lang: entry.lang,
      groups: groups,
      counts: (function () {
        var c = {};
        TYPES.forEach(function (t) { c[t] = groups[t].length; });
        return c;
      })()
    };
  }

  function edgeId(m) {
    return 'rel_' + m.seq;
  }

  function manualEdge(m, reverse) {
    var target = D.model.get(reverse ? m.from : m.to);
    var label = m.label || (target ? target.headword : '');
    return {
      id: edgeId(m),
      type: m.type,
      entryId: target ? target.entryId : null,
      headword: target ? target.headword : label,
      reading: target ? target.reading : '',
      lang: target ? target.lang : '',
      label: label,
      source: m.source || 'manual',
      confidence: typeof m.confidence === 'number' ? m.confidence : 1,
      resolved: !!target,
      batchId: m.batchId,
      addedAt: m.addedAt
    };
  }

  /**
   * 新增人工关系。from 必须是真实词条；to 可以是词条 ID，也可以是纯文本标签。
   * 返回带 id 与 batchId 的记录，供撤销。
   */
  function add(input) {
    if (!state.built) build();
    var from = input && input.from ? String(input.from) : '';
    if (!D.model.get(from)) return { ok: false, error: 'ENTRY_NOT_FOUND' };
    var type = input.type;
    if (TYPES.indexOf(type) < 0 || type === 'translation') return { ok: false, error: 'BAD_RELATION_TYPE' };
    var toEntry = input.to ? D.model.get(String(input.to)) : null;
    var label = toEntry ? '' : String(input.label || input.to || '').trim();
    if (!toEntry && !label) return { ok: false, error: 'TARGET_REQUIRED' };
    var seq = ++state.batchSeq;
    var m = {
      seq: seq,
      id: 'rel_' + seq,
      from: from,
      to: toEntry ? toEntry.entryId : '',
      type: type,
      label: label,
      source: input.source || 'manual',
      confidence: typeof input.confidence === 'number' ? input.confidence : 1,
      batchId: input.batchId || ('batch_' + Date.now()),
      addedAt: Date.now()
    };
    state.manual.push(m);
    flush();
    return { ok: true, data: manualEdge(m) };
  }

  function remove(id) {
    var before = state.manual.length;
    state.manual = state.manual.filter(function (m) { return edgeId(m) !== id; });
    if (state.manual.length !== before) { flush(); return true; }
    return false;
  }

  function undoBatch(batchId) {
    var before = state.manual.length;
    state.manual = state.manual.filter(function (m) { return m.batchId !== batchId; });
    var removed = before - state.manual.length;
    if (removed) flush();
    return removed;
  }

  function listManual() {
    return state.manual.map(function (m) { return manualEdge(m); });
  }

  function flush() {
    try {
      if (typeof W.localStorage === 'undefined' || !W.localStorage) return;
      W.localStorage.setItem(STORE_KEY, JSON.stringify(state.manual));
    } catch (err) {
      D.log.warn('RELATION_PERSIST_FAILED', '人工关系持久化失败', { error: String(err && err.message) });
    }
  }

  function loadManual() {
    try {
      if (typeof W.localStorage === 'undefined' || !W.localStorage) return 0;
      var raw = W.localStorage.getItem(STORE_KEY);
      if (!raw) return 0;
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return 0;
      state.manual = list.filter(function (m) { return m && m.from && m.type; }).map(function (m) {
        if (m.seq > state.batchSeq) state.batchSeq = m.seq;
        return m;
      });
      return state.manual.length;
    } catch (err) {
      D.log.warn('RELATION_LOAD_FAILED', '人工关系读取失败', { error: String(err && err.message) });
      return 0;
    }
  }

  function stats() {
    if (!state.built) build();
    var byType = {};
    TYPES.forEach(function (t) { byType[t] = 0; });
    Object.keys(state.graph).forEach(function (id) {
      TYPES.forEach(function (t) { byType[t] += state.graph[id][t].length; });
    });
    var unresolved = 0;
    Object.keys(state.graph).forEach(function (id) {
      TYPES.forEach(function (t) {
        state.graph[id][t].forEach(function (e) { if (!e.resolved) unresolved++; });
      });
    });
    return {
      built: state.built,
      builtAt: state.builtAt,
      entries: Object.keys(state.graph).length,
      edges: countEdges(),
      byType: byType,
      unresolved: unresolved,
      manual: state.manual.length,
      types: TYPES.slice()
    };
  }

  function reset() {
    state.built = false;
    state.builtAt = 0;
    state.graph = Object.create(null);
    state.manual = [];
    state.batchSeq = 0;
  }

  D.relations = {
    VERSION: '1.0',
    TYPES: TYPES,
    build: build,
    of: of,
    translations: translations,
    add: add,
    remove: remove,
    undoBatch: undoBatch,
    listManual: listManual,
    stats: stats,
    reset: reset,
    built: function () { return state.built; },
    has: function (entryId) { return !!(state.built && state.graph[entryId]); }
  };
})(typeof window !== 'undefined' ? window : global);
