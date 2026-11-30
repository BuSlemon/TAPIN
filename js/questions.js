﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 题型引擎
 * 10 种题型，全部从真实词条数据生成；数据不足时自动降级，不生成伪题。
 */
(function (W) {
  'use strict';

  var TYPES = {
    'meaning': { label: '单词选释义', bucket: 'meaning', difficulty: 1.0, mode: 'choice' },
    'reverse': { label: '释义选单词', bucket: 'meaning', difficulty: 1.0, mode: 'choice' },
    'listen-word': { label: '听音选词', bucket: 'listening', difficulty: 1.1, mode: 'choice', audio: true },
    'listen-meaning': { label: '听音选义', bucket: 'listening', difficulty: 1.15, mode: 'choice', audio: true },
    'cloze': { label: '例句填空', bucket: 'cloze', difficulty: 1.15, mode: 'choice' },
    'context': { label: '语境理解', bucket: 'cloze', difficulty: 1.1, mode: 'choice' },
    'spelling': { label: '拼写挑战', bucket: 'spelling', difficulty: 1.25, mode: 'input' },
    'synonym': { label: '近义辨析', bucket: 'relation', difficulty: 1.1, mode: 'choice' },
    'confusable': { label: '易混辨析', bucket: 'relation', difficulty: 1.1, mode: 'choice' },
    'form': { label: '词形变化', bucket: 'spelling', difficulty: 1.05, mode: 'choice' }
  };

  var BUCKETS = {
    meaning: ['meaning', 'reverse'],
    listening: ['listen-word', 'listen-meaning'],
    cloze: ['cloze', 'context'],
    relation: ['synonym', 'confusable'],
    spelling: ['spelling', 'form']
  };

  function rnd() { return Math.random(); }
  function shuffle(a) {
    var arr = a.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function normalizeText(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }
  function levelIndex(lang, level) {
    var order = (W.LEVEL_ORDER && W.LEVEL_ORDER[lang]) || [];
    var i = order.indexOf(level);
    return i < 0 ? 2 : i;
  }
  function hasCJK(s) {
    return /[\u4e00-\u9fff]/.test(String(s || ''));
  }
  /* 中文用户的释义必须来自中文，且只取首义，避免用次要义项冒充正确答案 */
  function firstDef(w) {
    var s = w && w.senses && w.senses[0];
    if (!s) return '';
    if (s.defZh && hasCJK(s.defZh)) return s.defZh;
    if (hasCJK(s.def)) return s.def;
    return '';
  }

  function assemble(correctText, distractorTexts) {
    var list = [{ text: correctText, correct: true }];
    var seen = {};
    seen[normalizeText(correctText)] = 1;
    for (var i = 0; i < distractorTexts.length && list.length < 4; i++) {
      var t = distractorTexts[i];
      if (!t) continue;
      var k = normalizeText(t);
      if (seen[k]) continue;
      seen[k] = 1;
      list.push({ text: t, correct: false });
    }
    if (list.length < 4) return null;
    var shuffled = shuffle(list);
    var options = shuffled.map(function (o, idx) { return { id: 'opt-' + idx, text: o.text }; });
    var ansIdx = shuffled.findIndex(function (o) { return o.correct; });
    return { options: options, answerId: options[ansIdx].id, answerText: correctText };
  }

  var NEAR_CACHE = {};
  function resetNearCache() { NEAR_CACHE = {}; }

  /**
   * 近似词池：按等级距离取候选，避免每次对整本词库排序。
   * 词库规模达到数万时，题型生成的开销仍然保持常量级。
   */
  function nearWords(pool, word) {
    var lv = levelIndex(word.lang, word.level);
    var key = word.lang + '|' + lv + '|' + pool.length;
    var buckets = NEAR_CACHE[key];
    if (!buckets) {
      buckets = {};
      pool.forEach(function (w) {
        if (w.lang !== word.lang) return;
        var k = levelIndex(w.lang, w.level);
        if (!buckets[k]) buckets[k] = [];
        buckets[k].push(w);
      });
      NEAR_CACHE[key] = buckets;
    }
    var out = [];
    for (var d = 0; d <= 8 && out.length < 48; d++) {
      [lv - d, lv + d].forEach(function (k) {
        var arr = buckets[k];
        if (!arr) return;
        for (var i = 0; i < arr.length && out.length < 48; i++) {
          if (arr[i].id !== word.id) out.push(arr[i]);
        }
      });
    }
    return out;
  }

  /* ---------------- 例句挖空 ---------------- */
  function blankRegion(word, text) {
    if (!text) return null;
    if (word.lang === 'ja') {
      for (var len = word.spelling.length; len >= 1; len--) {
        var sub = word.spelling.slice(0, len);
        var idx = text.indexOf(sub);
        if (idx >= 0) return { start: idx, end: idx + len, matched: sub };
      }
      return null;
    }
    var cands = [word.spelling].concat(word.forms || []);
    var best = null;
    cands.forEach(function (c) {
      if (!c || c === '—' || c.length < 2) return;
      var re = new RegExp('\\b' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      var m = re.exec(text);
      if (m && (!best || m[0].length > best.matched.length)) {
        best = { start: m.index, end: m.index + m[0].length, matched: m[0] };
      }
    });
    return best;
  }

  function clozeSentence(word) {
    if (!word.example || !word.example.text) return null;
    var region = blankRegion(word, word.example.text);
    if (!region) return null;
    var text = word.example.text;
    return {
      before: text.slice(0, region.start),
      after: text.slice(region.end),
      blank: text.slice(region.start, region.end),
      matched: region.matched,
      full: text
    };
  }

  /* ---------------- 题型可用性 ---------------- */
  function availability(word, pool) {
    var av = {};
    var sameLang = nearWords(pool, word);
    av['meaning'] = sameLang.length >= 3 && !!firstDef(word);
    av['reverse'] = sameLang.length >= 3 && !!firstDef(word);
    var tts = W.Audio && W.Audio.ttsAvailable && W.Audio.ttsAvailable(word.lang);
    av['listen-word'] = !!tts && sameLang.length >= 3;
    av['listen-meaning'] = !!tts && sameLang.length >= 3 && !!firstDef(word);
    av['cloze'] = !!word.example && !!word.example.text && sameLang.length >= 3;
    av['context'] = av['cloze'] && !!word.example.trans;
    av['spelling'] = (word.lang === 'ja'
      ? !!word.kana
      : !!firstDef(word)) && word.spelling.length >= 2;
    av['synonym'] = (word.synonyms || []).length > 0 && sameLang.length >= 3;
    av['confusable'] = (word.confusables || []).length > 0 && sameLang.length >= 3;
    av['form'] = ((word.pos || '').indexOf('动词') >= 0 && (word.forms || []).length >= 4) ||
      ((word.pos || '').indexOf('verb') >= 0 && (word.forms || []).length >= 4) ||
      ((word.pos || '').indexOf('noun') >= 0 && (word.forms || []).length === 1 && (word.pos || '').indexOf('verb') < 0);
    // 实际可否组出 4 个选项
    Object.keys(av).forEach(function (t) {
      if (!av[t]) return;
      try {
        var q = make(t, word, pool, { index: 0, sessionId: 'probe' });
        if (!q || (!q.inputMode && (!q.options || q.options.length !== 4))) av[t] = false;
      } catch (e) { av[t] = false; }
    });
    return av;
  }

  function chooseType(word, pool, ctx) {
    var av = availability(word, pool);
    var forced = ctx.forceTypes || null;
    if (forced) {
      for (var i = 0; i < forced.length; i++) { if (av[forced[i]]) return forced[i]; }
    }
    var prefer = ctx.kind === 'review'
      ? ['spelling', 'relation', 'cloze', 'meaning', 'listening']
      : ['meaning', 'listening', 'cloze', 'relation', 'spelling'];

    var available = Object.keys(av).filter(function (t) { return av[t]; });
    if (!available.length) return 'meaning';

    var weighted = [];
    var ratio = (W.Store && W.Store.settings().questionRatio) || { meaning: 30, listening: 20, cloze: 20, relation: 15, spelling: 15 };
    prefer.forEach(function (bucketKey, pi) {
      var types = BUCKETS[bucketKey].filter(function (t) { return av[t]; });
      if (!types.length) return;
      var weight = (ratio[bucketKey] || 10) * Math.pow(0.55, pi);
      weighted.push({ types: types, weight: weight });
    });
    var total = weighted.reduce(function (s, x) { return s + x.weight; }, 0);
    var r = rnd() * total;
    for (var i = 0; i < weighted.length; i++) {
      r -= weighted[i].weight;
      if (r <= 0) return weighted[i].types[Math.floor(rnd() * weighted[i].types.length)];
    }
    return available[0];
  }

  /* ---------------- 各题型构造 ---------------- */
  function make(type, word, pool, ctx) {
    var near = nearWords(pool, word);
    var base = {
      id: 'q-' + (ctx.sessionId || 'x') + '-' + ctx.index,
      type: type,
      typeLabel: TYPES[type].label,
      wordId: word.id,
      lang: word.lang,
      difficulty: TYPES[type].difficulty,
      mode: TYPES[type].mode || 'choice',
      inputMode: TYPES[type].mode === 'input' ? 'text' : null,
      audio: !!TYPES[type].audio,
      audioText: null,
      hint: null,
      example: word.example || null
    };

    if (type === 'meaning' || type === 'reverse') {
      var correctDef = firstDef(word);
      if (!correctDef) return null;
      var defs = near.map(firstDef).filter(Boolean);
      if (type === 'meaning') {
        var a1 = assemble(correctDef, defs);
        if (!a1) return null;
        return Object.assign(base, {
          promptKind: 'word',
          prompt: word.spelling,
          promptSub: word.kana ? word.kana + (word.romaji ? ' · ' + word.romaji : '') : (word.ipa || ''),
          question: '选择正确的释义',
          options: a1.options,
          answerId: a1.answerId,
          answerText: a1.answerText,
          hint: word.kana ? '读音：' + word.kana : (word.ipa ? '音标：' + word.ipa : null)
        });
      }
      var a2 = assemble(word.spelling, near.map(function (w) { return w.spelling; }));
      if (!a2) return null;
      return Object.assign(base, {
        promptKind: 'text',
        prompt: correctDef,
        promptSub: word.pos,
        question: '选择对应的单词',
        options: a2.options,
        answerId: a2.answerId,
        answerText: a2.answerText,
        hint: '首字母：' + word.spelling.slice(0, 1) + ' · 共 ' + word.spelling.length + ' 个字符'
      });
    }

    if (type === 'listen-word' || type === 'listen-meaning') {
      var spoken = word.lang === 'ja' ? (word.kana || word.spelling) : word.spelling;
      base.audioText = spoken;
      base.promptKind = 'audio';
      base.prompt = '♪';
      base.promptSub = word.lang === 'ja' ? '日语发音' : '英语发音';
      if (type === 'listen-word') {
        var a3 = assemble(word.spelling, near.map(function (w) { return w.spelling; }));
        if (!a3) return null;
        return Object.assign(base, {
          question: '听到的是哪个单词？',
          options: a3.options, answerId: a3.answerId, answerText: a3.answerText,
          hint: '共 ' + word.spelling.length + ' 个字符'
        });
      }
      var listenDef = firstDef(word);
      if (!listenDef) return null;
      var a4 = assemble(listenDef, near.map(firstDef).filter(Boolean));
      if (!a4) return null;
      return Object.assign(base, {
        question: '听到的单词是什么意思？',
        options: a4.options, answerId: a4.answerId, answerText: a4.answerText,
        hint: '首字母：' + (word.kana || word.spelling).slice(0, 1)
      });
    }

    if (type === 'cloze' || type === 'context') {
      var cz = clozeSentence(word);
      if (!cz) return null;
      // 干扰项不能出现在原句中
      var poolSpell = near.map(function (w) { return w.spelling; }).filter(function (s) {
        return cz.full.indexOf(s) < 0;
      });
      if (type === 'context') {
        var contextDef = firstDef(word);
        if (!contextDef) return null;
        var defsC = near.map(firstDef).filter(Boolean);
        var a5 = assemble(contextDef, defsC);
        if (!a5) return null;
        return Object.assign(base, {
          promptKind: 'sentence',
          prompt: cz.full,
          /* 不在题面直接给出整句译文：会直接泄露划线词的含义，译文只放在「提示」里 */
          question: '根据语境，划线部分最接近的含义是？',
          highlight: cz.matched,
          options: a5.options, answerId: a5.answerId, answerText: a5.answerText,
          hint: word.example.trans
        });
      }
      var a6 = assemble(word.spelling, poolSpell);
      if (!a6) return null;
      return Object.assign(base, {
        promptKind: 'cloze',
        prompt: cz.before + '＿＿＿＿' + cz.after,
        promptSub: '填入最合适的单词',
        question: '例句填空',
        options: a6.options, answerId: a6.answerId, answerText: a6.answerText,
        hint: word.example.trans ? '句意：' + word.example.trans : null
      });
    }

    if (type === 'spelling') {
      if (word.lang === 'en') {
        var spellDef = firstDef(word);
        if (!spellDef) return null;
        return Object.assign(base, {
          promptKind: 'text',
          prompt: spellDef,
          promptSub: word.pos + ' · ' + word.spelling.length + ' 个字母',
          question: '拼出这个单词',
          inputMode: 'text',
          placeholder: '输入英文单词',
          options: [],
          answerId: '__input__',
          answerText: word.spelling,
          accept: [normalizeText(word.spelling)],
          hint: '首字母：' + word.spelling.slice(0, 1)
        });
      }
      return Object.assign(base, {
        promptKind: 'word',
        prompt: word.spelling,
        promptSub: word.pos,
        question: '写出这个单词的假名读音',
        inputMode: 'text',
        placeholder: '输入平假名',
        options: [],
        answerId: '__input__',
        answerText: word.kana,
        accept: [normalizeText(word.kana), normalizeText(word.romaji || '')]
          .concat((word.readings || []).map(normalizeText))
          .filter(Boolean),
        hint: '首字：' + word.kana.slice(0, 1) + ' · 共 ' + word.kana.length + ' 个假名'
      });
    }

    if (type === 'synonym') {
      var syn = (word.synonyms || [])[0];
      if (!syn) return null;
      var distr = near.map(function (w) { return w.spelling; }).filter(function (s) {
        return (word.synonyms || []).indexOf(s) < 0 && s !== word.spelling;
      });
      var a7 = assemble(syn, distr);
      if (!a7) return null;
      return Object.assign(base, {
        promptKind: 'word',
        prompt: word.spelling,
        promptSub: word.kana || word.ipa || '',
        question: '与它意思最接近的是？',
        options: a7.options, answerId: a7.answerId, answerText: a7.answerText,
        hint: '词性：' + word.pos
      });
    }

    if (type === 'confusable') {
      var conf = (word.confusables || [])[0];
      if (!conf) return null;
      var cz2 = clozeSentence(word);
      var distr2 = (word.confusables || []).concat([word.spelling]);
      var nearSpell = near.map(function (w) { return w.spelling; });
      var a8 = assemble(word.spelling, distr2.concat(nearSpell));
      if (!a8) return null;
      if (cz2) {
        return Object.assign(base, {
          promptKind: 'cloze',
          prompt: cz2.before + '＿＿＿＿' + cz2.after,
          promptSub: '注意易混淆词',
          question: '选出正确的词填入空格',
          options: a8.options, answerId: a8.answerId, answerText: a8.answerText,
          hint: '易混词：' + distr2.join(' / ')
        });
      }
      return Object.assign(base, {
        promptKind: 'word',
        prompt: word.spelling,
        promptSub: word.kana || word.ipa || '',
        question: '以下哪个词最容易与它混淆？',
        options: a8.options, answerId: a8.answerId, answerText: a8.answerText,
        hint: '首字母：' + word.spelling.slice(0, 1)
      });
    }

    if (type === 'form') {
      if (word.lang === 'ja') {
        var te = word.forms[2];
        var otherForms = [word.forms[0], word.forms[1], word.forms[3]].filter(Boolean);
        var a9 = assemble(te, otherForms);
        if (!a9) return null;
        return Object.assign(base, {
          promptKind: 'word',
          prompt: word.spelling,
          promptSub: word.pos,
          question: '它的「て形」是？',
          options: a9.options, answerId: a9.answerId, answerText: a9.answerText,
          hint: '参考：ます形 ' + word.forms[0]
        });
      }
      if ((word.pos || '').indexOf('noun') >= 0 && (word.forms || []).length === 1) {
        var a10 = assemble(word.forms[0], near.map(function (w) { return (w.forms || [])[0]; }).filter(Boolean));
        if (!a10) return null;
        return Object.assign(base, {
          promptKind: 'word',
          prompt: word.spelling,
          promptSub: word.pos,
          question: '它的复数形式是？',
          options: a10.options, answerId: a10.answerId, answerText: a10.answerText,
          hint: '读音：' + (word.ipa || '—')
        });
      }
      var past = word.forms[0];
      var a11 = assemble(past, [word.forms[1], word.forms[2], word.forms[3]]);
      if (!a11) return null;
      return Object.assign(base, {
        promptKind: 'word',
        prompt: word.spelling,
        promptSub: word.pos + ' · ' + (word.ipa || ''),
        question: '它的过去式是？',
        options: a11.options, answerId: a11.answerId, answerText: a11.answerText,
        hint: '原形：' + word.spelling
      });
    }

    return null;
  }

  function build(word, pool, ctx) {
    if (!word) return null;
    var type = chooseType(word, pool, ctx);
    var q = make(type, word, pool, ctx);
    if (!q) {
      var fallbacks = ['meaning', 'reverse', 'spelling', 'cloze'];
      for (var i = 0; i < fallbacks.length; i++) {
        q = make(fallbacks[i], word, pool, ctx);
        if (q) break;
      }
    }
    if (!q) return null;
    q.id = 'q-' + (ctx.sessionId || 'x') + '-' + ctx.index;
    q.hintUsedDefault = false;
    return q;
  }

  /** 校验答案（用于文本输入题） */
  function checkInput(question, input) {
    var norm = normalizeText(input);
    if (!norm) return false;
    var accept = question.accept || [normalizeText(question.answerText)];
    return accept.indexOf(norm) >= 0;
  }

  W.Questions = {
    TYPES: TYPES,
    BUCKETS: BUCKETS,
    build: build,
    make: make,
    availability: availability,
    checkInput: checkInput,
    resetNearCache: resetNearCache,
    normalizeText: normalizeText,
    blankRegion: blankRegion
  };
})(window.WF = window.WF || {});
