/* TAPIN 知识库后台任务
 * 采集 / 解析 / 校验 / 入库 / 出题 相互独立，串行异步执行，绝不阻塞学习页面。
 * 每个来源独立限速与失败隔离；同一签名任务自动去重；失败可重试。
 */
(function (W) {
  'use strict';
  var S = W.Store;

  var TYPES = ['acquire', 'extract', 'verify', 'ingest', 'generate', 'generate-all'];
  var MAX_TASKS = 120;
  var MAX_LOG = 40;
  var MAX_ATTEMPTS = 2;
  var MIN_INTERVAL = 1600;   // 在线来源最小请求间隔
  var running = false;
  var pumpTimer = null;
  var clockTimer = null;

  function db() { return S.db().kb; }
  function save() { S.save(); }
  function now() { return Date.now(); }
  function hash(s) { return W.KB.hash(s); }
  function clip(s, n) { return W.KB.clip(s, n); }

  function init() {
    var k = db();
    if (!k.tasks) k.tasks = {};
    if (!Array.isArray(k.taskLog)) k.taskLog = [];
    if (!k.schedule) k.schedule = { enabled: false, hour: 3, lastRunDay: '', lastRunAt: 0 };
    if (!k.rate) k.rate = {};
    /* 上次会话中断的任务：标记失败，交给用户决定是否重试 */
    Object.keys(k.tasks).forEach(function (id) {
      var t = k.tasks[id];
      if (t.status === 'running') {
        t.status = 'failed';
        t.error = '上次会话中断';
        t.endedAt = now();
        log('中断', t);
      }
    });
    startClock();
    save();
  }

  function log(note, task) {
    var k = db();
    k.taskLog.unshift({
      at: now(), note: note, id: task ? task.id : '',
      type: task ? task.type : '', status: task ? task.status : '',
      error: task ? (task.error || '') : ''
    });
    if (k.taskLog.length > MAX_LOG) k.taskLog.length = MAX_LOG;
  }

  function signature(type, input) {
    input = input || {};
    return type + '|' + hash([input.sourceId, input.lang, input.materialId, input.itemId, input.limit, (input.titles || []).join(',')].join('|'));
  }

  function tasks(filter) {
    filter = filter || {};
    var list = Object.keys(db().tasks || {}).map(function (id) { return db().tasks[id]; });
    if (filter.type) list = list.filter(function (t) { return t.type === filter.type; });
    if (filter.status) list = list.filter(function (t) { return t.status === filter.status; });
    list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return list;
  }
  function task(id) { return db().tasks[id] || null; }

  function labelOf(type, input) {
    input = input || {};
    var src = input.sourceId ? (W.KB_SOURCE_MAP[input.sourceId] || {}).short || input.sourceId : '';
    if (type === 'acquire') return '采集素材 · ' + (src || input.lang || '');
    if (type === 'extract') return '语言知识提取 · ' + (input.materialId || '');
    if (type === 'verify') return '质量校验 · ' + (input.itemId || '');
    if (type === 'ingest') return '分级入库 · ' + (input.itemId || '');
    if (type === 'generate') return '生成配套练习 · ' + (input.itemId || '');
    if (type === 'generate-all') return '批量生成练习 · ' + (input.lang || '全部');
    return type;
  }

  function enqueue(type, input) {
    var k = db();
    if (TYPES.indexOf(type) < 0) return { ok: false, reason: 'type' };
    input = input || {};
    var sig = signature(type, input);
    var dup = Object.keys(k.tasks).some(function (id) {
      var t = k.tasks[id];
      return t.signature === sig && (t.status === 'queued' || t.status === 'running');
    });
    if (dup) return { ok: false, reason: 'duplicate', duplicate: true };
    if (Object.keys(k.tasks).length >= MAX_TASKS) {
      /* 清理最早的已结束任务，保留运行与待运行任务 */
      var done = tasks().filter(function (t) { return t.status !== 'queued' && t.status !== 'running'; });
      for (var i = 0; i < done.length && Object.keys(k.tasks).length >= MAX_TASKS; i++) delete k.tasks[done[i].id];
    }
    var t = {
      id: 'task-' + (++k.seq) + '-' + hash(sig),
      type: type, signature: sig, input: input, label: labelOf(type, input),
      status: 'queued', createdAt: now(), startedAt: 0, endedAt: 0,
      attempts: 0, maxAttempts: MAX_ATTEMPTS, error: '', result: null
    };
    k.tasks[t.id] = t;
    save();
    pump();
    return { ok: true, task: t };
  }

  function pump() {
    if (running) return;
    var next = tasks({ status: 'queued' }).sort(function (a, b) { return a.createdAt - b.createdAt; })[0];
    if (!next) return;
    running = true;
    next.status = 'running';
    next.startedAt = now();
    next.attempts = (next.attempts || 0) + 1;
    save();
    Promise.resolve().then(function () {
      return runStep(next);
    }).then(function (result) {
      next.result = result || null;
      next.status = 'done';
      next.endedAt = now();
      next.error = '';
      log('完成 · ' + next.label, next);
    }).catch(function (err) {
      next.error = String((err && err.message) || err);
      next.endedAt = now();
      if (next.attempts < next.maxAttempts) {
        next.status = 'queued';
        log('失败待重试 · ' + next.error, next);
      } else {
        next.status = 'failed';
        log('失败 · ' + next.error, next);
      }
    }).then(function () {
      running = false;
      save();
      pumpTimer = setTimeout(pump, 120);
    });
  }

  /* ------------------------------ 采集适配器 ------------------------------ */
  function bundledWords(src, lang) {
    return S.wordsOfLang(lang).filter(function (w) {
      if (!w.example || !w.example.text) return false;
      if (w.example.text.length < 16) return false;
      if (w.custom) return false;
      if (lang === 'ja') return !w.sourceId || w.sourceId === 'jmdict' || w.sourceId === 'jlpt-official-samples';
      return !w.sourceId || w.sourceId === 'cefr-ecdict-ewn';
    });
  }

  function acquireBundled(src, input) {
    var lang = src.lang === 'both' ? (input.lang || 'en') : src.lang;
    var limit = input.limit || 3;
    var pool = bundledWords(src, lang);
    if (!pool.length) return { created: 0, note: '本地授权语料已全部入库' };
    var start = ((db().seq || 0) * 4) % Math.max(1, pool.length);
    var created = 0;
    var ids = [];
    for (var i = 0; i < limit; i++) {
      var group = [];
      for (var j = 0; j < 4; j++) {
        var w = pool[(start + i * 4 + j) % pool.length];
        if (group.indexOf(w) < 0) group.push(w);
      }
      if (group.length < 2) continue;
      var text = group.map(function (x) { return x.example.text; }).join(' ');
      var title = src.short + ' 例句语料 · ' + group.slice(0, 2).map(function (x) { return x.spelling; }).join(' / ');
      var mid = 'mat-' + hash(src.id + '|' + (src.url || '') + '|' + title + '|' + text.slice(0, 80));
      if (W.KB.material(mid)) continue;
      W.KB.addMaterial({
        sourceId: src.id, lang: lang, kind: 'article', title: title,
        url: src.url, author: '', publishedAt: '',
        license: src.license, licenseUrl: src.licenseUrl,
        text: text, excerptAllowed: src.excerptPolicy !== 'knowledge-only'
      });
      created++;
      ids.push(mid);
    }
    return { created: created, scanned: pool.length, ids: ids };
  }

  function waitRate(src) {
    var k = db();
    var last = (k.rate && k.rate[src.id]) || 0;
    var gap = now() - last;
    k.rate[src.id] = now();
    save();
    if (gap >= MIN_INTERVAL) return Promise.resolve();
    return new Promise(function (resolve) {
      setTimeout(resolve, Math.min(MIN_INTERVAL - gap, 4000));
    });
  }

  function wikiMaterials(src, input) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(new Error('离线状态，跳过在线采集'));
    }
    var titles = (input.titles && input.titles.length) ? input.titles : (src.defaultTitles || []);
    if (!titles.length) return Promise.reject(new Error('未指定条目'));
    var api = src.api || ('https://' + src.wikiLang + '.wikipedia.org/w/api.php');
    var qs = '?action=query&format=json&origin=*&prop=extracts&explaintext=1&exintro=1&redirects=1&titles=' +
      encodeURIComponent(titles.slice(0, 3).join('|'));
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
    return waitRate(src).then(function () {
      return fetch(api + qs, { signal: ctrl ? ctrl.signal : undefined });
    }).then(function (r) {
      if (!r.ok) throw new Error('Wikipedia HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      if (tm) clearTimeout(tm);
      var pages = data && data.query && data.query.pages ? Object.keys(data.query.pages).map(function (k) {
        return data.query.pages[k];
      }) : [];
      var created = 0;
      var ids = [];
      pages.forEach(function (p) {
        if (!p || !p.extract || p.extract.length < 80) return;
        var url = 'https://' + src.wikiLang + '.wikipedia.org/wiki/' + encodeURIComponent(p.title);
        var mid = 'mat-' + hash(src.id + '|' + url + '|' + p.title + '|' + String(p.extract).slice(0, 80));
        if (W.KB.material(mid)) return;
        W.KB.addMaterial({
          sourceId: src.id, lang: src.lang, kind: 'article', title: p.title,
          url: url, license: src.license, licenseUrl: src.licenseUrl,
          text: p.extract, excerptAllowed: true
        });
        created++;
        ids.push(mid);
      });
      return { created: created, pages: pages.length, ids: ids };
    }).catch(function (err) {
      if (tm) clearTimeout(tm);
      throw err;
    });
  }

  function acquire(src, input) {
    if (!src) throw new Error('来源不存在');
    if (!src.enabled) throw new Error('来源已停用');
    if (src.adapter === 'manual') {
      W.KB.markSource(src.id, { lastAt: now(), lastStatus: 'manual', lastError: '' });
      return { manual: true, created: 0, note: '该来源仅支持手动导入' };
    }
    if (src.adapter === 'editorial') {
      return { created: 0, note: '编辑整理内容无需采集' };
    }
    var p = src.adapter === 'wikipedia' ? wikiMaterials(src, input)
      : Promise.resolve(acquireBundled(src, input));
    return p.then(function (res) {
      W.KB.markSource(src.id, {
        lastAt: now(), lastStatus: 'ok', lastError: '',
        lastCreated: res.created || 0
      });
      W.KB.audit('acquire', src.id, '采集完成，新增素材 ' + (res.created || 0) + ' 条');
      return res;
    }).catch(function (err) {
      W.KB.markSource(src.id, { lastAt: now(), lastStatus: 'error', lastError: String(err.message || err) });
      throw err;
    });
  }

  /* ------------------------------ 任务执行 ------------------------------ */
  function runStep(t) {
    var input = t.input || {};
    if (t.type === 'acquire') {
      var src = W.KB.source(input.sourceId);
      return acquire(src, input).then(function (res) {
        (res.ids || []).forEach(function (mid) { enqueue('extract', { materialId: mid }); });
        res.materials = (res.ids || []).length;
        if (res.created && src && src.corpus && input.generate !== false) {
          enqueue('generate-all', { lang: src.lang === 'both' ? input.lang : src.lang });
        }
        return res;
      });
    }
    if (t.type === 'extract') {
      var mat = W.KB.material(input.materialId);
      if (!mat) return Promise.resolve({ skipped: true, note: '素材不存在' });
      return W.KB.extractMaterial(input.materialId).then(function (ids) {
        ids.forEach(function (id) { enqueue('verify', { itemId: id }); });
        return { items: ids.length, ids: ids.slice(0, 20) };
      });
    }
    if (t.type === 'verify') {
      var r = W.KB.verifyItem(input.itemId);
      if (!r) return { skipped: true, note: '条目不存在' };
      if (r.status === 'verified') enqueue('ingest', { itemId: input.itemId });
      return { status: r.status, checks: (r.checks || []).filter(function (c) { return !c.ok; }).map(function (c) { return c.label; }) };
    }
    if (t.type === 'ingest') {
      var pub = W.KB.publishItem(input.itemId);
      if (pub.ok) {
        enqueue('generate', { itemId: input.itemId });
        return { published: true };
      }
      return { published: false, reason: pub.reason || pub.status };
    }
    if (t.type === 'generate') {
      if (!W.KBGen) return { skipped: true };
      return W.KBGen.generateFor(input.itemId);
    }
    if (t.type === 'generate-all') {
      if (!W.KBGen) return { skipped: true };
      return W.KBGen.generateAll(input.lang);
    }
    return { skipped: true, note: '未知任务类型' };
  }

  function retry(id) {
    var t = task(id);
    if (!t) return { ok: false, reason: 'missing' };
    if (t.status === 'running' || t.status === 'queued') return { ok: false, reason: 'active' };
    t.status = 'queued';
    t.attempts = 0;
    t.error = '';
    t.endedAt = 0;
    save();
    pump();
    return { ok: true, task: t };
  }

  function cancel(id) {
    var t = task(id);
    if (!t) return { ok: false, reason: 'missing' };
    if (t.status !== 'queued') return { ok: false, reason: 'not-queued' };
    t.status = 'canceled';
    t.endedAt = now();
    log('已取消', t);
    save();
    return { ok: true };
  }

  function clearDone() {
    var k = db();
    tasks().forEach(function (t) {
      if (t.status === 'done' || t.status === 'failed' || t.status === 'canceled') delete k.tasks[t.id];
    });
    save();
    return tasks();
  }

  function status() {
    var list = tasks();
    var by = { queued: 0, running: 0, done: 0, failed: 0, canceled: 0 };
    list.forEach(function (t) { by[t.status] = (by[t.status] || 0) + 1; });
    return {
      by: by, total: list.length, running: running,
      active: by.queued + by.running,
      last: db().taskLog[0] || null
    };
  }

  /* ------------------------------ 调度 ------------------------------ */
  function runIncremental(opts) {
    opts = opts || {};
    var out = [];
    var list = W.KB.sources().filter(function (s) {
      if (!s.enabled || s.adapter === 'editorial' || s.adapter === 'manual') return false;
      if (opts.lang && s.lang !== opts.lang && s.lang !== 'both') return false;
      if (opts.sourceId && s.id !== opts.sourceId) return false;
      return true;
    });
    if (!list.length) return { queued: 0 };
    list.forEach(function (s) {
      var r = enqueue('acquire', {
        sourceId: s.id, lang: opts.lang || (s.lang === 'both' ? 'en' : s.lang),
        limit: opts.limit || 2, titles: opts.titles || null
      });
      if (r.ok) out.push(r.task.id);
    });
    if (W.KBGen && (opts.lang || true)) {
      var g = enqueue('generate-all', { lang: opts.lang || '' });
      if (g.ok) out.push(g.task.id);
    }
    db().schedule.lastRunAt = now();
    save();
    return { queued: out.length, ids: out };
  }

  function startClock() {
    if (clockTimer) return;
    clockTimer = setInterval(function () {
      try { tick(); } catch (e) { /* noop */ }
    }, 60000);
  }

  function tick() {
    var k = db();
    var sc = k.schedule || {};
    if (!sc.enabled) return;
    var d = new Date();
    var day = S.todayKey(d.getTime());
    if (sc.lastRunDay === day) return;
    if (d.getHours() < (sc.hour == null ? 3 : sc.hour)) return;
    sc.lastRunDay = day;
    save();
    runIncremental({ limit: 2 });
  }

  function setSchedule(patch) {
    var sc = db().schedule || (db().schedule = {});
    Object.assign(sc, patch || {});
    save();
    tick();
    return sc;
  }

  W.KBTasks = {
    init: init,
    enqueue: enqueue,
    pump: pump,
    tasks: tasks,
    task: task,
    retry: retry,
    cancel: cancel,
    clearDone: clearDone,
    status: status,
    log: function () { return db().taskLog.slice(); },
    runIncremental: runIncremental,
    setSchedule: setSchedule,
    schedule: function () { return db().schedule; },
    tick: tick,
    types: TYPES
  };
})(window.WF = window.WF || {});
