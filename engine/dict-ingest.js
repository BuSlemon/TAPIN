/* TAPIN 辞书引擎｜导入生产线
 * 解析 JSON / JSONL / CSV / TSV / 简易 XML，字段别名映射，去重签名，质量分级与批次回滚。
 * 导入结果以 overlay 批次叠加在 WF.Store 之上，不写回原始词库；任意批次可回滚。
 * SQLite 等无法在前端安全解析的格式明确拒绝，不做“假装成功”。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;
  var KEY = 'tapin.dict.batches.v1';
  var LIMITS = {
    maxBytes: 8 * 1024 * 1024,
    maxEntries: 20000,
    maxErrors: 50
  };

  var state = {
    batches: [],
    loaded: false,
    lastImportAt: 0,
    persistError: null
  };

  function str(v) { return v == null ? '' : String(v); }

  function storage() {
    try { return W.localStorage || null; }
    catch (e) { return null; }
  }

  /* ------------------------------ 批次持久化 ------------------------------ */

  function load() {
    if (state.loaded) return state;
    state.loaded = true;
    var s = storage();
    if (!s) { state.persistError = 'NO_STORAGE'; return state; }
    try {
      var raw = s.getItem(KEY);
      if (!raw) return state;
      var data = JSON.parse(raw);
      if (!D.util.isArray(data)) return state;
      state.batches = data.filter(function (b) {
        return b && typeof b.batchId === 'string' && D.util.isArray(b.entries);
      }).map(function (b) {
        if (b.status !== 'active' && b.status !== 'rolled-back') b.status = 'active';
        b.entries = b.entries.filter(function (e) {
          return e && typeof e === 'object' && e.id && (e.spelling || e.word || e.term);
        });
        if (!b.counts) b.counts = { parsed: b.entries.length, accepted: b.entries.length, duplicates: 0, rejected: 0 };
        return b;
      });
    } catch (e) {
      state.persistError = 'LOAD_FAILED';
      D.log.warn('INGEST_STORAGE', '导入批次读取失败，按空批次继续', {
        message: str(e && e.message)
      });
    }
    return state;
  }

  function save() {
    var s = storage();
    if (!s) { state.persistError = 'NO_STORAGE'; return false; }
    try {
      s.setItem(KEY, JSON.stringify(state.batches));
      state.persistError = null;
      return true;
    } catch (e) {
      state.persistError = str(e && e.name) || 'SAVE_FAILED';
      D.log.warn('INGEST_STORAGE', '导入批次持久化失败（本次导入仍然生效）', {
        message: str(e && e.message),
        batches: state.batches.length
      });
      return false;
    }
  }

  /* ------------------------------ 字段别名 ------------------------------ */

  var ALIAS = {
    headword: ['headword', 'spelling', 'term', 'word', 'head', '表記', '表记', '单词', '單詞', '词条', '詞條'],
    reading: ['reading', 'kana', 'yomi', 'pronunciation', '假名', '读音', '讀音', 'よみ', '読み'],
    romaji: ['romaji', 'romanization', 'roman', '罗马音', '羅馬音'],
    lang: ['lang', 'language', '语言', '語言'],
    pos: ['pos', 'partofspeech', '词性', '詞性', '品詞'],
    level: ['level', 'jlpt', '等级', '等級'],
    senses: ['senses', 'sense', '义项', '義項'],
    def: ['def', 'definition', 'meaning', 'gloss', '释义', '釋義', '解释', '解釋'],
    defZh: ['defzh', 'zh', 'chinese', 'cn', '中文', '中文释义', '中文釋義'],
    defEn: ['defen', 'en', 'english', '英文释义', '英文釋義', '英语释义'],
    synonyms: ['synonyms', 'synonym', '同义词', '同義詞'],
    antonyms: ['antonyms', 'antonym', '反义词', '反義詞'],
    confusables: ['confusables', 'confusable', '易混词', '易混詞'],
    collocations: ['collocations', 'collocation', '搭配'],
    forms: ['forms', 'form', 'inflections', '词形', '詞形'],
    readings: ['readings', 'alternatereadings', '其他读音', '其他讀音'],
    dicts: ['dicts', 'dictionaries', '词书', '詞書'],
    example: ['example', 'sentence', '例句'],
    trans: ['trans', 'translation', '例句翻译', '例句翻譯'],
    grammar: ['grammar', '语法', '語法'],
    ipa: ['ipa', '音标', '音標'],
    pitch: ['pitch', 'accent', '声调', '聲調'],
    sourceId: ['sourceid', 'source', '来源', '來源'],
    license: ['license', 'licence', '许可', '許可'],
    reviewStatus: ['reviewstatus', 'review', '审核状态', '審核狀態'],
    generatedByAI: ['generatedbyai', 'ai', 'aigenerated', 'ai生成'],
    id: ['id', 'entryid']
  };

  var LOOKUP = null;

  function normHeader(h) {
    return T.nfkc(str(h)).replace(/^\uFEFF/, '').replace(/[\s_\-]/g, '').toLowerCase();
  }

  function aliasTable() {
    if (LOOKUP) return LOOKUP;
    LOOKUP = Object.create(null);
    Object.keys(ALIAS).forEach(function (canon) {
      LOOKUP[normHeader(canon)] = canon;
      ALIAS[canon].forEach(function (name) { LOOKUP[normHeader(name)] = canon; });
    });
    return LOOKUP;
  }

  function aliasOf(header) {
    if (!header) return '';
    return aliasTable()[normHeader(header)] || '';
  }

  /* ------------------------------ 格式识别 ------------------------------ */

  function nonEmptyLines(text) {
    return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); })
      .filter(function (l) { return l; });
  }

  function resolveFormat(text, opts) {
    var o = opts || {};
    var name = str(o.fileName || o.name).toLowerCase();
    if (/\.(db|sqlite3?)$/.test(name)) return 'sqlite';
    var explicit = str(o.format).toLowerCase();
    if (explicit) {
      if (explicit === 'ndjson') return 'jsonl';
      return ['json', 'jsonl', 'csv', 'tsv', 'xml', 'sqlite'].indexOf(explicit) >= 0 ? explicit : 'unknown';
    }
    var head = text.slice(0, 120).replace(/^\uFEFF/, '');
    if (head.indexOf('SQLite format 3') === 0) return 'sqlite';
    if (/^\s*(<\?xml|<!--)/i.test(head)) return 'xml';
    if (/^\s*<(entries|dictionary|dict|entry)\b/i.test(head)) return 'xml';
    var lines = nonEmptyLines(text);
    var first = lines[0] || '';
    if (/^\s*\[/.test(first)) return 'json';
    if (/^\s*\{/.test(first)) {
      var complete = false;
      try { complete = !!JSON.parse(first); } catch (e) { complete = false; }
      /* 首行本身就是完整对象且还有后续行 → 按 JSONL 处理；pretty-print JSON 首行不可能是完整对象。 */
      if (complete && lines.length > 1) return 'jsonl';
      return 'json';
    }
    if (first.indexOf('\t') >= 0) return 'tsv';
    if (first.indexOf(',') >= 0) return 'csv';
    if (/\.jsonl$/.test(name)) return 'jsonl';
    if (/\.json$/.test(name)) return 'json';
    if (/\.csv$/.test(name)) return 'csv';
    if (/\.tsv$/.test(name)) return 'tsv';
    if (/\.xml$/.test(name)) return 'xml';
    return 'unknown';
  }

  /* ------------------------------ 解析器 ------------------------------ */

  function parseJson(text) {
    var data = JSON.parse(text);
    var rows = [];
    if (D.util.isArray(data)) rows = data;
    else if (data && D.util.isArray(data.entries)) rows = data.entries;
    else if (data && D.util.isArray(data.words)) rows = data.words;
    else if (data && typeof data === 'object' && (data.headword || data.spelling || data.word || data.term)) rows = [data];
    else if (data && typeof data === 'object') {
      var keys = Object.keys(data);
      var mapLike = keys.length > 0 && keys.every(function (k) {
        return data[k] && typeof data[k] === 'object' && !D.util.isArray(data[k]);
      });
      if (mapLike) {
        rows = keys.map(function (k) {
          var rec = {};
          Object.keys(data[k]).forEach(function (f) { rec[f] = data[k][f]; });
          if (!rec.id) rec.id = k;
          return rec;
        });
      }
    }
    rows = (rows || []).filter(function (r) { return r && typeof r === 'object' && !D.util.isArray(r); });
    if (!rows.length) {
      return { ok: false, error: D.error('PARSE_FAILED', 'JSON 中没有词条（应为数组或 {entries:[...]}）') };
    }
    return { ok: true, rows: rows };
  }

  function parseJsonl(text) {
    var lines = String(text).split(/\r?\n/);
    var rows = [];
    var errors = [];
    lines.forEach(function (raw, i) {
      var line = raw.trim();
      if (!line) return;
      try {
        var obj = JSON.parse(line);
        if (!obj || typeof obj !== 'object' || D.util.isArray(obj)) {
          errors.push({ line: i + 1, code: 'invalid-row' });
          return;
        }
        obj.__line = i + 1;
        rows.push(obj);
      } catch (e) {
        errors.push({ line: i + 1, code: 'parse-error', detail: str(e && e.message) });
      }
    });
    if (!rows.length) {
      return { ok: false, error: D.error('PARSE_FAILED', 'JSONL 中没有可解析的词条', { errors: errors.slice(0, 10) }) };
    }
    return { ok: true, rows: rows, errors: errors };
  }

  function readTable(text, delim) {
    var s = String(text).replace(/^\uFEFF/, '');
    var rows = [];
    var cells = [];
    var field = '';
    var quoted = false;
    var line = 1;
    var rowLine = 1;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (s.charAt(i + 1) === '"') { field += '"'; i++; }
          else quoted = false;
        } else {
          if (ch === '\n') line++;
          field += ch;
        }
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delim) { cells.push(field); field = ''; continue; }
      if (ch === '\r') continue;
      if (ch === '\n') {
        cells.push(field);
        rows.push({ cells: cells, line: rowLine });
        cells = [];
        field = '';
        line++;
        rowLine = line;
        continue;
      }
      field += ch;
    }
    cells.push(field);
    if (cells.length > 1 || str(cells[0]).trim()) rows.push({ cells: cells, line: rowLine });
    return rows;
  }

  function parseDelimited(text, delim) {
    var table = readTable(text, delim);
    if (!table.length) return { ok: false, error: D.error('PARSE_FAILED', 'CSV/TSV 内容为空') };
    var header = table[0].cells.map(function (h) { return str(h).trim(); });
    var cols = header.map(function (h) { return h ? (aliasOf(h) || h) : ''; });
    if (cols.indexOf('headword') < 0) {
      return {
        ok: false,
        error: D.error('INVALID_FORMAT', 'CSV/TSV 表头缺少 headword/spelling/word 列', { headers: header })
      };
    }
    var rows = [];
    for (var i = 1; i < table.length; i++) {
      var cells = table[i].cells;
      if (cells.length === 1 && !str(cells[0]).trim()) continue;
      var row = {};
      for (var j = 0; j < cols.length; j++) {
        var c = cols[j];
        if (!c) continue;
        var v = cells[j] == null ? '' : cells[j];
        if (row[c] === undefined || row[c] === '') row[c] = v;
      }
      row.__line = table[i].line;
      rows.push(row);
    }
    if (!rows.length) return { ok: false, error: D.error('IMPORT_EMPTY', 'CSV/TSV 只有表头，没有数据行') };
    return { ok: true, rows: rows };
  }

  function decodeXml(s) {
    return str(s)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function attrsOf(tag) {
    var out = Object.create(null);
    var re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    var m;
    while ((m = re.exec(tag))) {
      out[m[1].toLowerCase()] = decodeXml(m[2] !== undefined ? m[2] : m[3]);
    }
    return out;
  }

  function attr(attrs, names) {
    for (var i = 0; i < names.length; i++) {
      var v = attrs[String(names[i]).toLowerCase()];
      if (v != null && v !== '') return v;
    }
    return '';
  }

  function tagText(block, name) {
    var re = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'i');
    var m = block.match(re);
    if (!m) return '';
    return decodeXml(m[1].replace(/<[^>]+>/g, '')).trim();
  }

  function tagList(block, name) {
    var out = [];
    var re = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'gi');
    var m;
    while ((m = re.exec(block))) {
      var text = decodeXml(m[1].replace(/<[^>]+>/g, '')).trim();
      if (!text) continue;
      text.split(/[;；|｜、]/).forEach(function (v) {
        var x = v.trim();
        if (x) out.push(x);
      });
    }
    return out;
  }

  function parseXml(text) {
    var blocks = text.match(/<entry\b[^>]*\/>|<entry\b[\s\S]*?<\/entry>/gi) || [];
    if (!blocks.length) {
      return { ok: false, error: D.error('PARSE_FAILED', 'XML 中没有找到 <entry> 词条', { bytes: text.length }) };
    }
    var rows = blocks.map(function (block) {
      var open = block.slice(0, block.indexOf('>') + 1);
      var attrs = attrsOf(open);
      var rec = {
        id: attr(attrs, ['id', 'entryid']),
        headword: attr(attrs, ['headword', 'spelling', 'word', 'term']),
        reading: attr(attrs, ['reading', 'kana']),
        romaji: attr(attrs, ['romaji']),
        lang: attr(attrs, ['lang', 'language']),
        pos: attr(attrs, ['pos']),
        level: attr(attrs, ['level', 'jlpt']),
        reviewStatus: attr(attrs, ['reviewStatus', 'reviewstatus']),
        generatedByAI: attr(attrs, ['generatedByAI', 'ai'])
      };
      ['headword', 'spelling', 'word', 'term', 'reading', 'kana', 'romaji', 'lang', 'pos', 'level', 'id', 'reviewStatus', 'generatedByAI']
        .forEach(function (tag) {
          var v = tagText(block, tag);
          if (!v) return;
          var canon = aliasOf(tag);
          if (canon) rec[canon] = v;
        });
      var senses = [];
      (block.match(/<sense\b[^>]*\/>|<sense\b[\s\S]*?<\/sense>/gi) || []).forEach(function (sb) {
        var a = attrsOf(sb.slice(0, sb.indexOf('>') + 1));
        var pos = attr(a, ['pos']) || tagText(sb, 'pos') || rec.pos || '';
        var zh = attr(a, ['zh', 'defzh', 'def']) || tagText(sb, 'zh') || tagText(sb, 'defZh') || tagText(sb, 'def');
        var en = attr(a, ['en', 'defen']) || tagText(sb, 'en') || tagText(sb, 'defEn');
        if (pos || zh || en) senses.push({ pos: pos, def: zh, defEn: en });
      });
      if (senses.length) {
        rec.senses = senses;
      } else {
        rec.def = tagText(block, 'def') || tagText(block, 'definition');
        rec.defZh = tagText(block, 'defZh') || tagText(block, 'zh');
        rec.defEn = tagText(block, 'defEn') || tagText(block, 'en');
      }
      var exMatch = block.match(/<example\b([^>]*)>([\s\S]*?)<\/example>/i);
      if (exMatch) {
        var exAttrs = attrsOf('<example ' + exMatch[1] + '>');
        rec.example = {
          text: decodeXml(exMatch[2].replace(/<[^>]+>/g, '')).trim(),
          trans: attr(exAttrs, ['trans', 'zh', 'translation']) || tagText(block, 'trans')
        };
      } else if (tagText(block, 'trans')) {
        rec.trans = tagText(block, 'trans');
      }
      rec.synonyms = tagList(block, 'synonym');
      rec.antonyms = tagList(block, 'antonym');
      rec.forms = tagList(block, 'form');
      rec.grammar = tagText(block, 'grammar');
      return rec;
    });
    return { ok: true, rows: rows };
  }

  function parseByFormat(text, fmt) {
    try {
      if (fmt === 'json') return parseJson(text);
      if (fmt === 'jsonl') return parseJsonl(text);
      if (fmt === 'csv') return parseDelimited(text, ',');
      if (fmt === 'tsv') return parseDelimited(text, '\t');
      if (fmt === 'xml') return parseXml(text);
    } catch (e) {
      return {
        ok: false,
        error: D.error('PARSE_FAILED', '导入内容解析失败：' + str(e && e.message), { format: fmt })
      };
    }
    return { ok: false, error: D.error('INVALID_FORMAT', '不支持的导入格式', { format: fmt }) };
  }

  /* ------------------------------ 行整形 ------------------------------ */

  function toBool(v) {
    if (v === true || v === 1) return true;
    var s = str(v).trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === '是' || s === 'ai';
  }

  function listValue(v, delimited) {
    if (v == null || v === '') return [];
    if (D.util.isArray(v)) return v.map(str).filter(Boolean);
    var s = str(v).trim();
    if (!s) return [];
    if (/^\[/.test(s)) {
      try {
        var parsed = JSON.parse(s);
        if (D.util.isArray(parsed)) return parsed.map(str).filter(Boolean);
      } catch (e) { /* 不是 JSON 数组时按普通文本处理 */ }
    }
    if (delimited) {
      return s.split(/[;；|｜、]/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
    return [s];
  }

  function senseOf(s, fallbackPos) {
    if (typeof s === 'string') s = { def: s };
    s = s || {};
    var d = str(s.def != null ? s.def : (s.meaning != null ? s.meaning : ''));
    var zh = str(s.defZh || s.zh || s.cn || '');
    var en = str(s.defEn || s.en || s.english || '');
    if (!zh && !en && d) {
      if (T.RE_HAN.test(d) || !T.hasLatin(d)) zh = d;
      else en = d;
    }
    return { pos: str(s.pos || fallbackPos), def: zh || d, defEn: en };
  }

  function sensesOf(rec, delimited) {
    var raw = rec.senses;
    var list = [];
    if (typeof raw === 'string' && raw.trim()) {
      try { raw = JSON.parse(raw); } catch (e) { raw = null; }
    }
    if (D.util.isArray(raw)) {
      raw.forEach(function (s) { if (s != null) list.push(senseOf(s, rec.pos)); });
    }
    var zh = str(rec.defZh || '');
    var def = str(rec.def || '');
    var en = str(rec.defEn || '');
    /* def 是通用定义列：含汉字视为中文释义，纯拉丁字母视为英文释义。 */
    if (def) {
      if (T.RE_HAN.test(def) || !T.hasLatin(def)) { if (!zh) zh = def; }
      else if (!en) en = def;
    }
    if (zh || en) {
      var exists = list.some(function (s) {
        return str(s.def) === zh && str(s.defEn) === en;
      });
      if (!exists) list.push({ pos: str(rec.pos), def: zh, defEn: en });
    }
    return list;
  }

  function canonicalize(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
      var canon = aliasOf(k);
      var val = row[k];
      if (!canon) {
        if (out[k] === undefined) out[k] = val;
        return;
      }
      if (out[canon] === undefined || out[canon] === null || out[canon] === '') out[canon] = val;
    });
    return out;
  }

  function buildRaw(rec, opts) {
    var delimited = !!opts.delimited;
    var senses = sensesOf(rec, delimited);
    var raw = {
      lang: str(rec.lang),
      spelling: str(rec.headword),
      kana: str(rec.reading),
      romaji: str(rec.romaji),
      pos: str(rec.pos),
      level: str(rec.level),
      senses: senses,
      readings: listValue(rec.readings, delimited),
      forms: listValue(rec.forms, delimited),
      synonyms: listValue(rec.synonyms, delimited),
      antonyms: listValue(rec.antonyms, delimited),
      confusables: listValue(rec.confusables, delimited),
      collocations: listValue(rec.collocations, delimited),
      dicts: listValue(rec.dicts, delimited),
      grammar: str(rec.grammar),
      ipa: str(rec.ipa),
      pitch: rec.pitch == null ? '' : str(rec.pitch),
      generatedByAI: toBool(rec.generatedByAI),
      reviewStatus: str(rec.reviewStatus),
      sourceId: str(rec.sourceId) || str(opts.source) || 'import',
      license: str(rec.license) || str(opts.license) || ''
    };
    if (rec.id) raw.id = str(rec.id);
    var ex = rec.example;
    if (ex && typeof ex === 'object') {
      raw.example = {
        text: str(ex.text || ex.ja || ex.jp || ex.sentence),
        trans: str(ex.trans || ex.zh || rec.trans),
        scene: str(ex.scene)
      };
      if (!raw.example.text) delete raw.example;
    } else if (ex) {
      raw.example = { text: str(ex), trans: str(rec.trans), scene: '' };
    }
    return raw;
  }

  function langOf(rec, raw, opts) {
    var l = str(rec.lang).toLowerCase();
    if (l) {
      if (l === 'jp' || l === 'jpn' || l === 'japanese') return 'ja';
      if (l === 'eng' || l === 'english') return 'en';
      return l;
    }
    var head = raw.spelling;
    if (raw.kana || T.RE_KANA.test(head)) return 'ja';
    if (T.RE_HAN.test(head) && !T.hasLatin(head)) return opts.defaultLang === 'en' ? 'en' : 'ja';
    if (T.hasLatin(head)) return 'en';
    return opts.defaultLang === 'en' ? 'en' : 'ja';
  }

  function isReviewed(status) {
    return /^(verified|approved|reviewed)$/.test(str(status).toLowerCase());
  }

  /* 生成待入库 raw 并执行词条级校验；不检查重复，不分配批次。 */
  function prepareRow(row, opts) {
    var o = opts || {};
    var rec = canonicalize(row);
    var raw = buildRaw(rec, o);
    if (!raw.spelling) return { ok: false, code: 'missing-headword' };
    if (T.charLen(raw.spelling) > 60) {
      return { ok: false, code: 'headword-too-long', headword: raw.spelling };
    }
    var lang = langOf(rec, raw, o);
    if (lang !== 'ja' && lang !== 'en') {
      return { ok: false, code: 'unsupported-lang', headword: raw.spelling, detail: { lang: lang } };
    }
    raw.lang = lang;
    var probe = D.model.normalize(raw);
    if (!probe.senses.length) return { ok: false, code: 'missing-sense', headword: raw.spelling, raw: raw };
    if (!probe.primaryZh) return { ok: false, code: 'missing-zh', headword: raw.spelling, raw: raw };
    if (lang === 'ja' && !probe.reading) return { ok: false, code: 'missing-reading', headword: raw.spelling, raw: raw };
    if (probe.ai) {
      if (!isReviewed(rec.reviewStatus)) {
        return { ok: false, code: 'ai-unverified', headword: raw.spelling, raw: raw };
      }
      if (!o.allowReviewedAI) {
        return { ok: false, code: 'ai-unverified', headword: raw.spelling, raw: raw, detail: { reviewed: true } };
      }
    }
    return {
      ok: true,
      raw: raw,
      probe: probe,
      sig: D.model.signature(probe),
      note: probe.ai ? 'ai-reviewed' : ''
    };
  }

  /* ------------------------------ 读入 ------------------------------ */

  function lineOf(row, idx) {
    return row && typeof row.__line === 'number' ? row.__line : idx + 1;
  }

  function readRows(text, opts) {
    var o = opts || {};
    var src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (!src.trim()) return { ok: false, error: D.error('IMPORT_EMPTY', '导入内容为空') };
    if (src.length > LIMITS.maxBytes) {
      return {
        ok: false,
        error: D.error('PARSE_FAILED', '导入内容超过大小限制', { bytes: src.length, limit: LIMITS.maxBytes })
      };
    }
    var fmt = resolveFormat(src, o);
    if (fmt === 'sqlite') {
      return {
        ok: false,
        format: fmt,
        error: D.error('INVALID_FORMAT', 'SQLite 数据库不能直接导入，请先导出为 JSON 或 CSV', { format: fmt })
      };
    }
    if (fmt === 'unknown') {
      return {
        ok: false,
        format: fmt,
        error: D.error('INVALID_FORMAT', '无法识别导入格式，请显式指定 format', { fileName: str(o.fileName) })
      };
    }
    var parsed = parseByFormat(src, fmt);
    if (!parsed.ok) return { ok: false, format: fmt, error: parsed.error };
    if (!parsed.rows.length) {
      return { ok: false, format: fmt, error: D.error('IMPORT_EMPTY', '导入内容没有词条', { format: fmt }) };
    }
    if (parsed.rows.length > LIMITS.maxEntries) {
      return {
        ok: false,
        format: fmt,
        error: D.error('PARSE_FAILED', '单次导入词条数超过上限', { count: parsed.rows.length, limit: LIMITS.maxEntries })
      };
    }
    /* attempted 包含读取阶段就失败的行（如 JSONL 坏行），用于如实汇报“解析了几条”。 */
    var readErrors = parsed.errors || [];
    return {
      ok: true,
      format: fmt,
      rows: parsed.rows,
      errors: readErrors,
      attempted: parsed.rows.length + readErrors.length
    };
  }

  /* 只解析与整形，不写批次，用于导入前预览。 */
  function parse(text, opts) {
    var o = opts || {};
    var read = readRows(text, o);
    if (!read.ok) return read;
    var delimited = read.format === 'csv' || read.format === 'tsv';
    var rows = [];
    var errors = read.errors.slice();
    read.rows.forEach(function (row, idx) {
      var prep = prepareRow(row, {
        delimited: delimited,
        defaultLang: o.defaultLang,
        source: o.source,
        license: o.license,
        allowReviewedAI: o.allowReviewedAI
      });
      if (prep.ok) {
        prep.raw.__line = lineOf(row, idx);
        rows.push(prep.raw);
      } else {
        errors.push({
          line: lineOf(row, idx),
          code: prep.code,
          headword: prep.headword || '',
          detail: prep.detail || null
        });
      }
    });
    return {
      ok: true,
      format: read.format,
      rows: rows,
      errors: errors.slice(0, LIMITS.maxErrors),
      parsed: read.attempted,
      rejected: errors.length
    };
  }

  /* ------------------------------ 重建 ------------------------------ */

  function overlayIds() {
    var ids = Object.create(null);
    state.batches.forEach(function (b) {
      if (b.status !== 'active') return;
      b.entries.forEach(function (e) { ids[e.id] = 1; });
    });
    return ids;
  }

  function baseWords(exclude) {
    var S = W.WF && W.WF.Store;
    var extra = W.DICT_EXTRA_WORDS && W.DICT_EXTRA_WORDS.length ? W.DICT_EXTRA_WORDS : [];
    if (S && typeof S.allWords === 'function') return S.allWords().concat(extra);
    var drop = exclude || Object.create(null);
    var rest = D.model.all().filter(function (e) { return !drop[e.entryId]; })
      .map(function (e) { return e.raw; });
    return rest.concat(extra);
  }

  function rebuild(excludeIds) {
    var t0 = D.util.now();
    var words = baseWords(excludeIds || overlayIds());
    var active = 0;
    state.batches.forEach(function (b) {
      if (b.status !== 'active') return;
      active++;
      b.entries.forEach(function (e) { words.push(e); });
    });
    var summary = D.model.build(words, { source: 'store+import' });
    D.index.build(D.model.all());
    D.relations.reset();
    var out = {
      entries: summary.total,
      activeBatches: active,
      ms: D.util.now() - t0
    };
    D.log.info('INGEST_REBUILD', '导入批次合并后重建索引', out);
    return out;
  }

  /* ------------------------------ 导入 / 回滚 ------------------------------ */

  function importText(text, opts) {
    var t0 = D.util.now();
    var o = opts || {};
    load();
    var read = readRows(text, o);
    if (!read.ok) return read;

    var fmt = read.format;
    var delimited = fmt === 'csv' || fmt === 'tsv';
    var existing = Object.create(null);
    var usedIds = Object.create(null);
    D.model.all().forEach(function (e) {
      existing[D.model.signature(e)] = e.entryId;
      usedIds[e.entryId] = 1;
    });
    var batchId = D.util.uid('imp');
    var batchSigs = Object.create(null);
    var accepted = [];
    var errors = read.errors.slice();
    var duplicates = 0;
    var duplicateSamples = [];
    var aiReviewed = 0;

    read.rows.forEach(function (row, idx) {
      var line = lineOf(row, idx);
      var prep = prepareRow(row, {
        delimited: delimited,
        defaultLang: o.defaultLang,
        source: o.source,
        license: o.license,
        allowReviewedAI: o.allowReviewedAI
      });
      if (!prep.ok) {
        errors.push({
          line: line,
          code: prep.code,
          headword: prep.headword || '',
          detail: prep.detail || null
        });
        return;
      }
      var sig = prep.sig;
      var dup = '';
      if (existing[sig]) dup = 'existing';
      else if (batchSigs[sig]) dup = 'batch';
      if (dup) {
        duplicates++;
        if (duplicateSamples.length < 10) {
          duplicateSamples.push({
            line: line,
            headword: prep.raw.spelling,
            keep: dup === 'existing' ? existing[sig] : batchSigs[sig],
            reason: dup
          });
        }
        return;
      }
      var providedId = str(prep.raw.id);
      if (providedId && usedIds[providedId]) {
        errors.push({
          line: line,
          code: 'duplicate-id',
          headword: prep.raw.spelling,
          detail: { id: providedId }
        });
        return;
      }
      if (providedId) {
        prep.raw.id = providedId;
      } else {
        var baseId = 'imp-' + D.util.hash(sig);
        var id = baseId;
        var n = 2;
        while (usedIds[id]) { id = baseId + '-' + (n++); }
        prep.raw.id = id;
      }
      prep.raw.importBatch = batchId;
      usedIds[prep.raw.id] = 1;
      batchSigs[sig] = prep.raw.id;
      if (prep.note === 'ai-reviewed') aiReviewed++;
      accepted.push(prep.raw);
    });

    var rejected = errors.length;
    if (!accepted.length) {
      return {
        ok: false,
        format: fmt,
        error: D.error('IMPORT_EMPTY', '没有可导入的有效词条', {
          parsed: read.attempted,
          duplicates: duplicates,
          rejected: rejected,
          errors: errors.slice(0, 10)
        })
      };
    }

    var batch = {
      batchId: batchId,
      createdAt: D.util.now(),
      format: fmt,
      fileName: str(o.fileName),
      source: str(o.source) || 'import',
      license: str(o.license),
      status: 'active',
      counts: {
        parsed: read.attempted,
        accepted: accepted.length,
        duplicates: duplicates,
        rejected: rejected,
        aiReviewed: aiReviewed
      },
      entries: accepted,
      errors: errors.slice(0, LIMITS.maxErrors)
    };
    state.batches.push(batch);
    var rebuilt = rebuild();
    state.lastImportAt = D.util.now();
    var persisted = save();

    var entryIds = accepted.map(function (e) { return e.id; });
    var missing = entryIds.filter(function (id) { return !D.model.get(id); });
    if (missing.length) {
      D.log.warn('INGEST_VERIFY', '部分导入词条在重建后未进入模型', {
        batchId: batchId, missing: missing.slice(0, 10)
      });
    }
    D.log.info('INGEST_DONE', '词条导入完成', {
      batchId: batchId,
      format: fmt,
      parsed: read.attempted,
      accepted: accepted.length,
      duplicates: duplicates,
      rejected: rejected
    });
    return {
      ok: true,
      batchId: batchId,
      format: fmt,
      parsed: read.attempted,
      accepted: accepted.length,
      duplicates: duplicates,
      rejected: rejected,
      aiReviewed: aiReviewed,
      entryIds: entryIds,
      missing: missing.length,
      errors: errors.slice(0, 20),
      duplicateSamples: duplicateSamples,
      entries: D.model.size(),
      buildMs: rebuilt.ms,
      persisted: persisted,
      storageKey: KEY,
      ms: D.util.now() - t0
    };
  }

  function findBatch(batchId) {
    for (var i = 0; i < state.batches.length; i++) {
      if (state.batches[i].batchId === batchId) return state.batches[i];
    }
    return null;
  }

  function rollback(batchId) {
    load();
    var batch = findBatch(str(batchId));
    if (!batch) {
      return { ok: false, error: D.error('BATCH_NOT_FOUND', '导入批次不存在', { batchId: str(batchId) }) };
    }
    if (batch.status !== 'active') {
      return {
        ok: false,
        error: D.error('BATCH_NOT_ACTIVE', '该批次已回滚，无需重复操作', { batchId: batch.batchId, status: batch.status })
      };
    }
    batch.status = 'rolled-back';
    batch.rolledBackAt = D.util.now();
    var rebuilt = rebuild();
    var persisted = save();
    D.log.info('INGEST_ROLLBACK', '导入批次已回滚', {
      batchId: batch.batchId, entries: batch.entries.length
    });
    return {
      ok: true,
      batchId: batch.batchId,
      status: batch.status,
      removed: batch.entries.length,
      entries: D.model.size(),
      buildMs: rebuilt.ms,
      persisted: persisted
    };
  }

  /* 启动时恢复已持久化批次；模型未就绪时只标记 pending，交由上层初始化后重试。 */
  function hydrate() {
    load();
    var active = state.batches.filter(function (b) { return b.status === 'active'; });
    if (!active.length) return { ok: true, restored: 0, entries: D.model.size(), buildMs: 0 };
    if (!D.model.isReady()) {
      return { ok: true, restored: active.length, pending: true, entries: D.model.size(), buildMs: 0 };
    }
    var rebuilt = rebuild();
    var missing = 0;
    active.forEach(function (b) {
      b.entries.forEach(function (e) { if (!D.model.get(e.id)) missing++; });
    });
    if (missing) {
      D.log.warn('INGEST_HYDRATE', '持久化批次与当前词库存在冲突，部分词条未生效', {
        restored: active.length, missing: missing
      });
    }
    return {
      ok: true,
      restored: active.length,
      missing: missing,
      entries: D.model.size(),
      buildMs: rebuilt.ms
    };
  }

  function versions() {
    load();
    return state.batches.slice().sort(function (a, b) { return b.createdAt - a.createdAt; })
      .map(function (b) {
        return {
          batchId: b.batchId,
          status: b.status,
          format: b.format,
          fileName: b.fileName || '',
          source: b.source || '',
          license: b.license || '',
          createdAt: b.createdAt,
          rolledBackAt: b.rolledBackAt || null,
          counts: b.counts || null,
          entries: b.entries.length
        };
      });
  }

  function stats() {
    load();
    var active = state.batches.filter(function (b) { return b.status === 'active'; });
    var imported = 0;
    var rejected = 0;
    var duplicates = 0;
    var byFormat = {};
    state.batches.forEach(function (b) {
      byFormat[b.format] = (byFormat[b.format] || 0) + 1;
      rejected += (b.counts && b.counts.rejected) || 0;
      duplicates += (b.counts && b.counts.duplicates) || 0;
    });
    active.forEach(function (b) { imported += b.entries.length; });
    return {
      batches: state.batches.length,
      activeBatches: active.length,
      importedEntries: imported,
      rejectedEntries: rejected,
      duplicateEntries: duplicates,
      lastImportAt: state.lastImportAt,
      persisted: state.batches.length ? state.persistError === null : null,
      persistError: state.persistError,
      storageKey: KEY,
      byFormat: byFormat,
      limits: { maxBytes: LIMITS.maxBytes, maxEntries: LIMITS.maxEntries }
    };
  }

  function reset() {
    var exclude = overlayIds();
    state.batches = [];
    state.lastImportAt = 0;
    state.persistError = null;
    var s = storage();
    if (s) {
      try { s.removeItem(KEY); }
      catch (e) { D.log.warn('INGEST_STORAGE', '导入批次清理失败', { message: str(e && e.message) }); }
    }
    var rebuilt = rebuild(exclude);
    D.log.info('INGEST_RESET', '已清空全部导入批次', { entries: rebuilt.entries });
    return { ok: true, cleared: true, entries: D.model.size(), buildMs: rebuilt.ms };
  }

  D.ingest = {
    VERSION: '1.0',
    STORAGE_KEY: KEY,
    LIMITS: LIMITS,
    FORMATS: ['json', 'jsonl', 'csv', 'tsv', 'xml'],
    parse: parse,
    readRows: readRows,
    importText: importText,
    rebuild: rebuild,
    rollback: rollback,
    versions: versions,
    hydrate: hydrate,
    stats: stats,
    reset: reset,
    _state: state
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
