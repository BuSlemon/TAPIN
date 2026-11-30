/* TAPIN 语言知识库核心
 * 真实数据流：素材 -> 候选知识 -> 质量校验 -> 分级入库 -> 版本记录 -> 可回滚。
 * 本地规则引擎可复核；远程 AI 仅在用户配置 endpoint 后启用，且结果始终标注 AI 辅助。
 */
(function (W) {
  'use strict';
  var U = W.U, S = W.Store;

  var LIMITS = { items: 240, materials: 40, questions: 400, versions: 12, audit: 120, logs: 40 };
  var STOP_EN = ('a an the and or but if because so that this these those it its is are was were be been am ' +
    'to of in on at for from with by as about into over after before under between during through ' +
    'i you he she we they me him her us them my your his their our not no do does did have has had ' +
    'will would can could should may might must there here what who which when where why how all any ' +
    'some more most very just also than then too only own same such both each few other another').split(' ');

  /* ------------------------------ 基础 ------------------------------ */
  function db() { return S.db().kb; }
  function save() { S.save(); }
  function now() { return Date.now(); }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function hash(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function langName(l) { return l === 'ja' ? '日语' : '英语'; }

  function init() {
    var k = db();
    if (!k) return;
    if (!k.synFav) k.synFav = [];
    if (!k.synStats) k.synStats = {};
    if (!k.quizStats) k.quizStats = {};
    if (!k.audit) k.audit = [];
    if (!k.schedule) k.schedule = { enabled: false, hour: 3, lastRunDay: '', lastRunAt: 0 };
    if (W.Syn && W.Syn.init) W.Syn.init();
    indexIntoStore();
    if (W.KBGen && W.KBGen.init) W.KBGen.init();
    if (W.KBTasks && W.KBTasks.init) W.KBTasks.init();
    save();
  }

  /* ------------------------------ 来源 ------------------------------ */
  function sources() {
    var state = db().sources || {};
    return (W.KB_SOURCES || []).map(function (s) {
      var st = state[s.id] || null;
      var merged = Object.assign({}, s, { state: st });
      if (st && typeof st.enabled === 'boolean') merged.enabled = st.enabled;
      return merged;
    });
  }
  function source(id) {
    var s = W.KB_SOURCE_MAP && W.KB_SOURCE_MAP[id];
    if (!s) return null;
    var st = (db().sources || {})[id] || null;
    var merged = Object.assign({}, s, { state: st });
    if (st && typeof st.enabled === 'boolean') merged.enabled = st.enabled;
    return merged;
  }
  function markSource(id, patch) {
    var k = db();
    if (!k.sources) k.sources = {};
    k.sources[id] = Object.assign({}, k.sources[id] || {}, patch, { updatedAt: now() });
    save();
    return k.sources[id];
  }

  /* ------------------------------ 素材 ------------------------------ */
  function materials(filter) {
    filter = filter || {};
    return (db().materials || []).filter(function (m) {
      if (filter.lang && m.lang !== filter.lang) return false;
      if (filter.sourceId && m.sourceId !== filter.sourceId) return false;
      return true;
    }).sort(function (a, b) { return b.acquiredAt - a.acquiredAt; });
  }
  function material(id) {
    return (db().materials || []).filter(function (m) { return m.id === id; })[0] || null;
  }
  function addMaterial(m) {
    var k = db();
    var src = source(m.sourceId);
    var mm = {
      id: m.id || ('mat-' + hash((m.sourceId || '') + '|' + (m.url || '') + '|' + (m.title || '') + '|' + String(m.text || '').slice(0, 80))),
      sourceId: m.sourceId,
      lang: m.lang || (src && src.lang) || 'en',
      kind: m.kind || 'article',
      title: clip(m.title || '未命名素材', 120),
      url: m.url || (src && src.url) || '',
      author: m.author || '',
      publishedAt: m.publishedAt || '',
      acquiredAt: now(),
      license: m.license || (src && src.license) || '',
      licenseUrl: m.licenseUrl || (src && src.licenseUrl) || '',
      attribution: (src && src.attribution) || m.attribution || '',
      excerptAllowed: m.excerptAllowed != null ? !!m.excerptAllowed : !nsExcerpt(src),
      knowledgeOnly: m.knowledgeOnly != null ? !!m.knowledgeOnly : nsExcerpt(src),
      text: clip(m.text || '', 1600),
      hash: hash(String(m.text || '')),
      structured: m.structured || null
    };
    if (!mm.text && !(mm.structured && mm.structured.length)) return null;
    var hit = (k.materials || []).filter(function (x) { return x.id === mm.id; })[0];
    if (hit) { hit.acquiredAt = now(); return hit; }
    k.materials.unshift(mm);
    if (k.materials.length > LIMITS.materials) k.materials = k.materials.slice(0, LIMITS.materials);
    save();
    return mm;
  }
  function nsExcerpt(src) { return !!src && src.excerptPolicy === 'knowledge-only'; }

  /* ------------------------------ 条目 ------------------------------ */
  function keyOf(c) {
    if (c.key) return c.key;
    if (c.type === 'vocab') return 'vocab|' + c.lang + '|' + (c.payload.wordId || norm(c.payload.spelling));
    if (c.type === 'grammar') return 'grammar|' + c.lang + '|' + (c.payload.grammarId || norm(c.payload.name));
    if (c.type === 'expression') return 'expression|' + c.lang + '|' + norm(c.payload.phrase);
    if (c.type === 'reading') return 'reading|' + c.lang + '|' + hash((c.materialIds || []).join(',') + '|' + norm(c.payload.title));
    if (c.type === 'example') return 'example|' + c.lang + '|' + hash(norm(c.payload.text));
    return c.type + '|' + c.lang + '|' + hash(JSON.stringify(c.payload || {}));
  }

  function items(filter) {
    filter = filter || {};
    var out = Object.keys(db().items || {}).map(function (id) { return db().items[id]; });
    (W.KB_SYNONYMS || []).forEach(function (e) {
      if (!e.quiz && !e.words) return;
      out.push(synVirtualItem(e));
    });
    out = out.filter(function (it) {
      if (filter.lang && it.lang !== filter.lang) return false;
      if (filter.type && it.type !== filter.type) return false;
      if (filter.status && it.status !== filter.status) return false;
      if (filter.sourceId && (it.provenance || []).every(function (p) { return p.sourceId !== filter.sourceId; }) && it.id !== 'syn-' + filter.sourceId) return false;
      return true;
    });
    var order = { verified: 0, 'ai-assisted': 1, pending: 2, deprecated: 3 };
    out.sort(function (a, b) {
      var d = (order[a.status] == null ? 9 : order[a.status]) - (order[b.status] == null ? 9 : order[b.status]);
      return d || (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    if (filter.limit) out = out.slice(0, filter.limit);
    return out;
  }

  function synVirtualItem(e) {
    return {
      id: 'syn-' + e.id, type: 'synonym', lang: e.lang, status: e.reviewStatus || 'verified',
      origin: 'editorial', generatedByAI: false, engine: 'editorial-bundle',
      level: e.level, updatedAt: 0, createdAt: 0, occurrences: 1, virtual: true,
      payload: { synId: e.id, head: e.head, words: (e.words || []).map(function (x) { return x.w; }) },
      provenance: (e.source && e.source.ids ? e.source.ids : ['tapin-editorial']).map(function (sid) {
        var s = W.KB_SOURCE_MAP[sid];
        return { sourceId: sid, title: s ? s.name : sid, url: s ? s.url : '', license: s ? s.license : '', attribution: s ? s.attribution : '' };
      }),
      checks: [
        { id: 'words', label: '至少两个常用近义词', ok: (e.words || []).length >= 2 },
        { id: 'core', label: '每个词都有核心区别', ok: (e.words || []).every(function (x) { return !!x.core; }) },
        { id: 'scene', label: '使用场景与语域', ok: (e.words || []).every(function (x) { return !!x.scene && !!x.register; }) },
        { id: 'examples', label: '对比例句', ok: (e.examples || []).length >= 2 },
        { id: 'quiz', label: '辨析题答案唯一', ok: (e.quiz || []).every(function (q) { return q.options && q.options.indexOf(q.answer) >= 0 && q.options.filter(function (o) { return o === q.answer; }).length === 1; }) }
      ],
      versions: []
    };
  }

  function item(id) {
    if (db().items[id]) return db().items[id];
    if (id.indexOf('syn-') === 0 && W.Syn) {
      var e = W.Syn.byId(id.slice(4));
      return e ? synVirtualItem(e) : null;
    }
    return null;
  }

  /* ------------------------------ 文本分析 ------------------------------ */
  var LEX = null;
  function ensureLex() {
    if (LEX) return LEX;
    var ja = {}, en = {};
    (S.allWords() || []).forEach(function (w) {
      if (w.lang === 'ja') {
        if (w.spelling && w.spelling.length >= 2 && w.spelling.length <= 8) {
          (ja[w.spelling] = ja[w.spelling] || []).push(w);
        }
      } else if (w.lang === 'en') {
        var k = norm(w.spelling);
        if (k && !en[k]) en[k] = w;
      }
    });
    LEX = { ja: ja, en: en };
    return LEX;
  }

  function splitSentences(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .split(/(?<=[。！？!?\.])\s*/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length >= 6; });
  }
  function sentenceOf(text, needle, lang) {
    var ss = splitSentences(text);
    for (var i = 0; i < ss.length; i++) {
      if (lang === 'en') {
        var re = new RegExp('(^|[^A-Za-z])' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z]|$)', 'i');
        if (re.test(ss[i])) return ss[i];
      } else if (ss[i].indexOf(needle) >= 0) return ss[i];
    }
    return '';
  }

  function wordsInText(text, lang, max) {
    var lex = ensureLex();
    var found = [], seen = {};
    if (lang === 'en') {
      var toks = String(text || '').toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
      toks.forEach(function (t) {
        if (STOP_EN.indexOf(t) >= 0 || seen[t]) return;
        var w = lex.en[t];
        if (!w || !w.senses || !w.senses[0] || !w.senses[0].def) return;
        seen[t] = 1;
        found.push({ word: w, hit: t });
      });
    } else {
      var s = String(text || '');
      for (var i = 0; i < s.length;) {
        var matched = null;
        for (var len = 8; len >= 2; len--) {
          var piece = s.substr(i, len);
          if (lex.ja[piece]) { matched = { word: lex.ja[piece][0], hit: piece }; break; }
        }
        if (matched) {
          if (!seen[matched.hit] && matched.word.senses && matched.word.senses[0] && matched.word.senses[0].def) {
            seen[matched.hit] = 1;
            found.push(matched);
          }
          i += matched.hit.length;
        } else i += 1;
      }
      found.sort(function (a, b) { return b.hit.length - a.hit.length; });
    }
    return found.slice(0, max || 6);
  }

  function grammarHits(text, lang) {
    var out = [];
    if (lang === 'ja' && W.GrammarJa) {
      (W.GrammarJa.bank || []).forEach(function (g) {
        for (var i = 0; i < (g.patterns || []).length; i++) {
          if (text.indexOf(g.patterns[i]) >= 0) {
            out.push({
              type: 'grammar', lang: 'ja', payload: {
                grammarId: g.id, name: g.name, level: g.level, meaning: g.meaning,
                formation: g.formation, explanation: g.explanation, usage: g.usage,
                pattern: g.patterns[i], sourceKind: 'local-rule-bank'
              },
              origin: 'ai-assisted-authored', generatedByAI: true, engine: 'local-rule',
              hit: g.patterns[i]
            });
            break;
          }
        }
      });
    } else if (lang === 'en') {
      (W.KB_GRAMMAR_EN || []).forEach(function (g) {
        for (var i = 0; i < (g.patterns || []).length; i++) {
          var p = g.patterns[i];
          if (text.toLowerCase().indexOf(p.toLowerCase()) >= 0) {
            out.push({
              type: 'grammar', lang: 'en', payload: {
                grammarId: g.id, name: g.name, level: g.level, meaning: g.meaning,
                formation: g.formation, explanation: g.explanation, usage: g.usage,
                pitfall: g.pitfall, pattern: p, sourceKind: 'editorial'
              },
              origin: 'editorial', generatedByAI: false, engine: 'local-rule',
              hit: p
            });
            break;
          }
        }
      });
    }
    return out;
  }

  function phraseHits(text, lang) {
    var out = [];
    (W.KB_PHRASES || []).forEach(function (p) {
      if (p.lang !== lang) return;
      for (var i = 0; i < (p.match || []).length; i++) {
        var m = p.match[i];
        var hit = lang === 'en' ? text.toLowerCase().indexOf(m.toLowerCase()) >= 0 : text.indexOf(m) >= 0;
        if (hit) {
          out.push({
            type: 'expression', lang: lang, payload: {
              phraseId: p.id, phrase: p.phrase, meaning: p.meaning, usage: p.usage,
              register: p.register, note: p.note
            },
            origin: 'editorial', generatedByAI: false, engine: 'local-rule', hit: m
          });
          break;
        }
      }
    });
    return out;
  }

  function levelFor(words) {
    var ls = words.map(function (x) { return x.word.level; }).filter(function (x) { return x && x !== '未分级'; });
    if (!ls.length) return '未分级';
    return ls.sort()[0];
  }

  /* 本地规则引擎：只从已授权词库/语法库中抽取，不凭空写释义 */
  function analyzeLocal(material) {
    var mat = material;
    var out = [];
    if (!mat) return out;
    var sentences = splitSentences(mat.text);
    var picks = wordsInText(mat.text, mat.lang, 6);
    picks.forEach(function (p) {
      var w = p.word;
      var sent = sentenceOf(mat.text, p.hit, mat.lang);
      if (!sent) return;
      out.push({
        type: 'vocab', lang: mat.lang,
        payload: {
          wordId: w.id, spelling: w.spelling, kana: w.kana || '', pos: w.pos || '',
          def: (w.senses[0] || {}).def || '', defEn: (w.senses[0] || {}).defEn || '',
          level: w.level || '未分级', excerpt: sent
        },
        origin: 'corpus', generatedByAI: false, engine: 'local-rule',
        hit: p.hit
      });
    });

    grammarHits(mat.text, mat.lang).forEach(function (g) {
      var sent = sentenceOf(mat.text, g.hit, mat.lang) || clip(mat.text, 160);
      g.payload.example = sent;
      g.payload.excerpt = sent;
      out.push(g);
    });

    phraseHits(mat.text, mat.lang).forEach(function (p) {
      p.payload.example = sentenceOf(mat.text, p.hit, mat.lang) || clip(mat.text, 160);
      p.payload.excerpt = p.payload.example;
      out.push(p);
    });

    if ((mat.kind === 'article' || mat.kind === 'manual') && sentences.length >= 3) {
      var canShow = mat.excerptAllowed;
      var excerpt = canShow ? clip(sentences.slice(0, 4).join(' '), 420) : '';
      out.push({
        type: 'reading', lang: mat.lang,
        payload: {
          title: mat.title, excerpt: excerpt, knowledgeOnly: !canShow,
          sentenceCount: sentences.length, level: levelFor(picks),
          focusWords: picks.map(function (p) { return p.word.spelling; })
        },
        origin: 'corpus', generatedByAI: false, engine: 'local-rule'
      });
    }
    return out;
  }

  /* 远程 AI 适配器：未配置时返回 null，由本地规则引擎接管 */
  function aiConfigured() {
    var ai = S.settings().ai || {};
    return !!(ai.enabled && ai.endpoint);
  }
  function analyzeWithAI(material) {
    if (!aiConfigured()) return Promise.resolve(null);
    var ai = S.settings().ai;
    var body = {
      model: ai.model || 'default',
      temperature: 0.2,
      messages: [
        { role: 'system', content: '你是语言知识提取器。只输出 JSON 数组，每项包含 type(vocab|grammar|expression), lang, spelling/name, pos, definition, level, evidence。不要编造无法从原文确认的内容。' },
        { role: 'user', content: '语言：' + material.lang + '\n来源：' + material.title + '\n正文：\n' + clip(material.text, 3000) }
      ]
    };
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
    return fetch(ai.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('AI HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      var text = data && (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
      if (!text) throw new Error('AI 响应缺少内容');
      var arr = JSON.parse(text);
      if (!Array.isArray(arr)) throw new Error('AI 响应不是数组');
      return arr.map(function (x) {
        var type = ['vocab', 'grammar', 'expression'].indexOf(x.type) >= 0 ? x.type : 'vocab';
        return {
          type: type, lang: material.lang,
          payload: {
            spelling: x.spelling || x.name || '', pos: x.pos || '',
            def: x.definition || '', level: x.level || '未分级',
            excerpt: x.evidence || clip(material.text, 160),
            generated: true
          },
          origin: 'ai-generated', generatedByAI: true, engine: 'remote-ai'
        };
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      console.warn('[TAPIN] AI 提取失败，回退本地规则', err);
      markSource(material.sourceId, { lastAiError: String(err.message || err), lastAiAt: now() });
      return null;
    });
  }

  /* ------------------------------ 校验 ------------------------------ */
  function provenanceOf(mat) {
    var src = source(mat.sourceId);
    return {
      sourceId: mat.sourceId, materialId: mat.id, title: mat.title, url: mat.url,
      publishedAt: mat.publishedAt, acquiredAt: mat.acquiredAt, license: mat.license,
      licenseUrl: mat.licenseUrl, attribution: mat.attribution, excerpt: clip(mat.text, 200)
    };
  }

  function makeCandidate(c, mat, index) {
    var src = source(mat.sourceId);
    var item = {
      id: 'kb-' + c.type + '-' + hash(keyOf(c)),
      type: c.type, lang: c.lang, key: keyOf(c),
      status: 'pending', origin: c.origin || 'corpus',
      generatedByAI: !!c.generatedByAI, engine: c.engine || 'local-rule',
      confidence: src && src.credibility === 'A' ? 'high' : 'medium',
      level: (c.payload && c.payload.level) || '未分级',
      payload: c.payload || {}, materialIds: [mat.id],
      provenance: [provenanceOf(mat)],
      checks: [], createdAt: now(), updatedAt: now(),
      occurrences: 1, versions: [], published: false,
      note: c.note || ''
    };
    return item;
  }

  function checksOf(item) {
    var checks = [];
    var src = item.provenance && item.provenance[0] ? W.KB_SOURCE_MAP[item.provenance[0].sourceId] : null;
    checks.push({ id: 'source', label: '来源可追溯', ok: !!src, detail: src ? src.short : '来源缺失' });
    checks.push({ id: 'license', label: '授权信息完整', ok: !!(src && src.license), detail: src ? src.license : '缺少授权' });
    var evidence = item.provenance && item.provenance[0] ? item.provenance[0].excerpt || '' : '';
    var p = item.payload || {};
    if (item.type === 'vocab') {
      var w = S.word(p.wordId);
      checks.push({ id: 'form', label: '原形与词性', ok: !!(p.spelling && p.pos), detail: (p.spelling || '缺原形') + ' · ' + (p.pos || '缺词性') });
      checks.push({ id: 'structure', label: '词形与释义', ok: !!(w && p.spelling && p.def), detail: w ? '词库词条存在' : '词条不存在' });
      checks.push({ id: 'def', label: '释义完整', ok: !!(p.def && String(p.def).trim()), detail: p.def ? '已填写释义' : '释义为空' });
      var hit = !!(p.excerpt && (item.lang === 'en'
        ? p.excerpt.toLowerCase().indexOf(String(p.spelling).toLowerCase()) >= 0
        : p.excerpt.indexOf(p.spelling) >= 0));
      checks.push({ id: 'evidence', label: '原文例句可定位', ok: hit, detail: hit ? '例句包含该词' : '缺少可核对的上下文' });
      checks.push({ id: 'level', label: '难度等级', ok: !!p.level && p.level !== '未分级', detail: p.level || '未分级' });
      var dupN = Object.keys(db().items || {}).filter(function (id2) {
        var x = db().items[id2];
        return x.type === 'vocab' && x.lang === item.lang && x.payload && x.payload.wordId === p.wordId;
      }).length;
      checks.push({ id: 'duplicate', label: '重复内容检测', ok: dupN <= 1, detail: dupN <= 1 ? '知识库中没有重复词条' : '存在 ' + dupN + ' 条相同词条' });
    } else if (item.type === 'grammar') {
      var gp = p.grammarId;
      var exists = item.lang === 'ja' ? !!(W.GrammarJa && W.GrammarJa.byId && W.GrammarJa.byId[gp]) : !!(W.KB_GRAMMAR_EN_MAP && W.KB_GRAMMAR_EN_MAP[gp]);
      checks.push({ id: 'structure', label: '语法结构与接续', ok: !!(p.meaning && p.formation && exists), detail: exists ? '语法库存在' : '语法条目缺失' });
      var gh = !!(p.excerpt && p.pattern && p.excerpt.indexOf(p.pattern) >= 0);
      checks.push({ id: 'evidence', label: '素材中真实出现', ok: gh, detail: gh ? '已定位「' + p.pattern + '」' : '未定位到该形式' });
      checks.push({ id: 'pitfall', label: '易错点说明', ok: !!p.pitfall || !!(item.lang === 'ja' && p.explanation), detail: p.pitfall || '含基础说明' });
    } else if (item.type === 'expression') {
      checks.push({ id: 'structure', label: '表达与释义', ok: !!(p.phrase && p.meaning), detail: p.phrase || '' });
      var eh = !!(p.excerpt && (item.lang === 'en'
        ? p.excerpt.toLowerCase().indexOf(String(p.phrase).toLowerCase()) >= 0
        : p.excerpt.indexOf(p.phrase) >= 0));
      checks.push({ id: 'evidence', label: '素材中真实出现', ok: eh, detail: eh ? '已定位该表达' : '未定位' });
    } else if (item.type === 'reading') {
      checks.push({ id: 'structure', label: '短文与主题', ok: !!(p.title && (p.excerpt || p.knowledgeOnly)), detail: p.title || '' });
      checks.push({ id: 'copyright', label: '摘录授权', ok: !p.knowledgeOnly || false, detail: p.knowledgeOnly ? '来源不允许展示原文，仅保留知识点' : '允许短摘录' });
      checks.push({ id: 'level', label: '难度等级', ok: !!p.level && p.level !== '未分级', detail: p.level || '未分级' });
    } else if (item.type === 'synonym') {
      (item.checks || []).forEach(function (c) { checks.push(c); });
    }
    if (item.generatedByAI) {
      checks.push({ id: 'ai', label: 'AI 生成属性已标注', ok: true, detail: '不会标记为权威教材结论' });
    }
    return checks;
  }

  function statusFrom(item, checks) {
    var critical = checks.filter(function (c) { return c.id !== 'ai'; });
    if (critical.some(function (c) { return !c.ok; })) return 'pending';
    if (item.generatedByAI) return 'ai-assisted';
    var src = W.KB_SOURCE_MAP[item.provenance[0].sourceId];
    if (!src || src.credibility === 'C') return 'pending';
    return 'verified';
  }

  function verifyItem(id) {
    var it = item(id);
    if (!it) return null;
    if (it.virtual) return { item: it, checks: it.checks, status: it.status };
    it.checks = checksOf(it);
    it.status = statusFrom(it, it.checks);
    it.updatedAt = now();
    save();
    return { item: it, checks: it.checks, status: it.status };
  }

  /* ------------------------------ 入库 / 版本 ------------------------------ */
  function pushVersion(it, action, note) {
    it.versions = it.versions || [];
    it.versions.push({
      at: now(), action: action, note: note || '', status: it.status,
      payload: JSON.parse(JSON.stringify(it.payload || {}))
    });
    if (it.versions.length > LIMITS.versions) it.versions = it.versions.slice(-LIMITS.versions);
  }

  function audit(action, id, note) {
    var k = db();
    k.audit = k.audit || [];
    k.audit.unshift({ at: now(), action: action, id: id, note: note || '' });
    if (k.audit.length > LIMITS.audit) k.audit = k.audit.slice(0, LIMITS.audit);
  }

  function ensureCandidate(c, mat, index) {
    var k = db();
    var cand = makeCandidate(c, mat, index);
    var hit = k.items[cand.id];
    if (hit) {
      hit.occurrences = (hit.occurrences || 1) + 1;
      hit.updatedAt = now();
      var pv = provenanceOf(mat);
      var dup = (hit.provenance || []).some(function (p) { return p.materialId === pv.materialId; });
      if (!dup) hit.provenance.push(pv);
      if (hit.materialIds.indexOf(mat.id) < 0) hit.materialIds.push(mat.id);
      pushVersion(hit, 'merge', '重复素材合并');
      save();
      return { item: hit, merged: true };
    }
    k.items[cand.id] = cand;
    pruneItems();
    save();
    return { item: cand, merged: false };
  }

  function pruneItems() {
    var k = db();
    var list = Object.keys(k.items).map(function (id) { return k.items[id]; });
    if (list.length <= LIMITS.items) return;
    var keep = list.sort(function (a, b) {
      var rank = { verified: 0, 'ai-assisted': 1, pending: 2, deprecated: 3 };
      return (rank[a.status] - rank[b.status]) || (b.updatedAt - a.updatedAt);
    }).slice(0, LIMITS.items);
    k.items = {};
    keep.forEach(function (x) { k.items[x.id] = x; });
  }

  function publishItem(id) {
    var it = item(id);
    if (!it || it.virtual) return { ok: false, reason: 'missing' };
    if (it.status !== 'verified') return { ok: false, reason: 'not-verified', status: it.status };
    it.published = true;
    it.updatedAt = now();
    pushVersion(it, 'publish', '分级入库');
    audit('publish', id, '知识条目入库');
    if (it.type === 'vocab') materializeWord(it);
    save();
    return { ok: true, item: it };
  }

  function materializeWord(it) {
    if (!it || it.type !== 'vocab') return null;
    var p = it.payload || {};
    var existing = S.word(p.wordId);
    if (existing) {
      /* 已存在的基础词条：把它挂到知识库辞书并记录知识点关联 */
      if (!existing.dicts) existing.dicts = [];
      existing.kbItemId = it.id;
      if (existing.dicts.indexOf('kb-' + it.lang) < 0 && S.registerWords) {
        S.registerWords('kb-' + it.lang, [existing]);
      }
      return existing;
    }
    if (!p.spelling || !p.def) return null;
    var w = {
      id: p.wordId || ('kbw-' + hash(p.spelling)), lang: it.lang, spelling: p.spelling,
      normalizedSpelling: norm(p.spelling), kana: p.kana || null, romaji: null, ipa: null,
      pos: p.pos || '', level: p.level || '未分级',
      senses: [{ pos: p.pos || '', def: p.def, defEn: p.defEn || '', defZh: p.def }],
      example: p.excerpt ? { text: p.excerpt, trans: '', transEn: '', source: '知识库素材', scene: '语料' } : null,
      collocations: [], synonyms: [], antonyms: [], confusables: [], forms: [], readings: [],
      grammar: '', audio: null, sourceId: it.provenance[0].sourceId,
      license: it.provenance[0].license, generatedByAI: !!it.generatedByAI,
      reviewStatus: 'verified', dicts: ['kb-' + it.lang], kbItemId: it.id, zhSource: '知识库'
    };
    if (S.registerWords) S.registerWords('kb-' + it.lang, [w]);
    return w;
  }

  function reviseItem(id, patch, note) {
    var it = item(id);
    if (!it || it.virtual) return { ok: false, reason: 'virtual' };
    pushVersion(it, 'revision', note || '人工修订');
    Object.keys(patch || {}).forEach(function (k) { it.payload[k] = patch[k]; });
    it.updatedAt = now();
    it.checks = checksOf(it);
    it.status = statusFrom(it, it.checks);
    audit('revise', id, note || '');
    save();
    return { ok: true, item: it };
  }

  function approve(id, note) {
    var it = item(id);
    if (!it || it.virtual) return { ok: false, reason: 'virtual' };
    it.checks = checksOf(it);
    var critical = it.checks.filter(function (c) { return c.id !== 'ai'; });
    if (critical.some(function (c) { return !c.ok; })) return { ok: false, reason: 'checks-failed', checks: it.checks };
    pushVersion(it, 'review', note || '人工审核通过');
    it.status = it.generatedByAI ? 'ai-assisted' : 'verified';
    it.reviewedAt = now();
    it.reviewNote = note || '人工审核通过';
    it.updatedAt = now();
    it.published = it.status === 'verified';
    audit('approve', id, it.reviewNote);
    if (it.published && it.type === 'vocab') materializeWord(it);
    save();
    return { ok: true, item: it };
  }

  function deprecate(id, note) {
    var it = item(id);
    if (!it || it.virtual) return { ok: false, reason: 'virtual' };
    pushVersion(it, 'deprecate', note || '标记争议');
    it.status = 'deprecated';
    it.published = false;
    it.deprecatedAt = now();
    it.note = note || it.note || '暂停推荐，等待复核';
    it.updatedAt = now();
    audit('deprecate', id, it.note);
    save();
    return { ok: true, item: it };
  }

  function rollback(id, versionIndex) {
    var it = item(id);
    if (!it || it.virtual) return { ok: false, reason: 'virtual' };
    var v = (it.versions || [])[versionIndex];
    if (!v) return { ok: false, reason: 'no-version' };
    pushVersion(it, 'rollback', '回滚到 ' + new Date(v.at).toLocaleString('zh-CN'));
    it.payload = JSON.parse(JSON.stringify(v.payload));
    it.status = v.status;
    it.updatedAt = now();
    it.checks = checksOf(it);
    audit('rollback', id, '回滚到版本 ' + (versionIndex + 1));
    save();
    return { ok: true, item: it };
  }

  /* ------------------------------ 素材提取 ------------------------------ */
  function extractMaterial(materialId) {
    var mat = material(materialId);
    if (!mat) return Promise.reject(new Error('素材不存在'));
    function local() {
      return analyzeLocal(mat).map(function (c, i) {
        var r = ensureCandidate(c, mat, i);
        return r.item.id;
      });
    }
    return analyzeWithAI(mat).then(function (arr) {
      if (!arr || !arr.length) return local();
      return arr.map(function (c, i) {
        c.lang = c.lang || mat.lang;
        return ensureCandidate(c, mat, i).item.id;
      });
    });
  }

  function importManual(input) {
    var src = source(input.sourceId || 'aozora');
    if (!src) return { ok: false, reason: 'source' };
    if (!input.text || String(input.text).trim().length < 40) return { ok: false, reason: 'short' };
    var mat = addMaterial({
      sourceId: src.id, lang: input.lang || (src.lang === 'ja' ? 'ja' : 'en'),
      kind: input.kind || 'manual', title: input.title,
      url: input.url || src.url, author: input.author || '', publishedAt: input.publishedAt || '',
      license: input.license || src.license, licenseUrl: src.licenseUrl,
      excerptAllowed: src.excerptPolicy !== 'knowledge-only',
      knowledgeOnly: src.excerptPolicy === 'knowledge-only',
      text: input.text
    });
    if (!mat) return { ok: false, reason: 'material' };
    markSource(src.id, { lastAt: now(), lastStatus: 'manual-import', lastError: '' });
    audit('import', mat.id, '手动导入素材：' + mat.title);
    save();
    return { ok: true, material: mat };
  }

  /* ------------------------------ 词库索引 / 推荐 ------------------------------ */
  function indexIntoStore() {
    var k = db();
    var byLang = { ja: [], en: [] };
    Object.keys(k.items || {}).forEach(function (id) {
      var it = k.items[id];
      if (it.type !== 'vocab' || !it.published || it.status !== 'verified') return;
      var w = materializeWord(it);
      if (w) byLang[it.lang].push(w);
    });
    return { ja: byLang.ja.length, en: byLang.en.length };
  }

  function newWordsFor(lang, limit) {
    if (!S.wordsOfDict) return [];
    return (S.wordsOfDict('kb-' + lang) || []).slice(0, limit || 12);
  }

  function stats() {
    var k = db();
    var list = Object.keys(k.items || {}).map(function (id) { return k.items[id]; });
    var by = { verified: 0, pending: 0, 'ai-assisted': 0, deprecated: 0 };
    var types = {};
    list.forEach(function (it) {
      by[it.status] = (by[it.status] || 0) + 1;
      types[it.type] = (types[it.type] || 0) + 1;
    });
    var syn = (W.Syn && W.Syn.entries) ? W.Syn.entries().length : (W.KB_SYNONYMS || []).length;
    var qs = Object.keys(k.questions || {}).map(function (id) { return k.questions[id]; });
    return {
      total: list.length + syn, stored: list.length, synonyms: syn,
      verified: by.verified + syn, pending: by.pending, ai: by['ai-assisted'], deprecated: by.deprecated,
      types: types, materials: (k.materials || []).length,
      questions: qs.filter(function (q) { return q.reviewStatus === 'verified'; }).length,
      materialsBySource: (k.materials || []).reduce(function (o, m) { o[m.sourceId] = (o[m.sourceId] || 0) + 1; return o; }, {}),
      lastUpdate: (k.materials || []).length ? (k.materials[0].acquiredAt || 0) : 0,
      enabledSources: sources().filter(function (s) { return s.enabled && s.adapter !== 'editorial'; }).length
    };
  }

  W.KB = {
    LIMITS: LIMITS,
    init: init,
    db: db,
    save: save,
    hash: hash,
    clip: clip,
    norm: norm,
    langName: langName,
    sources: sources,
    source: source,
    markSource: markSource,
    materials: materials,
    material: material,
    addMaterial: addMaterial,
    items: items,
    item: item,
    stats: stats,
    checksOf: checksOf,
    verifyItem: verifyItem,
    publishItem: publishItem,
    materializeWord: materializeWord,
    reviseItem: reviseItem,
    approve: approve,
    deprecate: deprecate,
    rollback: rollback,
    extractMaterial: extractMaterial,
    importManual: importManual,
    analyzeLocal: analyzeLocal,
    aiConfigured: aiConfigured,
    indexIntoStore: indexIntoStore,
    newWordsFor: newWordsFor,
    audit: audit,
    sentenceOf: sentenceOf,
    splitSentences: splitSentences
  };
})(window.WF = window.WF || {});
