/* TAPIN 辞书引擎｜统一 API 门面
 * 对 UI 与其他业务模块只暴露 WF.Dict，屏蔽 model/index/match/relations/ingest 的分层细节。
 * 所有方法统一返回 { success, data, error, meta:{requestId, kind, elapsed, at} }。
 * 同步方法供页面即时渲染；*Async 版本支持 AbortSignal 取消与超时。
 */
(function (W) {
  'use strict';

  var NS = W.WF = W.WF || {};
  var D = NS.DictEngine;
  if (!D) return;

  var HISTORY_LIMIT = 40;
  var state = {
    status: 'idle',        // idle | loading | ready | failed
    startedAt: 0,
    readyAt: 0,
    failedAt: 0,
    initMs: 0,
    source: '',
    lastError: null,
    seq: 0,
    history: []
  };

  function now() { return D.util.now(); }
  function nextId(kind) {
    state.seq++;
    return kind + '-' + state.seq.toString(36) + '-' + now().toString(36);
  }

  function metaOf(requestId, kind, t0, extra) {
    var m = {
      requestId: requestId,
      kind: kind,
      elapsed: Math.max(0, now() - t0),
      at: now(),
      api: D.VERSION.api
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { m[k] = extra[k]; });
    }
    return m;
  }

  function remember(entry) {
    state.history.push(entry);
    if (state.history.length > HISTORY_LIMIT) state.history.shift();
  }

  function record(requestId, kind, t0, status, extra) {
    remember({
      requestId: requestId,
      kind: kind,
      at: now(),
      elapsed: Math.max(0, now() - t0),
      status: status,
      query: (extra && extra.query) || ''
    });
  }

  function ok(data, requestId, kind, t0, extraMeta) {
    record(requestId, kind, t0, 'ok', extraMeta);
    return { success: true, data: data, error: null, meta: metaOf(requestId, kind, t0, extraMeta) };
  }

  function fail(error, requestId, kind, t0, extraMeta) {
    var err = error && error.code ? error : D.error('INTERNAL_ERROR', '辞书引擎内部错误', { error: String(error) });
    record(requestId, kind, t0, 'error:' + err.code, extraMeta);
    return { success: false, data: null, error: err, meta: metaOf(requestId, kind, t0, extraMeta) };
  }

  function isReady() {
    return state.status === 'ready' && D.model.isReady() && D.index.ready();
  }

  function notReady(requestId, kind, t0) {
    return fail(D.error('ENGINE_NOT_READY', '辞书引擎正在初始化', { status: state.status }), requestId, kind, t0);
  }

  function aborted(opts) {
    return !!(opts && opts.signal && opts.signal.aborted);
  }

  function cancelled(requestId, kind, t0) {
    return fail(D.error('CANCELLED', '查询已取消'), requestId, kind, t0);
  }

  /* ------------------------------ 初始化 ------------------------------ */
  function readySummary() {
    return {
      status: state.status,
      entries: D.model.size(),
      initMs: state.initMs,
      readyAt: state.readyAt,
      source: state.source,
      versions: {
        engine: D.VERSION.engine,
        model: D.VERSION.model,
        index: D.VERSION.index,
        rank: D.VERSION.rank,
        api: D.VERSION.api
      }
    };
  }

  /**
   * 启动引擎：词条模型 → 索引 → 恢复导入批次。
   * opts.words 可显式传入词条（Node 工具链）；浏览器默认取 WF.Store。
   */
  function init(opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('init');
    if (state.status === 'ready' && isReady()) {
      return ok(readySummary(), rid, 'init', t0);
    }
    state.status = 'loading';
    state.startedAt = t0;
    try {
      var words = o.words || null;
      if (!words && NS.Store && typeof NS.Store.allWords === 'function') {
        words = NS.Store.allWords();
      }
      /* 词典扩展包（专名/俚语/方言/热梗/新词）独立于学习词池，
       * 只进入辞书检索，不参与学习计划与复习。 */
      if (words && W.DICT_EXTRA_WORDS && W.DICT_EXTRA_WORDS.length) {
        words = words.concat(W.DICT_EXTRA_WORDS);
      }
      var buildMs = 0;
      if (words && words.length) {
        var built = D.model.build(words, { source: o.source || 'tapin-store' });
        buildMs = (built && built.ms) || 0;
        state.source = (built && built.source) || o.source || 'tapin-store';
        D.index.build(D.model.all());
      } else if (!(D.model.isReady() && D.index.ready())) {
        state.status = 'failed';
        state.lastError = 'NO_WORDS';
        D.log.error('API_INIT', '没有可用词条数据', { hasStore: !!(NS.Store && NS.Store.allWords) });
        return fail(
          D.error('ENGINE_NOT_READY', '没有可用词条数据，请先启动词库', { reason: 'NO_WORDS' }),
          rid, 'init', t0
        );
      }
      /* 模型已就绪后再恢复导入批次；没有批次时不会重复构建。 */
      var hydrated = D.ingest && D.ingest.hydrate ? D.ingest.hydrate() : null;
      if (!state.source && D.model.stats()) state.source = 'external';
      state.status = 'ready';
      state.readyAt = now();
      state.initMs = now() - state.startedAt;
      state.lastError = null;
      D.log.info('API_READY', '辞书引擎就绪', {
        entries: D.model.size(), buildMs: buildMs, initMs: state.initMs
      });
      var summary = readySummary();
      summary.buildMs = buildMs;
      summary.hydrate = hydrated;
      return ok(summary, rid, 'init', t0);
    } catch (err) {
      state.status = 'failed';
      state.failedAt = now();
      state.lastError = String((err && err.message) || err);
      D.log.error('API_INIT_FAILED', '辞书引擎初始化失败', { error: state.lastError });
      return fail(
        D.error('ENGINE_NOT_READY', '辞书引擎初始化失败', { error: state.lastError }),
        rid, 'init', t0
      );
    }
  }

  /** 异步初始化：让首页先完成首帧，再构建索引。 */
  function initAsync(opts) {
    var o = opts || {};
    return defer(function () { return init(o); }, o);
  }

  /** 预热释义 / 汉字 / 语义惰性索引；应用在空闲时调用，不阻塞首屏。 */
  function warmup() {
    var t0 = now();
    var rid = nextId('warmup');
    if (!isReady()) return notReady(rid, 'warmup', t0);
    try {
      var res = D.index.warm ? D.index.warm() : { ms: 0, lazy: {} };
      return ok({
        ms: res.ms,
        lazy: res.lazy,
        indexes: D.index.stats().maps
      }, rid, 'warmup', t0);
    } catch (err) {
      D.log.error('API_WARMUP_FAILED', '惰性索引预热失败', { error: String((err && err.message) || err) });
      return fail(D.error('INTERNAL_ERROR', '惰性索引预热失败', { error: String((err && err.message) || err) }), rid, 'warmup', t0);
    }
  }

  /* ------------------------------ 检索 ------------------------------ */
  function noticeOf(res) {
    var codes = res.codes || [];
    if (codes.indexOf('UNSUPPORTED_URL') >= 0) return '链接与邮箱不是可查询的词条';
    if (codes.indexOf('UNSUPPORTED_NUMBER') >= 0) return '纯数字没有找到对应词条';
    if (codes.indexOf('NO_RESULT') >= 0) return '未找到匹配词条，可尝试更短的写法';
    if (codes.indexOf('NO_FULL_MATCH') >= 0) return '本地暂无完整匹配，以下为相关词条';
    if (res.degraded) return '已按长句切分查询，结果为片段匹配';
    if (codes.indexOf('UNSUPPORTED_KANA_ONLY') >= 0) return '请补充汉字或完整读音';
    return '';
  }

  function normalizeSearch(res) {
    return {
      query: res.query,
      detected: res.detected,
      total: res.total,
      offset: res.offset,
      limit: res.limit,
      results: res.results,
      fullTotal: res.fullTotal || 0,
      hasFullMatch: res.hasFullMatch === true,
      bestTier: res.bestTier || '',
      degraded: res.degraded,
      notes: res.notes,
      codes: res.codes,
      took: res.took,
      notice: noticeOf(res)
    };
  }

  function search(query, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('search');
    if (aborted(o)) return cancelled(rid, 'search', t0);
    if (!isReady()) return notReady(rid, 'search', t0);
    if (typeof query !== 'string' && typeof query !== 'number') {
      return fail(D.error('INVALID_QUERY', '查询参数必须是文本'), rid, 'search', t0);
    }
    var res;
    try {
      res = D.match.search(query, o);
    } catch (err) {
      D.log.error('API_SEARCH_FAILED', '检索执行失败', { error: String((err && err.message) || err) });
      return fail(D.error('INTERNAL_ERROR', '检索执行失败', { error: String((err && err.message) || err) }), rid, 'search', t0);
    }
    var codes = res.codes || [];
    if (codes.indexOf('EMPTY_QUERY') >= 0) {
      return fail(D.error('INVALID_QUERY', '请输入要查询的词语', { code: 'EMPTY_QUERY' }), rid, 'search', t0);
    }
    if (codes.indexOf('QUERY_TOO_LONG') >= 0) {
      return fail(D.error('QUERY_TOO_LONG', '查询过长，请控制在 ' + D.config.maxQueryLength + ' 个字符以内', {
        code: 'QUERY_TOO_LONG', length: D.text.charLen(query), max: D.config.maxQueryLength
      }), rid, 'search', t0);
    }
    if (codes.indexOf('ENGINE_NOT_READY') >= 0) return notReady(rid, 'search', t0);
    return ok(normalizeSearch(res), rid, 'search', t0, { query: res.query });
  }

  function searchAsync(query, opts) {
    var o = opts || {};
    return defer(function () { return search(query, o); }, o);
  }

  function suggest(query, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('suggest');
    if (aborted(o)) return cancelled(rid, 'suggest', t0);
    if (!isReady()) return notReady(rid, 'suggest', t0);
    var items;
    try {
      items = D.match.suggest(query, o);
    } catch (err) {
      return fail(D.error('INTERNAL_ERROR', '补全建议执行失败', { error: String((err && err.message) || err) }), rid, 'suggest', t0);
    }
    return ok({
      query: String(query == null ? '' : query),
      items: items,
      total: items.length
    }, rid, 'suggest', t0, { query: String(query == null ? '' : query) });
  }

  function suggestAsync(query, opts) {
    var o = opts || {};
    return defer(function () { return suggest(query, o); }, o);
  }

  /* ------------------------------ 词条 ------------------------------ */
  function primaryOf(entry) {
    var senses = (entry && entry.senses) || [];
    for (var i = 0; i < senses.length; i++) {
      var s = senses[i];
      if (s && s.defZh) return { index: i, pos: s.pos || '', text: s.defZh, def: s.def || '', defEn: s.defEn || '' };
    }
    return senses[0] ? {
      index: 0,
      pos: senses[0].pos || '',
      text: senses[0].defZh || senses[0].def || '',
      def: senses[0].def || '',
      defEn: senses[0].defEn || ''
    } : null;
  }

  function entry(id, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('entry');
    if (!isReady()) return notReady(rid, 'entry', t0);
    var e = D.model.get(String(id == null ? '' : id));
    if (!e) {
      return fail(D.error('ENTRY_NOT_FOUND', '词条不存在', { entryId: String(id == null ? '' : id) }), rid, 'entry', t0);
    }
    var data = {
      entry: e,
      primary: primaryOf(e)
    };
    if (o.relations !== false) {
      data.relations = D.relations.of(e.entryId, { translation: o.translation !== false });
    }
    return ok(data, rid, 'entry', t0, { query: e.entryId });
  }

  /** 供全站取用的首义：传 entryId 或词条对象。 */
  function primaryDefinition(input, opts) {
    var t0 = now();
    var rid = nextId('primary');
    if (!isReady()) return notReady(rid, 'primary', t0);
    var e = typeof input === 'string' ? D.model.get(input) : (input && input.entryId ? input : null);
    if (!e) {
      return fail(D.error('ENTRY_NOT_FOUND', '词条不存在', { entryId: String(input == null ? '' : input) }), rid, 'primary', t0);
    }
    var p = primaryOf(e);
    return ok({
      entryId: e.entryId,
      headword: e.headword,
      reading: e.reading || '',
      lang: e.lang,
      pos: p ? p.pos : '',
      text: p ? p.text : '',
      def: p ? p.def : '',
      defEn: p ? p.defEn : ''
    }, rid, 'primary', t0, { query: e.entryId });
  }

  function relations(id, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('relations');
    if (!isReady()) return notReady(rid, 'relations', t0);
    var e = D.model.get(String(id == null ? '' : id));
    if (!e) {
      return fail(D.error('ENTRY_NOT_FOUND', '词条不存在', { entryId: String(id == null ? '' : id) }), rid, 'relations', t0);
    }
    var data = D.relations.of(e.entryId, o);
    return ok(data, rid, 'relations', t0, { query: e.entryId });
  }

  /* ------------------------------ 导入与重建 ------------------------------ */
  function importText(text, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('import');
    if (!isReady()) return notReady(rid, 'import', t0);
    if (typeof text !== 'string' || !text.trim()) {
      return fail(D.error('INVALID_FORMAT', '导入内容为空', { fileName: o.fileName || '' }), rid, 'import', t0);
    }
    var res = D.ingest.importText(text, o);
    if (!res.ok) {
      var err = res.error && res.error.code ? res.error : D.error('IMPORT_EMPTY', '导入内容没有有效词条');
      return fail(err, rid, 'import', t0);
    }
    D.log.info('API_IMPORT', '通过 API 导入词条', {
      batchId: res.batchId, accepted: res.accepted, entries: D.model.size()
    });
    return ok(res, rid, 'import', t0, { batchId: res.batchId, query: o.fileName || '' });
  }

  function rollback(batchId, opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('rollback');
    if (!isReady()) return notReady(rid, 'rollback', t0);
    var res = D.ingest.rollback(batchId);
    if (!res.ok) {
      return fail(res.error && res.error.code ? res.error : D.error('BATCH_NOT_FOUND', '导入批次不存在'), rid, 'rollback', t0);
    }
    return ok(res, rid, 'rollback', t0, { batchId: res.batchId });
  }

  /** 重建词条模型、索引与关系图（导入批次会重新叠加）。 */
  function reindex(opts) {
    var o = opts || {};
    var t0 = now();
    var rid = nextId('reindex');
    if (!isReady() && state.status !== 'idle') return notReady(rid, 'reindex', t0);
    try {
      var res = D.ingest && D.ingest.rebuild ? D.ingest.rebuild() : null;
      if (!res) {
        D.model.build(NS.Store.allWords(), { source: 'tapin-store' });
        D.index.build(D.model.all());
        D.relations.reset();
        res = { ms: now() - t0, entries: D.model.size() };
      }
      state.status = 'ready';
      if (!state.readyAt) state.readyAt = now();
      return ok({
        entries: D.model.size(),
        buildMs: res.ms || 0,
        indexes: D.index.stats().maps,
        relations: D.relations.built()
      }, rid, 'reindex', t0);
    } catch (err) {
      D.log.error('API_REINDEX_FAILED', '重建索引失败', { error: String((err && err.message) || err) });
      return fail(D.error('INTERNAL_ERROR', '重建索引失败', { error: String((err && err.message) || err) }), rid, 'reindex', t0);
    }
  }

  function versions() {
    var t0 = now();
    var rid = nextId('versions');
    var items = D.ingest.versions();
    return ok({ items: items, total: items.length }, rid, 'versions', t0);
  }

  function stats() {
    var t0 = now();
    var rid = nextId('stats');
    var modelStats = D.model.stats();
    var indexStats = D.index.stats();
    var ingestStats = D.ingest.stats();
    var relStats = D.relations.built() ? D.relations.stats() : { built: false, entries: 0, edges: 0 };
    return ok({
      entries: D.model.size(),
      byLang: modelStats && modelStats.byLang ? modelStats.byLang : null,
      quality: modelStats && modelStats.byQuality ? modelStats.byQuality : null,
      byType: modelStats && modelStats.byType ? modelStats.byType : null,
      aliases: modelStats ? modelStats.withAliases : 0,
      withSources: modelStats ? modelStats.withSources : 0,
      unverified: modelStats ? modelStats.unverified : 0,
      indexes: indexStats,
      imported: ingestStats,
      relations: relStats,
      versions: D.VERSION
    }, rid, 'stats', t0);
  }

  function health() {
    var t0 = now();
    var rid = nextId('health');
    var searches = state.history.filter(function (h) {
      return (h.kind === 'search' || h.kind === 'suggest') && h.status === 'ok';
    });
    var total = 0, max = 0;
    searches.forEach(function (h) { total += h.elapsed; if (h.elapsed > max) max = h.elapsed; });
    var storage = { available: false, key: D.ingest.STORAGE_KEY };
    try {
      var probe = '__tapin_dict_probe__';
      W.localStorage.setItem(probe, '1');
      W.localStorage.removeItem(probe);
      storage.available = true;
    } catch (err) {
      storage.available = false;
      storage.error = String((err && err.message) || err);
    }
    return ok({
      status: state.status,
      ready: isReady(),
      entries: D.model.isReady() ? D.model.size() : 0,
      initMs: state.initMs,
      readyAt: state.readyAt,
      uptime: state.readyAt ? now() - state.readyAt : 0,
      storage: storage,
      indexes: D.index.ready() ? D.index.stats() : null,
      imported: D.ingest.stats(),
      relations: { built: D.relations.built() },
      latency: {
        count: searches.length,
        avg: searches.length ? Math.round(total / searches.length) : 0,
        max: max
      },
      requests: state.history.length,
      lastError: state.lastError,
      versions: D.VERSION
    }, rid, 'health', t0);
  }

  function history(limit) {
    var n = D.util.clamp(limit || 20, 1, HISTORY_LIMIT);
    return state.history.slice(-n);
  }

  /* ------------------------------ 异步包装 ------------------------------ */
  /**
   * 把同步调用放进下一个事件循环，支持 AbortSignal 取消与超时上报。
   * 注意：同步引擎无法在执行中被真正中断；超时按实际耗时判定并返回 TIMEOUT，
   * 调用方应丢弃该结果。
   */
  function defer(handler, opts) {
    var o = opts || {};
    var signal = o.signal || null;
    return new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      var tick = null;
      var startedAt = now();

      function finish(res) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (tick) clearTimeout(tick);
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
        resolve(res);
      }
      function onAbort() {
        var t = now();
        finish(fail(D.error('CANCELLED', '查询已取消'), nextId('async'), 'async', t));
      }
      if (signal && signal.aborted) { onAbort(); return; }
      if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort);
      if (o.timeout && o.timeout > 0) {
        timer = setTimeout(function () {
          var t = now();
          finish(fail(D.error('TIMEOUT', '查询超时', { timeout: o.timeout }), nextId('async'), 'async', startedAt));
        }, o.timeout);
      }
      tick = setTimeout(function () {
        var res;
        try {
          res = handler();
        } catch (err) {
          finish(fail(D.error('INTERNAL_ERROR', '辞书引擎内部错误', { error: String((err && err.message) || err) }),
            nextId('async'), 'async', startedAt));
          return;
        }
        if (o.timeout && now() - startedAt > o.timeout && res.success) {
          finish(fail(D.error('TIMEOUT', '查询超时', { timeout: o.timeout }),
            res.meta.requestId, res.meta.kind, startedAt));
          return;
        }
        finish(res);
      }, 0);
    });
  }

  /* ------------------------------ 导出 ------------------------------ */
  NS.Dict = {
    VERSION: D.VERSION.api,
    init: init,
    initAsync: initAsync,
    warmup: warmup,
    ready: isReady,
    search: search,
    searchAsync: searchAsync,
    suggest: suggest,
    suggestAsync: suggestAsync,
    entry: entry,
    primaryDefinition: primaryDefinition,
    relations: relations,
    importText: importText,
    rollback: rollback,
    reindex: reindex,
    versions: versions,
    stats: stats,
    health: health,
    history: history,
    logs: function (level, limit) { return D.log.list(level, limit); },
    reset: function () {
      state.status = 'idle';
      state.readyAt = 0;
      state.initMs = 0;
      state.lastError = null;
      state.history = [];
    },
    _state: state
  };
})(typeof window !== 'undefined' ? window : global);
