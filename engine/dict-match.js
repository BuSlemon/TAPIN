/* TAPIN 辞书引擎｜召回与排序层
 * 多路召回（表記/读音/罗马音/词形/折叠/前缀/子串/汉字/关联/释义/纠错/长句切分），
 * 合并去重、加权排序、置信度与匹配解释。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;

  /* 各通道基础分：精确匹配高于派生，派生高于模糊，模糊高于释义。
   * 排序必须体现「完整输入」优先：别名/官方名与精确表記同级，片段只能作为补充。 */
  var SCORE = {
    exact: 1.0,
    headCompact: 0.98,
    alias: 0.99,
    aliasCompact: 0.985,
    fold: 0.95,
    kana: 0.96,
    romaji: 0.94,
    pinyin: 0.93,
    pinyinInitial: 0.89,
    form: 0.92,
    readingAlt: 0.90,
    morph: 0.88,
    romajiSay: 0.86,
    prefixHead: 0.78,
    prefixAlias: 0.77,
    prefixKana: 0.74,
    prefixPinyin: 0.73,
    prefixRomaji: 0.70,
    suffix: 0.66,
    segment: 0.64,
    bigramCov: 0.62,
    collocation: 0.60,
    substring: 0.55,
    kanji: 0.50,
    rel: 0.47,
    sense: 0.40,
    reverse: 0.48,
    def: 0.36,
    pinyinSound: 0.72,
    kanaSound: 0.71,
    phonetic: 0.70,
    shape: 0.66,
    fuzzy1: 0.60,
    fuzzy2: 0.50
  };

  /* 匹配层级：full（完整输入命中）> prefix/suffix > related。
   * 上层据此决定是否触发联网检索，以及候选与正式词条的展示层级。 */
  var CHANNEL_TIER = {
    exact: 'full', headCompact: 'full', alias: 'full', aliasCompact: 'full',
    fold: 'full', kana: 'full', romaji: 'full', pinyin: 'full',
    pinyinInitial: 'full',
    form: 'full', readingAlt: 'full', morph: 'full', romajiSay: 'full',
    prefixHead: 'prefix', prefixAlias: 'prefix', prefixKana: 'prefix',
    prefixPinyin: 'prefix', prefixRomaji: 'prefix', suffix: 'prefix',
    segment: 'related', bigramCov: 'related', collocation: 'related',
    substring: 'related', kanji: 'related', rel: 'related',
    sense: 'related', def: 'related', reverse: 'related',
    pinyinSound: 'fuzzy', kanaSound: 'fuzzy', phonetic: 'fuzzy', shape: 'fuzzy',
    fuzzy1: 'fuzzy', fuzzy2: 'fuzzy'
  };

  var TIER_RANK = { full: 3, prefix: 2, fuzzy: 1, related: 0 };

  var LEVEL_RANK = { N5: 1, N4: 2, N3: 3, N2: 4, N1: 5, A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

  function levelRank(entry) {
    var best = 9;
    entry.levels.forEach(function (l) {
      var r = LEVEL_RANK[String(l).toUpperCase()];
      if (r && r < best) best = r;
    });
    return best;
  }

  function langRank(entry, pref) {
    if (pref === 'ja' || pref === 'han') return entry.lang === 'ja' ? 0 : 1;
    if (pref === 'en') return entry.lang === 'en' ? 0 : 1;
    if (pref === 'zh') return entry.lang === 'zh' ? 0 : 1;
    return 0;
  }

  function tierOf(channel) {
    return CHANNEL_TIER[channel] || 'related';
  }

  function confidenceOf(score) {
    if (score >= 0.85) return 'high';
    if (score >= 0.60) return 'medium';
    return 'low';
  }

  function HitBag() {
    this.map = Object.create(null);
    this.order = [];
  }

  HitBag.prototype.add = function (entry, channel, score, detail) {
    if (!entry) return;
    var cur = this.map[entry.entryId];
    if (!cur) {
      cur = {
        entry: entry,
        score: score,
        bonus: 0,
        bestChannel: channel,
        reasons: [],
        matched: detail || channel
      };
      this.map[entry.entryId] = cur;
      this.order.push(cur);
    } else {
      /* 同一条目被多路命中：保留最高基础分，额外通道只给很小加成。 */
      if (score > cur.score) { cur.score = score; cur.matched = detail || channel; cur.bestChannel = channel; }
      cur.bonus = Math.min(0.03, cur.bonus + 0.01);
    }
    for (var i = 0; i < cur.reasons.length; i++) {
      if (cur.reasons[i].channel === channel) return;
    }
    cur.reasons.push({ channel: channel, score: score, detail: detail || '' });
  };

  HitBag.prototype.list = function () {
    var out = this.order.slice();
    out.forEach(function (h) { h.final = Math.min(1, h.score + h.bonus); });
    return out;
  };

  function variantsOfQuery(query, detected) {
    var out = Object.create(null);
    D.variants(query, detected).forEach(function (v) {
      if (!out[v.kind]) out[v.kind] = v.text;
    });
    return out;
  }

  function pickLimit(opts) {
    var n = opts && typeof opts.limit === 'number' ? opts.limit : D.config.maxResults;
    return D.util.clamp(n, 1, 200);
  }

  /* ------------------------------ 主检索 ------------------------------ */
  function search(query, options) {
    var opts = options || {};
    var t0 = D.util.now();
    var rawQuery = String(query == null ? '' : query);
    var detected = D.detect(rawQuery, opts.langHint);
    var q = detected.query;
    var limit = pickLimit(opts);
    var bag = new HitBag();
    var notes = [];
    var degraded = false;

    if (!q) {
      return emptyResult(detected, t0, 'EMPTY_QUERY');
    }
    if (T.charLen(q) > D.config.maxQueryLength) {
      return emptyResult(detected, t0, 'QUERY_TOO_LONG');
    }
    if (detected.isUrl) {
      return emptyResult(detected, t0, 'UNSUPPORTED_URL');
    }
    if (!D.index.ready()) {
      return emptyResult(detected, t0, 'ENGINE_NOT_READY');
    }

    var v = variantsOfQuery(q, detected);
    var key = v.key || T.key(q);
    var compact = v.compact || T.compact(q);
    var pref = opts.lang || detected.language;
    var sentenceMode = detected.type === 'sentence';

    /* 1. 完整词条：表記精确 / 紧凑 / 别名 / 官方名 / 简称 / 跨语言名 / 拼音 */
    var strong = false;
    D.index.head(key).forEach(function (e) { bag.add(e, 'exact', SCORE.exact, e.headword); strong = true; });
    if (compact !== key) {
      D.index.headCompact(compact).forEach(function (e) { bag.add(e, 'headCompact', SCORE.headCompact, e.headword); strong = true; });
    }
    D.util.uniq([key, compact]).forEach(function (k) {
      D.index.alias(k).forEach(function (e) { bag.add(e, 'alias', SCORE.alias, e.headword); strong = true; });
      D.index.aliasCompact(k).forEach(function (e) { bag.add(e, 'aliasCompact', SCORE.aliasCompact, e.headword); strong = true; });
      D.index.pinyin(k).forEach(function (e) { bag.add(e, 'pinyin', SCORE.pinyin, e.headword); strong = true; });
    });

    /* 1b. 拼音首字母 / 近音 / 音近拼写：容忍听音、缩写与拼写误差。
     * 首字母只接受辅音串（nh、zg），避免英文常见词被误当成拼音缩写。 */
    var pureLatin = /^[a-z]+$/.test(compact);
    if (D.cjk && pureLatin && compact.length >= 2 && compact.length <= 8 && opts.lang !== 'en') {
      D.cjk.pinyinInitials(q).forEach(function (init) {
        if (!init || init.length < 2 || init.length > 8 || /[aeiou]/.test(init)) return;
        D.index.pinyinInitial(init).forEach(function (e) {
          bag.add(e, 'pinyinInitial', SCORE.pinyinInitial, init.toUpperCase());
          strong = true;
        });
        D.index.prefix('pinyinInitial', init, 30).forEach(function (x) {
          bag.add(x.entry, 'pinyinInitial', SCORE.pinyinInitial - 0.08, x.key.toUpperCase());
        });
      });
      var pinyinSound = D.cjk.pinyinSound(compact);
      if (pinyinSound && pinyinSound.length >= 2 && pinyinSound !== compact) {
        D.index.pinyinSound(pinyinSound).forEach(function (e) {
          bag.add(e, 'pinyinSound', SCORE.pinyinSound, pinyinSound);
        });
      }
    }

    /* 2. 简繁 / 中日汉字折叠 */
    if (v.fold && v.fold !== key) {
      D.index.fold(v.fold).forEach(function (e) { bag.add(e, 'fold', SCORE.fold, e.headword); strong = true; });
    }
    if (v.simp && v.simp !== key) {
      D.index.fold(D.cjk.fold(v.simp)).forEach(function (e) { bag.add(e, 'fold', SCORE.fold, e.headword); strong = true; });
    }
    if (v.trad && v.trad !== key) {
      D.index.fold(D.cjk.fold(v.trad)).forEach(function (e) { bag.add(e, 'fold', SCORE.fold, e.headword); strong = true; });
    }

    /* 3. 读音 / 罗马音 */
    var kanaKeys = D.util.uniq([v.kana, v.hira, v.kanaFromRomaji].filter(Boolean));
    kanaKeys.forEach(function (k) {
      D.index.kana(T.key(k)).forEach(function (e) { bag.add(e, 'kana', SCORE.kana, e.reading); });
    });
    if (v.hiraNoLong) {
      D.index.kanaNoLong(D.cjk.foldKana(v.hiraNoLong)).forEach(function (e) {
        bag.add(e, 'kana', SCORE.kana - 0.02, e.reading);
      });
    }
    var rawRomaji = T.compact(q);
    /* 只有整条查询本身就是罗马音写法时才归一化整句；
     * 混合汉字/数字的长句（如 E2E検証語）截取拉丁片段会得到 “ee” 之类残片，
     * 直接当作完整罗马音会误命中「ええ」并压制联网补充。 */
    var latinQuery = detected.isRomajiCandidate === true;
    var romajiKeys = D.util.uniq([
      rawRomaji,
      v.romajiKey,
      latinQuery ? D.cjk.normalizeRomaji(q) : '',
      D.cjk.normalizeRomaji(v.romaji)
    ].filter(Boolean));
    romajiKeys.forEach(function (k) {
      D.index.romaji(k).forEach(function (e) {
        bag.add(e, 'romaji', SCORE.romaji, e.romaji || e.reading);
        if (latinQuery) strong = true;
      });
      /* 宽松罗马音（长音、训令式写法）只补召回，分数略低，不压过精确写法。 */
      D.index.romajiLoose(k).forEach(function (e) {
        bag.add(e, 'romaji', SCORE.romaji - 0.06, e.romaji || e.reading);
      });
    });
    if (v.romajiSay) {
      D.index.romajiSay(D.cjk.normalizeRomaji(v.romajiSay)).forEach(function (e) {
        bag.add(e, 'romajiSay', SCORE.romajiSay, e.romaji || e.reading);
      });
    }
    D.index.form(key).forEach(function (e) { bag.add(e, 'form', SCORE.form, e.headword); });
    D.index.readingAlt(key).forEach(function (e) { bag.add(e, 'readingAlt', SCORE.readingAlt, e.reading); });

    /* 谐音容错：假名归一（ぢ/じ、っ、ー、小写假名）与英文音近键。 */
    if (D.cjk && detected.hasKana && T.charLen(q) >= 2) {
      var kanaSound = D.cjk.kanaSound(q);
      if (kanaSound) {
        D.index.kanaSound(kanaSound).forEach(function (e) {
          bag.add(e, 'kanaSound', SCORE.kanaSound, kanaSound);
        });
      }
    }
    var englishQuery = pureLatin && compact.length >= 3 &&
      (detected.language === 'en' || opts.lang === 'en');
    if (D.cjk && englishQuery) {
      var phonetic = D.cjk.phoneticKey(compact);
      if (phonetic && phonetic.length >= 2 && phonetic !== compact) {
        D.index.phonetic(phonetic).forEach(function (e) {
          bag.add(e, 'phonetic', SCORE.phonetic, phonetic);
        });
      }
    }

    /* 4. 词形还原 */
    var morphHits = morphLookup(q, detected, key);
    morphHits.forEach(function (m) { bag.add(m.entry, 'morph', SCORE.morph - m.penalty, m.form); });

    /* 4b. 形近字容错：只替换一个字符，覆盖 日/目、シ/ツ、カ/力 等输入误差。 */
    if (D.cjk && !sentenceMode && T.charLen(q) <= 8 && (detected.hasHan || detected.hasKana)) {
      D.cjk.shapeVariants(compact, 24).forEach(function (sv) {
        var shapeKey = T.key(sv.text);
        D.index.head(shapeKey).forEach(function (e) {
          bag.add(e, 'shape', SCORE.shape, sv.from + '→' + sv.to);
        });
        D.index.kana(shapeKey).forEach(function (e) {
          bag.add(e, 'shape', SCORE.shape - 0.02, sv.from + '→' + sv.to);
        });
      });
    }

    /* 5. 前缀补全 / 后缀匹配（完整输入未命中时才展开） */
    if (!sentenceMode && T.charLen(q) >= 2) {
      D.index.prefix('head', key, D.config.prefixScan).forEach(function (x) {
        bag.add(x.entry, 'prefixHead', SCORE.prefixHead + lengthBonus(key, x.key), x.key);
      });
      D.index.prefix('alias', key, 60).forEach(function (x) {
        bag.add(x.entry, 'prefixAlias', SCORE.prefixAlias + lengthBonus(key, x.key), x.key);
      });
      if (v.kana) {
        D.index.prefix('kana', T.key(v.kana), 40).forEach(function (x) {
          bag.add(x.entry, 'prefixKana', SCORE.prefixKana + lengthBonus(T.key(v.kana), x.key), x.key);
        });
      }
      D.util.uniq([compact, key]).forEach(function (pk) {
        D.index.prefix('pinyin', pk, 40).forEach(function (x) {
          bag.add(x.entry, 'prefixPinyin', SCORE.prefixPinyin + lengthBonus(pk, x.key), x.key);
        });
      });
      D.util.uniq([rawRomaji, v.romajiKey]).filter(Boolean).forEach(function (rk) {
        D.index.prefix('romaji', rk, 30).forEach(function (x) {
          bag.add(x.entry, 'prefixRomaji', SCORE.prefixRomaji + lengthBonus(rk, x.key), x.key);
        });
      });
      /* 词尾 / 中间片段查询：只在没有完整命中时补充，避免干扰精确搜索。 */
      if (!strong && T.charLen(q) >= 3) {
        D.index.suffix(compact, 40).forEach(function (x) {
          bag.add(x.entry, 'suffix', SCORE.suffix + lengthBonus(compact, x.key), x.key);
        });
        cjkBigramScan(compact, bag);
      }
    }

    /* 6. 长句：贪心切分出可查词 */
    if (sentenceMode) {
      segment(q).forEach(function (seg) {
        D.index.head(seg.key).forEach(function (e) { bag.add(e, 'segment', SCORE.segment, seg.text); });
        D.index.kana(seg.key).forEach(function (e) { bag.add(e, 'segment', SCORE.segment - 0.02, seg.text); });
      });
      notes.push('已按长句切分召回，仅展示可查词条');
      degraded = true;
    }

    /* 7. 片段与释义：仅在完整输入未命中时补充，防止碎片挤占完整词条。
     * 这是「明日方舟只返回明日」类问题的核心修复：完整命中存在时，
     * 汉字拆字、子串与释义通道不再参与召回。 */
    /* 单字查询本身就是碎片级检索：精确命中一个字不应压制同类相关词条。 */
    var suppressFragments = strong && T.charLen(q) >= 2;
    D.index.collocation(compact).forEach(function (e) { bag.add(e, 'collocation', SCORE.collocation, e.headword); });
    if (!suppressFragments) {
      /* 子串扫描是唯一需要遍历词表的通道，只在完全没有结果时兜底，避免拖慢正常检索。 */
      if (bag.order.length === 0 && T.charLen(q) >= 2) {
        substringScan(key, compact, bag, detected);
      }
      if (detected.hasHan) {
        /* 多字查询至少覆盖 2 个输入汉字才算相关，避免单字碎片占满结果。 */
        var need = T.charLen(q) <= 2 ? 1 : 2;
        Array.from(q).forEach(function (ch) {
          if (!T.RE_HAN.test(ch)) return;
          D.index.kanji(ch).slice(0, D.config.kanjiCandidates).forEach(function (e) {
            if (queryCoverage(e, q) < need) return;
            bag.add(e, 'kanji', SCORE.kanji + 0.02 * chCount(e.headword, ch), ch);
          });
        });
      }
      D.index.rel(compact).forEach(function (e) { bag.add(e, 'rel', SCORE.rel, e.headword); });
      /* 释义召回补充：短查询（单字/单词）即使已有其他命中也要查释义，
       * 否则「吃」被少量含该字的日语表記占满后无法召回 食べる。 */
      if (bag.order.length < limit) {
        definitionLookup(q, bag);
      }
      /* 8. 纠错：没有完整命中时按首尾字分桶取候选，不影响已有精确结果。 */
      if (!sentenceMode && T.charLen(q) >= 3) {
        fuzzyScan(q, detected, bag);
      }
    }

    /* 中文反向找词：即使已有完整表記命中，也补充释义相关的外语词条。
     * 分数低于前缀/别名，保证完整输入仍然优先。 */
    if (detected.hasHan && T.charLen(q) >= 2 && T.charLen(q) <= 10) {
      reverseLookup(q, bag);
    }

    var strictLang = opts.langStrict === true || opts.strictLang === true;
    var list = bag.list().filter(function (h) {
      if (strictLang && opts.lang && h.entry.lang !== opts.lang) return false;
      if (opts.dictId && h.entry.dictIds.indexOf(opts.dictId) < 0) return false;
      if (opts.minScore && h.final < opts.minScore) return false;
      /* 纯数字只保留表記 / 别名 / 前缀等可解释的命中，关系扩展会带出无关词条。 */
      if (detected.isNumber && h.bestChannel === 'rel') return false;
      /* 低置信度的拆字/释义噪声不进入最终列表，避免干扰完整结果。 */
      if (tierOf(h.bestChannel) === 'related' && h.final < 0.34) return false;
      return true;
    });

    list.sort(function (a, b) { return compare(a, b, pref); });

    /* 纯数字查询先走常规召回（表記 / 别名 / 前缀等），只有确实没有命中时
     * 才按“不支持的数字查询”返回，避免 123456 这类数字扫出无关碎片。 */
    if (detected.isNumber && list.length === 0) {
      return emptyResult(detected, t0, 'UNSUPPORTED_NUMBER');
    }

    var fullHits = list.filter(function (h) { return tierOf(h.bestChannel) === 'full'; });
    var offset = Math.max(0, opts.offset || 0);
    var page = list.slice(offset, offset + limit).map(function (h) {
      return {
        entry: h.entry,
        score: Number(h.final.toFixed(4)),
        confidence: confidenceOf(h.final),
        matched: h.matched,
        tier: tierOf(h.bestChannel),
        reasons: h.reasons
      };
    });

    return {
      query: q,
      detected: detected,
      total: list.length,
      offset: offset,
      limit: limit,
      results: page,
      fullTotal: fullHits.length,
      hasFullMatch: fullHits.length > 0,
      bestTier: page.length ? page[0].tier : '',
      notes: notes,
      degraded: degraded,
      codes: page.length ? (fullHits.length ? [] : ['NO_FULL_MATCH']) : ['NO_RESULT'],
      took: D.util.now() - t0
    };
  }

  function emptyResult(detected, t0, code) {
    return {
      query: detected.query,
      detected: detected,
      total: 0,
      offset: 0,
      limit: 0,
      results: [],
      fullTotal: 0,
      hasFullMatch: false,
      bestTier: '',
      notes: [code],
      degraded: false,
      codes: [code],
      took: D.util.now() - t0
    };
  }

  function lengthBonus(q, key) {
    if (!q || !key) return 0;
    var extra = T.charLen(key) - T.charLen(q);
    return Math.min(0.04, Math.max(0, extra) * 0.01);
  }

  function chCount(text, ch) {
    var n = 0;
    Array.from(String(text || '')).forEach(function (c) { if (c === ch) n++; });
    return n;
  }

  /* 输入汉字在候选词条（含别名）中的覆盖数量，用于过滤单字碎片。 */
  function queryCoverage(entry, query) {
    var text = String(entry.headwordCompact || '');
    (entry.aliasKeys || []).forEach(function (a) { text += '|' + a.compact; });
    var hit = 0;
    Array.from(String(query || '')).forEach(function (ch) {
      if (T.RE_HAN.test(ch) && text.indexOf(ch) >= 0) hit++;
    });
    return hit;
  }

  /* CJK 二元组覆盖：支持中间片段、零散记忆与一字之差的召回，仅在完整输入未命中时使用。 */
  function cjkBigramScan(compact, bag) {
    var chars = Array.from(String(compact || ''));
    if (chars.length < 3) return;
    var total = 0;
    var map = Object.create(null);
    for (var i = 0; i < chars.length - 1; i++) {
      if (!T.RE_HAN.test(chars[i]) && !T.RE_HAN.test(chars[i + 1])) continue;
      var bg = chars[i] + chars[i + 1];
      total++;
      D.index.bigram(bg).forEach(function (e) {
        if (!map[e.entryId]) map[e.entryId] = { entry: e, n: 0 };
        map[e.entryId].n++;
      });
    }
    if (!total) return;
    Object.keys(map).forEach(function (id) {
      var item = map[id];
      var cov = item.n / total;
      if (cov < 0.5 || item.n < 2) return;
      bag.add(item.entry, 'bigramCov', SCORE.bigramCov + cov * 0.12, item.entry.headword);
    });
  }

  /* 补全建议与搜索不同：越短的补全越可能是用户想要的，额外长度降权。 */
  function completionBonus(q, key) {
    if (!q || !key) return 0;
    var extra = T.charLen(key) - T.charLen(q);
    return Math.max(0, 0.04 - Math.max(0, extra) * 0.01);
  }

  function morphLookup(query, detected, key) {
    var out = [];
    if (!D.morph) return out;
    var forms = [];
    if (detected.language !== 'en' && T.hasKana(query)) forms = D.morph.ja(query);
    else if (detected.language === 'en') forms = D.morph.en(query).map(function (f) { return { form: f.form, rule: f.rule, cost: f.cost }; });
    else forms = D.morph.ja(query);

    forms.slice(0, 6).forEach(function (f) {
      var fk = T.key(f.form);
      if (!fk || fk === key) return;
      D.index.head(fk).forEach(function (e) {
        out.push({ entry: e, form: f.form, penalty: f.cost > 0.2 ? 0.05 : 0 });
      });
      D.index.kana(fk).forEach(function (e) {
        out.push({ entry: e, form: f.form, penalty: f.cost > 0.2 ? 0.06 : 0.01 });
      });
    });
    return out;
  }

  /* 子串召回：无独立索引，按表記扫描；仅在结果很少时作为兜底。 */
  function substringScan(key, compact, bag, detected) {
    var all = D.index.entries();
    var found = 0;
    var max = D.config.substringCandidates;
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.headwordKey.indexOf(key) >= 0 || (compact && e.headwordCompact.indexOf(compact) >= 0)) {
        bag.add(e, 'substring', SCORE.substring - Math.min(0.06, (e.headwordKey.length - key.length) * 0.01), e.headword);
        found++;
        if (found >= max) break;
      }
    }
    return found;
  }

  /* 释义包含反查：中文多字查询 → 外语词条。用释义二元组召回并校验覆盖率，
   * 支持「学习」命中「学习，研究」这类释义，而不要求逐字完全相等。 */
  function reverseLookup(query, bag) {
    var chars = [];
    Array.from(String(query || '')).forEach(function (ch) {
      if (T.RE_HAN.test(ch)) chars.push(ch);
    });
    if (chars.length < 2) return;
    var grams = [];
    var seenGram = Object.create(null);
    for (var i = 0; i < chars.length - 1; i++) {
      var gram = chars[i] + chars[i + 1];
      if (!seenGram[gram]) { seenGram[gram] = 1; grams.push(gram); }
    }
    if (!grams.length) return;
    var hits = Object.create(null);
    grams.forEach(function (g) {
      D.index.defBigram(g).slice(0, 80).forEach(function (e) {
        if (!hits[e.entryId]) hits[e.entryId] = { entry: e, n: 0 };
        hits[e.entryId].n++;
      });
    });
    var ranked = Object.keys(hits).map(function (id) {
      var item = hits[id];
      item.cov = item.n / grams.length;
      return item;
    }).filter(function (item) {
      if (item.cov < 0.6) return false;
      var text = [item.entry.primaryZh, item.entry.shortDef].concat(item.entry.senses.map(function (s) {
        return s.defZh || '';
      })).join('｜');
      item.text = text;
      /* 覆盖率不足 100% 时要求首两个输入汉字连续出现，避免只靠碎片就召回。 */
      return item.cov >= 1 || text.indexOf(chars[0] + chars[1]) >= 0;
    }).sort(function (a, b) {
      return b.cov - a.cov || b.n - a.n;
    }).slice(0, 40);
    ranked.forEach(function (item) {
      bag.add(item.entry, 'reverse', SCORE.reverse + item.cov * 0.10, defSnippet(item.text, chars));
    });
  }

  function defSnippet(text, chars) {
    var s = String(text || '');
    var at = s.indexOf(chars[0] + chars[1]);
    if (at < 0) at = s.indexOf(chars[0]);
    if (at < 0) return s.slice(0, 12);
    var start = Math.max(0, at - 3);
    var end = Math.min(s.length, at + 10);
    return (start > 0 ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '');
  }

  function definitionLookup(query, bag) {
    var tokens = [];
    if (T.RE_HAN.test(query)) tokens = D.index.tokenizeZh(query);
    else tokens = D.index.tokenizeEn(query);
    if (!tokens.length && T.RE_HAN.test(query) && T.charLen(query) === 1) tokens = [query];
    tokens.slice(0, 3).forEach(function (tk, i) {
      D.index.def(tk).slice(0, D.config.definitionCandidates).forEach(function (e) {
        bag.add(e, 'def', SCORE.def - i * 0.02, tk);
      });
      D.index.sense(T.compact(tk)).slice(0, 20).forEach(function (e) {
        bag.add(e, 'sense', SCORE.sense - i * 0.02, tk);
      });
    });
  }

  /* 纠错得分：编辑距离之外，按共同前后缀加权，避免同分候选挤掉真正缺字的词。 */
  function fuzzyScore(e, key, base) {
    var h = e.headwordCompact || '';
    var p = 0;
    while (p < h.length && p < key.length && h.charAt(p) === key.charAt(p)) p++;
    var s = 0;
    while (s < h.length - p && s < key.length - p &&
      h.charAt(h.length - 1 - s) === key.charAt(key.length - 1 - s)) s++;
    /* 候选比查询长一个字且首尾一致，最符合「漏打一个字」的输入形态，给予小幅加权。 */
    var missing = (T.charLen(h) === T.charLen(key) + 1 && p >= 1 && s >= 1) ? 0.02 : 0;
    return base + Math.min(0.06, p * 0.02) + Math.min(0.02, s * 0.01) + missing;
  }

  /* 纠错：同语言内按「首字/末字 + 长度」分桶取候选，再算编辑距离。
   * 覆盖漏字、错字与假名写法差异，分数低于精确匹配。 */
  function fuzzyScan(query, detected, bag) {
    var key = T.compact(query);
    if (!key || !/[a-z\u3041-\u3096\u30a1-\u30fa\u3400-\u9fff]/i.test(key)) return;
    var cands = D.index.edgeCandidates(query);
    var max = D.config.fuzzyCandidates;
    var found = 0;
    for (var i = 0; i < cands.length && found < max; i++) {
      var e = cands[i];
      if (detected.language === 'en' && e.lang !== 'en') continue;
      if ((detected.language === 'ja' || detected.language === 'han') && e.lang !== 'ja') continue;
      var dist = D.editDistance(key, e.headwordCompact, D.config.fuzzyMaxDistance);
      if (dist < 1 || dist > D.config.fuzzyMaxDistance) continue;
      bag.add(e, dist === 1 ? 'fuzzy1' : 'fuzzy2',
        fuzzyScore(e, key, dist === 1 ? SCORE.fuzzy1 : SCORE.fuzzy2), e.headword);
      found++;
    }
  }

  /* 长句切分：从前往后贪心取最长可查片段（最多 6 个）。 */
  function segment(text) {
    var out = [];
    var chars = Array.from(String(text || ''));
    var i = 0;
    while (i < chars.length && out.length < 6) {
      var ch = chars[i];
      if (!T.RE_HAN.test(ch) && !T.RE_KANA.test(ch) && !/[A-Za-z]/.test(ch)) { i++; continue; }
      var matched = '';
      for (var len = Math.min(8, chars.length - i); len >= 2; len--) {
        var piece = chars.slice(i, i + len).join('');
        var k = T.key(piece);
        if (D.index.head(k).length || D.index.kana(k).length || D.index.fold(k).length) {
          matched = piece;
          break;
        }
      }
      if (matched) {
        out.push({ text: matched, key: T.key(matched) });
        i += Array.from(matched).length;
      } else {
        i++;
      }
    }
    return out;
  }

  function compare(a, b, pref) {
    if (b.final !== a.final) return b.final - a.final;
    var ta = TIER_RANK[tierOf(a.bestChannel)] || 0;
    var tb = TIER_RANK[tierOf(b.bestChannel)] || 0;
    if (ta !== tb) return tb - ta;
    var la = langRank(a.entry, pref), lb = langRank(b.entry, pref);
    if (la !== lb) return la - lb;
    if (b.entry.qualityScore !== a.entry.qualityScore) return b.entry.qualityScore - a.entry.qualityScore;
    var va = levelRank(a.entry), vb = levelRank(b.entry);
    if (va !== vb) return va - vb;
    if (a.entry.headword.length !== b.entry.headword.length) return a.entry.headword.length - b.entry.headword.length;
    return (b.entry.freq || 0) - (a.entry.freq || 0);
  }

  /* ------------------------------ 建议 ------------------------------ */
  function suggest(query, options) {
    var opts = options || {};
    var limit = D.util.clamp(opts.limit || 8, 1, 20);
    var detected = D.detect(query, opts.langHint);
    var q = detected.query;
    if (!q || T.charLen(q) > 40) return [];
    var key = T.key(q);
    var compact = T.compact(q);
    var bag = new HitBag();

    D.index.prefix('head', key, 200).forEach(function (x) {
      bag.add(x.entry, 'prefixHead', SCORE.prefixHead + completionBonus(key, x.key), x.key);
    });
    /* 别名与拼音补全：专有名词、官方简称、中文音译的主要入口。 */
    D.index.prefix('alias', key, 80).forEach(function (x) {
      bag.add(x.entry, 'prefixAlias', SCORE.prefixAlias + completionBonus(key, x.key), x.key);
    });
    D.index.prefix('aliasCompact', compact, 80).forEach(function (x) {
      bag.add(x.entry, 'prefixAlias', SCORE.prefixAlias - 0.01 + completionBonus(compact, x.key), x.key);
    });
    D.index.prefix('pinyin', compact, 60).forEach(function (x) {
      bag.add(x.entry, 'prefixPinyin', SCORE.prefixPinyin + completionBonus(compact, x.key), x.key);
    });
    /* 拼音首字母补全：nh → 你好；仅接受 2-8 位拉丁串。 */
    if (D.cjk && /^[a-z]+$/.test(compact) && compact.length >= 2 && compact.length <= 8) {
      D.index.prefix('pinyinInitial', compact, 60).forEach(function (x) {
        bag.add(x.entry, 'prefixPinyin', SCORE.prefixPinyin + completionBonus(compact, x.key), x.key);
      });
    }
    if (detected.hasKana) {
      D.index.prefix('kana', key, 60).forEach(function (x) {
        bag.add(x.entry, 'prefixKana', SCORE.prefixKana + completionBonus(key, x.key), x.key);
      });
    }
    if (detected.isRomajiCandidate) {
      D.index.prefix('romaji', compact, 80).forEach(function (x) {
        bag.add(x.entry, 'prefixRomaji', SCORE.prefixRomaji + completionBonus(compact, x.key), x.key);
      });
      var kana = D.cjk.romajiToKana(q);
      if (kana) {
        D.index.prefix('kana', T.key(kana), 20).forEach(function (x) {
          bag.add(x.entry, 'prefixKana', SCORE.prefixKana - 0.02, x.key);
        });
      }
    }
    D.index.prefix('form', key, 20).forEach(function (x) {
      bag.add(x.entry, 'form', SCORE.form - 0.04, x.key);
    });
    D.index.head(key).forEach(function (e) { bag.add(e, 'exact', SCORE.exact, e.headword); });
    D.util.uniq([key, compact]).forEach(function (k) {
      D.index.alias(k).forEach(function (e) { bag.add(e, 'alias', SCORE.alias, e.headword); });
      D.index.aliasCompact(k).forEach(function (e) { bag.add(e, 'aliasCompact', SCORE.aliasCompact, e.headword); });
      D.index.pinyin(k).forEach(function (e) { bag.add(e, 'pinyin', SCORE.pinyin, e.headword); });
    });
    if (D.cjk && /^[a-z]+$/.test(compact) && compact.length >= 2 && compact.length <= 8) {
      D.index.pinyinInitial(compact).forEach(function (e) {
        bag.add(e, 'pinyinInitial', SCORE.pinyinInitial, compact.toUpperCase());
      });
      var sound = D.cjk.pinyinSound(compact);
      if (sound && sound.length >= 2 && sound !== compact) {
        D.index.pinyinSound(sound).forEach(function (e) {
          bag.add(e, 'pinyinSound', SCORE.pinyinSound, sound);
        });
      }
    }

    var pref = detected.language;
    /* 语言仅作排序偏好；只有显式 langStrict 才做硬过滤，避免中文专名被日语搜索过滤掉。 */
    var strictLang = opts.langStrict === true;
    var list = bag.list().filter(function (h) {
      return !(strictLang && opts.lang) || h.entry.lang === opts.lang;
    });
    list.sort(function (a, b) { return compare(a, b, pref); });
    return list.slice(0, limit).map(function (h) {
      return {
        entry: h.entry,
        score: Number(h.final.toFixed(4)),
        matched: h.matched,
        tier: tierOf(h.bestChannel),
        channel: h.reasons[0] ? h.reasons[0].channel : '',
        reasons: h.reasons.map(function (r) {
          return { channel: r.channel, score: Number(r.score.toFixed(4)), detail: r.detail };
        })
      };
    });
  }

  D.match = {
    VERSION: D.VERSION.rank,
    SCORE: SCORE,
    search: search,
    suggest: suggest,
    segment: segment,
    confidenceOf: confidenceOf,
    compare: compare
  };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
