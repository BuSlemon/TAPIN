/* TAPIN 考试语料运行时
 * 职责：独立任务队列（持久化）、用户资料上传解析、词汇候选抽取、人工审核、
 *       来源状态覆盖、考试专项练习。与学习/复习/结算状态完全隔离。
 * 说明：官方 PDF 的下载、版面解析与 OCR 在构建期完成（tools/jlpt）；
 *       浏览器端只能读取真实产物，并解析用户上传的文本类资料。
 */
(function (W) {
  'use strict';

  var U = W.U;
  var KEY = 'wordflow.exam.v1';
  var VERSION = 1;
  var MAX_TASKS = 60;
  var MAX_REVIEW = 800;
  var MAX_LOG = 120;

  var db = null;
  var subs = [];

  function now() { return Date.now(); }
  function uid(p) { return (p || 'etask') + '-' + now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }

  function blank() {
    return {
      version: VERSION,
      createdAt: now(),
      sourceState: {},      // sourceId -> { state, at, note }
      uploads: {},          // sha256 -> taskId（幂等）
      tasks: [],
      decisions: {},        // reviewItemId -> { status, at, wordId, note }
      grammarApproved: {},  // pattern -> {...}
      logs: [],
      plans: [],
      practice: null
    };
  }

  function load() {
    if (db) return db;
    try {
      var raw = localStorage.getItem(KEY);
      db = raw ? JSON.parse(raw) : blank();
    } catch (e) {
      db = blank();
    }
    if (!db || db.version !== VERSION) db = blank();
    db.sourceState = db.sourceState || {};
    db.uploads = db.uploads || {};
    db.tasks = db.tasks || [];
    db.decisions = db.decisions || {};
    db.grammarApproved = db.grammarApproved || {};
    db.logs = db.logs || [];
    db.plans = db.plans || [];
    return db;
  }

  var saveTimer = null;
  function save() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* 超限时保留内存态 */ }
    }, 60);
  }
  function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* noop */ }
  }

  function log(kind, detail, extra) {
    load();
    db.logs.push(Object.assign({ at: now(), kind: kind, detail: detail }, extra || {}));
    if (db.logs.length > MAX_LOG) db.logs = db.logs.slice(-MAX_LOG);
    save();
  }

  function subscribe(fn) {
    subs.push(fn);
    return function () {
      var i = subs.indexOf(fn);
      if (i >= 0) subs.splice(i, 1);
    };
  }
  function emit(reason) {
    subs.slice().forEach(function (fn) {
      try { fn(reason); } catch (e) { console.warn('[exam] subscriber error', e); }
    });
  }

  function meta() { return W.JLPT_EXAM || null; }

  /* ------------------------------ 来源 ------------------------------ */
  function sources() {
    load();
    var m = meta();
    if (!m) return [];
    return (m.sources || []).map(function (s) {
      var o = db.sourceState[s.id] || {};
      return Object.assign({}, s, {
        state: o.state || null,
        stateAt: o.at || null,
        stateNote: o.note || null,
        effectiveStatus: o.state || s.status || 'registered'
      });
    });
  }

  function setSourceState(id, state, note) {
    load();
    if (!state) delete db.sourceState[id];
    else db.sourceState[id] = { state: state, at: now(), note: note || null };
    log('source', '来源状态更新', { sourceId: id, state: state, note: note || null });
    save();
    emit('source');
    return db.sourceState[id] || null;
  }

  /* 导出采集清单：构建期按此清单执行增量采集（暂停的来源会被跳过） */
  function exportManifest() {
    load();
    var m = meta();
    var list = (m.sources || []).map(function (s) {
      var o = db.sourceState[s.id] || {};
      return {
        id: s.id, url: s.url, level: s.level, year: s.year,
        fileName: s.fileName, license: s.license,
        sha256: s.sha256, state: o.state || 'active'
      };
    });
    return {
      generatedAt: new Date().toISOString(),
      command: 'python tools/jlpt/collect.py --retry-failed',
      sources: list
    };
  }

  /* ------------------------------ 任务 ------------------------------ */
  function tasks() {
    load();
    return db.tasks.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  function task(id) {
    load();
    for (var i = 0; i < db.tasks.length; i++) if (db.tasks[i].id === id) return db.tasks[i];
    return null;
  }

  function updateTask(id, patch) {
    var t = task(id);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: now() });
    save();
    emit('task');
    return t;
  }

  function cancelTask(id) {
    var t = task(id);
    if (!t || t.status === 'completed' || t.status === 'failed' || t.status === 'canceled') return false;
    t.cancelRequested = true;
    if (t.status === 'queued' || t.status === 'needs-ocr') {
      t.status = 'canceled';
      t.finishedAt = now();
      t.message = '已取消';
    }
    log('task', '取消任务', { taskId: id });
    save();
    emit('task');
    return true;
  }

  function retryTask(id) {
    var t = task(id);
    if (!t || !t.retryable) return false;
    t.status = 'queued';
    t.error = null;
    t.message = '等待处理';
    t.cancelRequested = false;
    t.attempts = (t.attempts || 0) + 1;
    save();
    log('task', '重试任务', { taskId: id, attempts: t.attempts });
    pump();
    return true;
  }

  function clearFinished() {
    load();
    db.tasks = db.tasks.filter(function (t) {
      return !(t.status === 'completed' || t.status === 'failed' || t.status === 'canceled');
    });
    save();
    emit('task');
  }

  function enqueueFile(file, meta) {
    load();
    if (!file) return Promise.reject(new Error('empty-file'));
    meta = meta || {};
    return hashFile(file).then(function (hash) {
      /* 幂等：同一文件重复上传直接复用已有任务，不重复解析 */
      var exists = db.uploads[hash];
      if (exists && task(exists)) {
        var t0 = task(exists);
        /* 刷新/失败后重新上传同一文件：哈希幂等，直接续跑原任务 */
        if (t0.status === 'failed' || t0.status === 'canceled' || t0.status === 'needs-ocr' ||
            t0.status === 'paused' || t0.status === 'queued') {
          fileCache[hash] = file;
          t0.status = 'queued';
          t0.step = 'queued';
          t0.message = '等待处理';
          t0.progress = 0;
          t0.error = null;
          t0.cancelRequested = false;
          t0.retryable = false;
          t0.finishedAt = 0;
          t0.attempts = (t0.attempts || 0) + 1;
          save();
          log('upload', '重新上传，恢复任务', { taskId: t0.id, fileName: file.name, attempts: t0.attempts });
          emit('task');
          pump();
          return { duplicate: false, resumed: true, task: t0 };
        }
        log('upload', '重复上传已忽略（哈希相同）', { taskId: t0.id, fileName: file.name });
        emit('task');
        return { duplicate: true, task: t0 };
      }
      var t = {
        id: uid('upload'),
        kind: 'upload',
        fileName: file.name,
        size: file.size,
        mime: file.type || '',
        sha256: hash,
        meta: {
          title: meta.title || file.name,
          level: meta.level || '',
          year: meta.year || null,
          license: meta.license || 'usage-unconfirmed',
          source: meta.source || '用户上传'
        },
        status: 'queued',
        step: 'queued',
        message: '等待处理',
        progress: 0,
        warnings: [],
        result: null,
        error: null,
        retryable: false,
        attempts: 1,
        createdAt: now(),
        updatedAt: now(),
        startedAt: 0,
        finishedAt: 0
      };
      db.tasks.push(t);
      db.uploads[hash] = t.id;
      if (db.tasks.length > MAX_TASKS) {
        var finished = db.tasks.filter(function (x) { return x.finishedAt; })
          .sort(function (a, b) { return a.finishedAt - b.finishedAt; });
        while (db.tasks.length > MAX_TASKS && finished.length) {
          var drop = finished.shift();
          db.tasks = db.tasks.filter(function (x) { return x.id !== drop.id; });
        }
      }
      db.fileCache = db.fileCache || {};
      db.fileCache[hash] = { name: file.name };
      fileCache[hash] = file;
      save();
      log('upload', '登记上传资料', { taskId: t.id, fileName: file.name, size: file.size });
      emit('task');
      pump();
      return { duplicate: false, task: t };
    });
  }

  function hashFile(file) {
    if (!(W.crypto && W.crypto.subtle) && typeof crypto !== 'undefined' && crypto.subtle) W.crypto = crypto;
    if (!W.crypto || !W.crypto.subtle || !W.crypto.subtle.digest) {
      /* 无 SubtleCrypto 时用名称+大小+修改时间做退化指纹（仍可幂等） */
      var s = file.name + '|' + file.size + '|' + (file.lastModified || 0);
      var h = 0;
      for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
      return Promise.resolve('weak-' + (h >>> 0).toString(16) + '-' + file.size);
    }
    return file.arrayBuffer().then(function (buf) {
      return W.crypto.subtle.digest('SHA-256', buf);
    }).then(function (digest) {
      return Array.prototype.map.call(new Uint8Array(digest), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  var fileCache = {};

  /* 让出主线程一帧：解析/抽取再快，也保证界面能看到真实进度变化 */
  function nextFrame() {
    return new Promise(function (res) { setTimeout(res, 16); });
  }

  /* 用户上传任务状态机：reading → parsing → extracting → completed
     所有进度写入独立任务记录（wordflow.exam.v1），刷新后仍可从队列恢复 */
  function processTask(t) {
    var file = fileCache[t.sha256];
    if (!file) {
      updateTask(t.id, {
        status: 'failed', step: 'failed', progress: 0, finishedAt: now(),
        message: '文件句柄已失效（刷新后无法继续读取原文件），请重新上传；哈希一致的已完成任务会直接复用',
        error: { code: 'file-gone', message: 'file handle lost' }, retryable: false
      });
      log('task', '任务失败：文件句柄丢失', { taskId: t.id, fileName: t.fileName });
      return Promise.resolve();
    }
    updateTask(t.id, {
      status: 'reading', step: 'reading', progress: 10,
      message: '正在读取文件', startedAt: t.startedAt || now(), error: null
    });
    return readFileText(file).then(function (text) {
      if (t.cancelRequested) throw { code: 'canceled' };
      var chars = String(text || '').trim().length;
      if (chars < 20) throw { code: 'empty-text', message: '未提取到有效文本（可能为扫描件、加密或空文件）' };
      step(t, 'parsing', '正在识别题目结构', 45);
      return nextFrame().then(function () {
        if (t.cancelRequested) throw { code: 'canceled' };
        var parsed = parseQuestions(text);
        step(t, 'extracting', '正在抽取词汇', 72);
        return extractWordsChunked(text, 240, function (p) {
          if (!t.cancelRequested) {
            updateTask(t.id, {
              progress: 72 + Math.round(p * 22),
              message: '正在抽取词汇 ' + Math.round(p * 100) + '%'
            });
          }
        }).then(function (vocab) {
          if (t.cancelRequested) throw { code: 'canceled' };
          var warnings = [];
          if (!parsed.questions.length) warnings.push('未识别到题目结构，仅完成词汇抽取');
          if (parsed.questions.length && !parsed.hasAnswerTable) warnings.push('未找到答案表，题目答案留空');
          var result = {
            chars: chars,
            questions: parsed.questions.length,
            answered: parsed.answered,
            hasAnswerTable: parsed.hasAnswerTable,
            matched: vocab.matched.length,
            matchedTop: vocab.matched.slice(0, 30),
            candidates: vocab.candidates.slice(0, 60)
          };
          updateTask(t.id, {
            status: 'completed', step: 'completed', progress: 100,
            message: result.questions
              ? '完成：识别 ' + result.questions + ' 题（关联答案 ' + result.answered + '），命中词条 ' + result.matched + '，新词候选 ' + result.candidates.length
              : '完成：文本 ' + chars + ' 字，命中词条 ' + result.matched + '，新词候选 ' + result.candidates.length,
            warnings: warnings, result: result, finishedAt: now()
          });
          log('task', '任务完成', {
            taskId: t.id, fileName: t.fileName,
            questions: result.questions, matched: result.matched, candidates: result.candidates.length
          });
        });
      });
    }).catch(function (err) {
      var code = (err && err.code) || 'error';
      if (code === 'canceled') {
        updateTask(t.id, { status: 'canceled', step: 'canceled', message: '已取消', finishedAt: now() });
        log('task', '任务已取消', { taskId: t.id });
        return;
      }
      var needsOcr = code === 'image-ocr' || code === 'pdf-cid';
      var msg = (err && err.message) || '处理失败';
      if (needsOcr) msg += '；请使用离线管线：python tools/jlpt/ocr.py --input <文件>';
      updateTask(t.id, {
        status: needsOcr ? 'needs-ocr' : 'failed',
        step: needsOcr ? 'needs-ocr' : 'failed',
        progress: 0, message: msg, finishedAt: now(),
        error: { code: code, message: msg }, retryable: !needsOcr && code !== 'docx-unsupported'
      });
      log('task', needsOcr ? '任务需离线 OCR' : '任务失败', { taskId: t.id, code: code });
    });
  }

  /* 任务并发上限：独立任务各自持有状态，同时最多处理 2 个，超出排队 */
  var running = {};
  var MAX_CONCURRENT = 2;

  function pump() {
    load();
    var slots = MAX_CONCURRENT - Object.keys(running).length;
    if (slots <= 0) return;
    var started = 0;
    for (var i = 0; i < db.tasks.length && started < slots; i++) {
      var t = db.tasks[i];
      if (t.status !== 'queued' || running[t.id]) continue;
      running[t.id] = true;
      started++;
      (function (taskRef) {
        processTask(taskRef).catch(function (err) {
          console.warn('[exam] task failed', err);
        }).then(function () {
          delete running[taskRef.id];
          if (db.tasks.some(function (x) { return x.status === 'queued'; })) pump();
        });
      })(t);
    }
  }

  function step(t, key, message, progress) {
    if (t.cancelRequested) throw { code: 'canceled' };
    updateTask(t.id, { status: key, step: key, message: message, progress: progress, startedAt: t.startedAt || now() });
  }

  function readFileText(file) {
    var name = (file.name || '').toLowerCase();
    var ext = name.split('.').pop();
    if (/^(txt|md|csv|tsv|json|srt|log)$/.test(ext) || /^text\//.test(file.type)) {
      return file.text();
    }
    if (/^(html|htm)$/.test(ext) || /html/.test(file.type)) {
      return file.text().then(function (html) {
        try {
          var doc = new DOMParser().parseFromString(html, 'text/html');
          doc.querySelectorAll('script,style,noscript').forEach(function (n) { n.remove(); });
          return doc.body ? doc.body.innerText || doc.body.textContent : '';
        } catch (e) {
          return html.replace(/<[^>]+>/g, '\n');
        }
      });
    }
    if (ext === 'docx') return readDocx(file);
    if (ext === 'pdf' || /pdf/.test(file.type)) return readPdf(file);
    if (/^(png|jpg|jpeg|webp|bmp|gif|tif|tiff)$/.test(ext) || /^image\//.test(file.type)) {
      return Promise.reject({ code: 'image-ocr', message: '图片需离线 OCR' });
    }
    return file.text();
  }

  function readDocx(file) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject({ code: 'docx-unsupported', message: '当前浏览器不支持 DOCX 解压' });
    }
    return file.arrayBuffer().then(function (buf) {
      return unzipEntry(buf, 'word/document.xml').then(function (xml) {
        if (!xml) throw { code: 'docx-empty', message: 'DOCX 中未找到正文' };
        var text = xml
          .replace(/<w:tab[^>]*\/>/g, '\t')
          .replace(/<\/w:p>/g, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
        return text;
      });
    });
  }

  function unzipEntry(buf, want) {
    var dv = new DataView(buf);
    var pos = 0;
    function walk() {
      if (pos + 30 > buf.byteLength) return Promise.resolve('');
      if (dv.getUint32(pos, true) !== 0x04034b50) {
        pos++;
        return walk();
      }
      var method = dv.getUint16(pos + 8, true);
      var csize = dv.getUint32(pos + 18, true);
      var nlen = dv.getUint16(pos + 26, true);
      var elen = dv.getUint16(pos + 28, true);
      var name = new TextDecoder().decode(new Uint8Array(buf, pos + 30, nlen));
      var start = pos + 30 + nlen + elen;
      if (!csize) return Promise.resolve('');  // data descriptor 或不支持的分卷
      var raw = new Uint8Array(buf, start, csize);
      pos = start + csize;
      if (name !== want) return walk();
      if (method === 0) return Promise.resolve(new TextDecoder().decode(raw));
      if (method !== 8) return Promise.resolve('');
      var stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).arrayBuffer().then(function (out) {
        return new TextDecoder().decode(out);
      });
    }
    return walk();
  }

  function readPdf(file) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      var latin = new TextDecoder('latin1').decode(bytes);
      var texts = [];
      var re = /stream\r?\n([\s\S]*?)endstream/g;
      var m;
      while ((m = re.exec(latin)) && texts.length < 200) {
        var chunk = m[1];
        var plain = chunk;
        var jp = (plain.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
        if (!jp) {
          try {
            var bin = new Uint8Array(chunk.length);
            for (var i = 0; i < chunk.length; i++) bin[i] = chunk.charCodeAt(i) & 0xff;
            // 同步 inflate 不可用，保留原始字符串交给下方 Tj 提取
            plain = chunk;
          } catch (e) { /* noop */ }
        }
        var sre = /\((?:\\.|[^\\)])*\)/g;
        var sm;
        while ((sm = sre.exec(plain))) {
          var s = sm[0].slice(1, -1)
            .replace(/\\([nrtbf()\\])/g, function (_, c) {
              return { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[c] || c;
            });
          if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(s)) texts.push(s);
        }
      }
      var out = texts.join('\n');
      var jcount = (out.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
      if (jcount < 80) {
        throw { code: 'pdf-cid', message: 'PDF 使用嵌入 CID 字体，浏览器无法可靠抽取文字层' };
      }
      return out;
    });
  }

  /* ------------------------------ 题目启发式解析 ------------------------------ */
  var ANS_HEAD = /^(?:答え|答案|正解|解答)\s*[:：]?\s*(.*)$/;

  function parseAnswerTokens(line, answers) {
    var tokens = String(line).match(/[1-4１-４]/g) || [];
    tokens.forEach(function (x) {
      answers.push(parseInt(x.replace(/[１-４]/g, function (c) { return String(c.charCodeAt(0) - 0xFEE0); }), 10));
    });
  }

  function parseQuestions(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var questions = [];
    var answers = [];
    var cur = null;
    var mode = 'question';

    function push() {
      if (cur && cur.stem && cur.options.length >= 2) {
        cur.answer = null;
        questions.push(cur);
      }
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      /* 章节标题不计入题目内容 */
      if (/^問題\s*[0-9０-９]+/.test(line)) { push(); continue; }
      if (mode === 'answer') {
        if (ANS_HEAD.test(line) || /^[0-9１-４1-4\s、,，]+$/.test(line)) parseAnswerTokens(line, answers);
        continue;
      }
      var ah = line.match(ANS_HEAD);
      if (ah) { mode = 'answer'; if (ah[1]) parseAnswerTokens(ah[1], answers); continue; }

      /* 选项标记：数字或アイウエオ，必须与当前题已有选项数衔接，避免和新题号混淆 */
      var om = line.match(/^([1-4１-４]|[アイウエオ])\s*[.．、)）]\s*(.+)$/);
      if (om && cur && cur.options.length < 4) {
        var oi = /[アイウエオ]/.test(om[1]) ? 'アイウエオ'.indexOf(om[1]) + 1
          : parseInt(om[1].replace(/[１-４]/g, function (c) { return String(c.charCodeAt(0) - 0xFEE0); }), 10);
        if (oi === cur.options.length + 1) {
          cur.options.push(om[2].trim());
          continue;
        }
      }
      var qm = line.match(/^(?:問\s*)?([0-9０-９]{1,3})\s*[.．、)）]\s*(.+)$/);
      if (qm && qm[2].length > 1) {
        push();
        cur = { number: parseInt(qm[1].replace(/[０-９]/g, function (c) { return String(c.charCodeAt(0) - 0xFEE0); }), 10), stem: qm[2], options: [] };
        continue;
      }
      if (cur) {
        if (cur.options.length) cur.options[cur.options.length - 1] += line;
        else cur.stem += line;
      }
    }
    push();
    /* 答案表通常在题目之后：统一在扫描完答案表后再回填，避免分页/顺序导致错位 */
    questions.forEach(function (q, i) { q.answer = answers[i] || null; });
    var answered = questions.filter(function (q) {
      return q.answer && q.options[q.answer - 1];
    }).length;
    return {
      questions: questions.filter(function (q) { return q.options.length >= 2 && q.stem; }),
      total: questions.length,
      answered: answered,
      hasAnswerTable: answers.length > 0
    };
  }

  /* ------------------------------ 词汇抽取（规则分词 + 词典匹配） ------------------------------ */
  var dictIndex = null;

  function buildDictIndex() {
    if (dictIndex) return dictIndex;
    var words = W.Store.allWords().filter(function (w) { return w.lang === 'ja'; });
    var bySpell = {};
    var byLen = {};
    var maxLen = 1;
    words.forEach(function (w) {
      (bySpell[w.spelling] = bySpell[w.spelling] || []).push(w);
      if (w.kana && w.kana !== w.spelling) (bySpell[w.kana] = bySpell[w.kana] || []).push(w);
    });
    Object.keys(bySpell).forEach(function (key) {
      var n = key.length;
      (byLen[n] = byLen[n] || {})[key] = 1;
      if (n > maxLen) maxLen = n;
    });
    dictIndex = { bySpell: bySpell, byLen: byLen, maxLen: maxLen };
    return dictIndex;
  }

  var JA_RUN = /[\u3040-\u30ff\u4e00-\u9fff々〆ヶ]+/g;

  /* 最长匹配：按长度分桶，单次最多 maxLen 次哈希查询；大资料也保持线性开销 */
  function matchAt(run, i, idx) {
    var max = Math.min(idx.maxLen, run.length - i);
    for (var len = max; len >= 1; len--) {
      var sub = run.substr(i, len);
      if (idx.byLen[len] && idx.byLen[len][sub]) return sub;
    }
    return null;
  }

  function scanRun(run, idx, counts, unknown) {
    var i = 0;
    while (i < run.length) {
      var hit = matchAt(run, i, idx);
      if (hit) {
        var w = idx.bySpell[hit][0];
        counts[w.id] = counts[w.id] || { word: w, n: 0 };
        counts[w.id].n++;
        i += hit.length;
      } else {
        var start = i;
        i++;
        while (i < run.length && !matchAt(run, i, idx)) i++;
        var seg = run.slice(start, i);
        if (seg.length >= 2) unknown[seg] = (unknown[seg] || 0) + 1;
      }
    }
  }

  function packWords(counts, unknown, limit) {
    limit = limit || 240;
    var matched = Object.keys(counts).map(function (id) {
      return { wordId: id, spelling: counts[id].word.spelling, kana: counts[id].word.kana, pos: counts[id].word.pos, count: counts[id].n };
    }).sort(function (a, b) { return b.count - a.count; }).slice(0, limit);
    var candidates = Object.keys(unknown).map(function (s) {
      return { spelling: s, count: unknown[s] };
    }).sort(function (a, b) { return b.count - a.count; }).slice(0, limit);
    return { matched: matched, candidates: candidates };
  }

  function extractWords(text, limit) {
    var idx = buildDictIndex();
    var counts = {};
    var unknown = {};
    (String(text || '').match(JA_RUN) || []).forEach(function (run) {
      scanRun(run, idx, counts, unknown);
    });
    return packWords(counts, unknown, limit);
  }

  /* 大型资料分片抽取：按字数预算让出主线程，进度是真实扫描进度 */
  function extractWordsChunked(text, limit, onProgress) {
    var idx = buildDictIndex();
    var counts = {};
    var unknown = {};
    var runs = String(text || '').match(JA_RUN) || [];
    var pos = 0;
    function slice() {
      var budget = 0;
      while (pos < runs.length && budget < 800) {
        scanRun(runs[pos], idx, counts, unknown);
        budget += runs[pos].length;
        pos++;
      }
      if (onProgress) onProgress(runs.length ? pos / runs.length : 1);
      if (pos < runs.length) return nextFrame().then(slice);
      return Promise.resolve(packWords(counts, unknown, limit));
    }
    return slice();
  }

  /* ------------------------------ 审核 ------------------------------ */
  function reviewItems(filter) {
    load();
    filter = filter || {};
    var m = meta();
    if (!m) return [];
    var out = [];
    (m.review.newWords || []).forEach(function (it) {
      var d = db.decisions['nw:' + it.id];
      var status = d ? d.status : (it.reviewStatus === 'linked' ? 'linked' : 'pending');
      if (status === 'auto-imported') status = 'imported';
      out.push({
        id: 'nw:' + it.id,
        kind: 'word',
        baseId: it.id,
        spelling: it.spelling,
        kana: it.kana,
        pos: it.pos,
        level: it.level,
        levels: it.levels || [],
        types: it.types || [],
        zh: (d && d.zh) || it.zh || '',
        defEn: (it.senses && it.senses[0] && it.senses[0].def_en) || '',
        confidence: it.confidence,
        flags: it.flags || [],
        count: (it.exam && it.exam[3]) || 0,
        questions: (it.exam && it.exam[4]) || 0,
        roles: it.exam && it.exam[2]
          ? { stem: it.exam[2][0], option: it.exam[2][1], answer: it.exam[2][2] } : null,
        linkedWordId: it.linkedWordId,
        source: it.source,
        license: it.license,
        materials: it.materials || [],
        status: status,
        note: d && d.note || ''
      });
    });
    (m.grammar.candidates || []).forEach(function (c) {
      var key = 'gc:' + c.pattern;
      var d = db.decisions[key];
      out.push({
        id: key, kind: 'grammar', pattern: c.pattern, count: c.count,
        levels: c.levels || [], types: c.types || [],
        confidence: c.confidence || 'C', status: d ? d.status : 'pending',
        note: d && d.note || ''
      });
    });
    (m.grammar.collocations || []).forEach(function (c) {
      var key = 'cl:' + c.noun + c.particle + c.verb;
      var d = db.decisions[key];
      out.push({
        id: key, kind: 'collocation', phrase: c.noun + c.particle + c.verb,
        count: c.count, levels: c.levels || [],
        confidence: c.confidence || 'C', status: d ? d.status : 'pending',
        note: d && d.note || ''
      });
    });
    /* 用户上传产生的候选 */
    (db.tasks || []).forEach(function (t) {
      if (!t.result) return;
      var meta = t.meta || {};
      (t.result.candidates || []).forEach(function (c, i) {
        var key = 'up:' + t.id + ':' + i;
        var d = db.decisions[key];
        out.push({
          id: key, kind: 'upload', spelling: c.spelling, kana: '', pos: '',
          count: c.count, confidence: 'C', status: d ? d.status : 'pending',
          source: (meta.source || '用户上传') + '：' + t.fileName,
          license: meta.license === 'owned' ? '用户声明有权使用（待核验）'
            : meta.license === 'open' ? '开放许可（待核验）'
              : '仅内部分析（未确认权利）',
          taskId: t.id, note: d && d.note || ''
        });
      });
    });
    if (filter.status) out = out.filter(function (x) { return x.status === filter.status; });
    if (filter.kind) out = out.filter(function (x) { return x.kind === filter.kind; });
    /* 待处理优先；同状态按条目类型（词汇→上传→语法→搭配）与出现次数排序 */
    var kindOrder = { word: 0, upload: 1, grammar: 2, collocation: 3 };
    out.sort(function (a, b) {
      var ap = a.status === 'pending' ? 0 : 1;
      var bp = b.status === 'pending' ? 0 : 1;
      if (ap !== bp) return ap - bp;
      var ak = kindOrder[a.kind] == null ? 9 : kindOrder[a.kind];
      var bk = kindOrder[b.kind] == null ? 9 : kindOrder[b.kind];
      if (ak !== bk) return ak - bk;
      return (b.count || 0) - (a.count || 0);
    });
    return out;
  }

  function decide(id, action, patch) {
    load();
    patch = patch || {};
    var rec = db.decisions[id] || {};
    rec.status = action;
    rec.at = now();
    if (patch.zh) rec.zh = patch.zh;
    if (patch.pos) rec.pos = patch.pos;
    if (patch.note) rec.note = patch.note;
    if (patch.wordId) rec.wordId = patch.wordId;

    if (action === 'approved') {
      var all = reviewItems();
      var item = null;
      for (var i = 0; i < all.length; i++) if (all[i].id === id) { item = all[i]; break; }
      if (item && (item.kind === 'word' || item.kind === 'upload')) {
        var def = patch.zh || item.zh;
        if (!def) return { ok: false, reason: 'need-zh' };
        var r = W.Store.addCustomWord({
          lang: 'ja', spelling: item.spelling, kana: item.kana,
          pos: patch.pos || item.pos || '未标注', level: item.level || '考试',
          def: def
        });
        if (r.ok) rec.wordId = r.word.id;
        else if (r.reason === 'duplicate') rec.wordId = r.word.id;
      }
      if (item && item.kind === 'grammar') {
        db.grammarApproved[item.pattern] = {
          pattern: item.pattern, levels: item.levels, count: item.count,
          at: now(), status: 'approved'
        };
      }
    }
    db.decisions[id] = rec;
    log('review', '审核操作：' + action, { itemId: id, note: patch.note || null });
    save();
    emit('review');
    return { ok: true, decision: rec };
  }

  function reviewStats() {
    var all = reviewItems();
    var st = { total: all.length, pending: 0, approved: 0, ignored: 0, flagged: 0, merged: 0, linked: 0, imported: 0 };
    all.forEach(function (x) {
      if (st[x.status] === undefined) st[x.status] = 0;
      st[x.status]++;
    });
    return st;
  }

  /* ------------------------------ 计划与练习 ------------------------------ */
  function createPlan(filter) {
    load();
    filter = filter || {};
    var words = W.Store.examWords({
      lang: 'ja', level: filter.level, type: filter.type,
      material: filter.material, role: filter.role, minCount: filter.minCount
    });
    var limit = Math.min(filter.limit || 20, 100);
    var ids = words.slice(0, limit).map(function (w) { return w.id; });
    if (!ids.length) return null;
    var plan = {
      id: uid('examplan'),
      createdAt: now(),
      level: filter.level || '',
      type: filter.type || '',
      material: filter.material || '',
      role: filter.role || '',
      limit: limit,
      wordIds: ids,
      title: (filter.level ? filter.level + ' ' : '') + (filter.type ? (filter.typeZh || filter.type) : '考试高频词') + ' · 专项练习'
    };
    db.plans.unshift(plan);
    db.plans = db.plans.slice(0, 12);
    log('plan', '创建考试专项练习', { planId: plan.id, words: ids.length });
    save();
    emit('plan');
    return plan;
  }

  function plans() { load(); return db.plans.slice(); }

  function planProgress(plan) {
    var p = W.Store.db().progress;
    var done = 0;
    plan.wordIds.forEach(function (id) {
      var x = p[id];
      if (x && x.state !== 'new') done++;
    });
    return { done: done, total: plan.wordIds.length };
  }

  function startPractice(opts) {
    load();
    opts = opts || {};
    var pool = W.Store.wordsOfLang('ja');
    var ids = opts.wordIds;
    if (!ids && opts.planId) {
      var plan = db.plans.filter(function (p) { return p.id === opts.planId; })[0];
      if (!plan) return { ok: false, reason: 'plan-not-found' };
      ids = plan.wordIds;
    }
    if (!ids || !ids.length) {
      var found = W.Store.examWords({ lang: 'ja', level: opts.level, type: opts.type, role: opts.role });
      ids = found.slice(0, opts.limit || 15).map(function (w) { return w.id; });
    }
    ids = ids.slice(0, opts.limit || 15);
    var items = [];
    ids.forEach(function (id, i) {
      var w = W.Store.word(id);
      if (!w) return;
      var q = W.Questions.build(w, pool, { index: i, sessionId: 'exam-' + now(), db: W.Store.db(), kind: 'new' });
      if (!q || !q.options || q.options.length !== 4) return;
      items.push({ wordId: id, question: q, choiceId: null, correct: null, at: 0 });
    });
    if (!items.length) return { ok: false, reason: 'no-words' };
    db.practice = {
      id: uid('practice'),
      createdAt: now(),
      title: opts.title || '考试专项练习',
      level: opts.level || '',
      type: opts.type || '',
      planId: opts.planId || null,
      items: items,
      cursor: 0,
      finished: false,
      correct: 0,
      answered: 0
    };
    save();
    emit('practice');
    return { ok: true, practice: db.practice };
  }

  function practice() { load(); return db.practice; }

  function answerPractice(choiceId) {
    load();
    var p = db.practice;
    if (!p || p.finished) return null;
    var it = p.items[p.cursor];
    if (!it || it.choiceId) return null;
    it.choiceId = choiceId;
    it.correct = choiceId === it.question.answerId;
    it.at = now();
    p.answered++;
    if (it.correct) p.correct++;
    if (p.cursor + 1 >= p.items.length) p.finished = true;
    else p.cursor++;
    save();
    emit('practice');
    return { correct: it.correct, finished: p.finished };
  }

  function endPractice() {
    load();
    db.practice = null;
    save();
    emit('practice');
  }

  /* ------------------------------ 统计（直接来自构建期真实产物） ------------------------------ */
  function stats() {
    var m = meta();
    if (!m) return null;
    var all = reviewItems();
    var pending = all.filter(function (x) { return x.status === 'pending'; }).length;
    return Object.assign({}, m.stats, {
      review: { total: all.length, pending: pending },
      uploadTasks: db.tasks.length,
      sourcesPaused: Object.keys(db.sourceState).filter(function (k) { return db.sourceState[k].state === 'paused'; }).length
    });
  }

  var inited = false;

  function init() {
    load();
    if (inited) return;
    inited = true;
    /* 页面刷新后浏览器不保留文件句柄：把中断任务标为「待续传」而不是假装还在跑；
       用户重新上传同一文件（SHA-256 一致）即从原任务继续。 */
    (db.tasks || []).forEach(function (t) {
      if (!fileCache[t.sha256] && ['queued', 'reading', 'parsing', 'extracting'].indexOf(t.status) >= 0) {
        t.status = 'paused';
        t.message = '页面刷新后需重新上传同一文件继续（哈希幂等）';
        t.progress = t.progress || 0;
      }
    });
    save();
    if (db.tasks.some(function (t) { return t.status === 'queued'; })) {
      setTimeout(pump, 300);
    }
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flush();
    });
  }

  W.ExamStore = {
    init: init,
    meta: meta,
    sources: sources,
    setSourceState: setSourceState,
    exportManifest: exportManifest,
    tasks: tasks,
    task: task,
    enqueueFile: enqueueFile,
    cancelTask: cancelTask,
    retryTask: retryTask,
    clearFinished: clearFinished,
    reviewItems: reviewItems,
    reviewStats: reviewStats,
    decide: decide,
    createPlan: createPlan,
    plans: plans,
    planProgress: planProgress,
    startPractice: startPractice,
    practice: practice,
    answerPractice: answerPractice,
    endPractice: endPractice,
    stats: stats,
    parseQuestions: parseQuestions,
    extractWords: extractWords,
    subscribe: subscribe,
    logs: function () { load(); return db.logs.slice(); },
    flush: flush
  };
})(window.WF = window.WF || {});
