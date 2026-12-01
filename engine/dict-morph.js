/* TAPIN 辞书引擎｜词形层
 * 日语：语尾还原（礼貌体 / て形 / た形 / ない形 / 可能 / 受身 / 使役 / 愿望 / 条件 / 补助动词）。
 * 英语：不规则表 + 复数 / 三单 / 过去 / 进行 / 比较级 / 副词 / 英美拼写。
 * 只产生“可能的原形”候选，是否真实存在交由词条索引判断，不做无依据纠错。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  var T = D.text;
  var C = D.cjk;

  /* ============================== 日语 ============================== */
  /* 段位映射：词干末假名变形，避免“書き + る”这类错误拼接。 */
  var I2U = { 'い': 'う', 'き': 'く', 'ぎ': 'ぐ', 'し': 'す', 'ち': 'つ', 'に': 'ぬ', 'び': 'ぶ', 'み': 'む', 'り': 'る' };
  var A2U = { 'わ': 'う', 'か': 'く', 'が': 'ぐ', 'さ': 'す', 'た': 'つ', 'な': 'ぬ', 'ば': 'ぶ', 'ま': 'む', 'ら': 'る' };
  var E2U = { 'え': 'う', 'け': 'く', 'げ': 'ぐ', 'せ': 'す', 'て': 'つ', 'ね': 'ぬ', 'べ': 'ぶ', 'め': 'む', 'れ': 'る' };
  var O2U = { 'お': 'う', 'こ': 'く', 'ご': 'ぐ', 'そ': 'す', 'と': 'つ', 'の': 'ぬ', 'ぼ': 'ぶ', 'も': 'む', 'ろ': 'る' };

  /* 五段音便：て形 / た形结尾直接对应词尾。 */
  var TE_TA = [
    { s: 'って', r: ['う', 'つ', 'る'], rule: 'te' },
    { s: 'った', r: ['う', 'つ', 'る'], rule: 'ta' },
    { s: 'んで', r: ['ぬ', 'ぶ', 'む'], rule: 'te' },
    { s: 'んだ', r: ['ぬ', 'ぶ', 'む'], rule: 'ta' },
    { s: 'いて', r: ['く'], rule: 'te' },
    { s: 'いた', r: ['く'], rule: 'ta' },
    { s: 'いで', r: ['ぐ'], rule: 'te' },
    { s: 'いだ', r: ['ぐ'], rule: 'ta' },
    { s: 'して', r: ['す'], rule: 'te' },
    { s: 'した', r: ['す'], rule: 'ta' },
    { s: 'て', r: ['る'], rule: 'te' },
    { s: 'た', r: ['る'], rule: 'ta' }
  ];

  /* 形容词：い形容词活用 → 词干 + い。 */
  var ADJ = [
    ['くなかった', 'adj-past-neg', 0.04], ['かったです', 'adj-past-polite', 0.05],
    ['くありません', 'adj-neg-polite', 0.05], ['かったら', 'adj-conditional', 0.06],
    ['かったり', 'adj-alternative', 0.06], ['かった', 'adj-past', 0.05],
    /* 形容词否定与动词一段否定同形（高くない / 食べない），形容词规则优先级略高。 */
    ['くない', 'adj-neg', 0.04], ['くて', 'adj-te', 0.05],
    ['ければ', 'adj-conditional', 0.05], ['く', 'adj-adverbial', 0.10],
    ['さ', 'adj-noun', 0.11], ['そう', 'adj-sou', 0.09], ['すぎる', 'adj-sugiru', 0.08]
  ];

  /* な形容词 / 名词谓语句：只还原词干。 */
  var NA = [
    ['じゃありません', 'na-neg-polite', 0.05], ['ではありません', 'na-neg-polite', 0.05],
    ['じゃなかった', 'na-past-neg', 0.05], ['ではなかった', 'na-past-neg', 0.05],
    ['じゃない', 'na-neg', 0.06], ['ではない', 'na-neg', 0.06],
    ['だった', 'na-past', 0.05], ['でした', 'na-past-polite', 0.05],
    ['なら', 'na-conditional', 0.10], ['な', 'na-attributive', 0.11],
    ['に', 'na-adverbial', 0.12], ['で', 'na-te', 0.12]
  ];

  /* 补助动词：先剥到て形 / で形，再由 BFS 继续还原。 */
  var AUX = [
    ['ていませんでした', 'て'], ['ていました', 'て'], ['ていません', 'て'],
    ['ています', 'て'], ['ていない', 'て'], ['ていた', 'て'], ['ている', 'て'],
    ['ておきます', 'て'], ['ておく', 'て'], ['てしまう', 'て'], ['ちゃう', 'て'],
    ['じゃう', 'で'], ['てみる', 'て'], ['てある', 'て'], ['てくる', 'て'],
    ['ていく', 'て'], ['てください', 'て'], ['てもらう', 'て'],
    ['てくれる', 'て'], ['てあげる', 'て'], ['てる', 'て']
  ].sort(function (a, b) { return b[0].length - a[0].length; });

  var JA_SPECIAL = {
    'します': 'する', 'して': 'する', 'した': 'する', 'しない': 'する',
    'しなかった': 'する', 'すれば': 'する', 'しよう': 'する', 'しろ': 'する',
    'せよ': 'する', 'しなさい': 'する', 'される': 'する', 'させる': 'する',
    'できる': 'する',
    '来ます': '来る', 'きます': '来る', '来て': '来る', '来た': '来る',
    '来ない': '来る', '来なかった': '来る', '来れば': '来る', '来よう': '来る',
    '来い': '来る', '来られる': '来る', '来させる': '来る', '来なさい': '来る',
    '行って': '行く', '行った': '行く', '行かない': '行く', '行かなかった': '行く',
    '行きます': '行く', '行きました': '行く', '行けば': '行く', '行こう': '行く',
    '行ける': '行く', '行かれる': '行く', '行かせる': '行く',
    'あった': 'ある', 'なかった': 'ある',
    'です': 'だ', 'ではありません': 'だ', 'じゃない': 'だ'
  };

  function shift(w, suffix, map) {
    if (w.length <= suffix.length) return '';
    if (w.slice(-suffix.length) !== suffix) return '';
    var stem = w.slice(0, w.length - suffix.length);
    var last = stem.charAt(stem.length - 1);
    if (!map[last]) return '';
    return stem.slice(0, -1) + map[last];
  }

  function ichidan(w, suffix) {
    if (w.length <= suffix.length) return '';
    if (w.slice(-suffix.length) !== suffix) return '';
    return w.slice(0, w.length - suffix.length) + 'る';
  }

  function jaDeinflect(term) {
    var raw = T.nfc(String(term == null ? '' : term)).trim();
    var out = [];
    var seen = Object.create(null);

    function add(form, rule, cost, depth) {
      var f = String(form || '').trim();
      if (!f || f === raw) return;
      if (seen[f]) {
        if (seen[f].cost > cost) { seen[f].cost = cost; seen[f].rule = rule; }
        return;
      }
      var item = { form: f, rule: rule, cost: cost, depth: depth || 1 };
      seen[f] = item;
      out.push(item);
    }

    if (JA_SPECIAL[raw]) add(JA_SPECIAL[raw], 'irregular', 0.02, 1);

    var bases = [raw];
    if (T.RE_KATA.test(raw)) bases.push(C.kataToHira(raw));

    var expandMark = Object.create(null);
    /* 还能继续被动词规则还原的形态是“中间态”（如 書いて → 書く），
     * 排序时降权，避免中间态压过真正的辞书形。形容词/名词规则不计入，
     * 否则 書く 会被 く→い 误判为中间态。 */
    function markExpand(w) { expandMark[w] = 1; }

    bases.forEach(function (base) {
      var queue = [{ w: base, cost: 0, depth: 0 }];
      var visited = Object.create(null);
      visited[base] = 1;

      function push(form, rule, cost, depth) {
        if (!form || form === base) return;
        add(form, rule, cost, depth);
        if (!visited[form] && depth < 4) {
          visited[form] = 1;
          queue.push({ w: form, cost: cost, depth: depth });
        }
      }

      while (queue.length) {
        var node = queue.shift();
        if (node.depth >= 4) continue;
        var w = node.w;
        var nextCost;
        var cand;

        /* 节点级不规则还原：して→する、来て→来る 等 */
        if (JA_SPECIAL[w]) {
          markExpand(w);
          push(JA_SPECIAL[w], 'irregular', Math.min(0.30, node.cost + 0.02), node.depth + 1);
        }

        /* 补助动词 */
        for (var a = 0; a < AUX.length; a++) {
          if (w.length > AUX[a][0].length && w.slice(-AUX[a][0].length) === AUX[a][0]) {
            markExpand(w);
            cand = w.slice(0, w.length - AUX[a][0].length) + AUX[a][1];
            push(cand, 'aux', Math.min(0.30, node.cost + 0.03), node.depth + 1);
          }
        }

        /* て形 / た形 */
        for (var t = 0; t < TE_TA.length; t++) {
          var rule = TE_TA[t];
          if (w.length <= rule.s.length || w.slice(-rule.s.length) !== rule.s) continue;
          var stem = w.slice(0, w.length - rule.s.length);
          if (/[っだ]$/.test(stem)) continue;
          /* 「ました / でした」的「た」是礼貌体过去式，不是动词て形过去式。 */
          if (/(まし|でし)$/.test(stem)) continue;
          markExpand(w);
          var generic = rule.s.length === 1 ? 0.02 : 0;
          for (var k = 0; k < rule.r.length; k++) {
            push(stem + rule.r[k], rule.rule, Math.min(0.30, node.cost + 0.06 + generic), node.depth + 1);
          }
        }

        /* 辞书形 / 否定 / 愿望 / 同时（五段转 u 段，一段去语尾加る） */
        var SHIFT = [
          ['ませんでした', I2U, true, 'polite-past-neg', 0.04],
          ['ません', I2U, true, 'polite-neg', 0.04],
          ['ました', I2U, true, 'polite-past', 0.04],
          ['ましょう', I2U, true, 'polite-volitional', 0.04],
          ['ます', I2U, true, 'polite', 0.04],
          ['なかった', A2U, true, 'neg-past', 0.04],
          ['なくて', A2U, true, 'neg-te', 0.05],
          ['ない', A2U, true, 'neg', 0.04],
          ['たかった', I2U, true, 'tai-past', 0.05],
          ['たくない', I2U, true, 'tai-neg', 0.05],
          ['たい', I2U, true, 'tai', 0.04],
          ['ながら', I2U, true, 'nagara', 0.05]
        ];
        /* ています / でいます 的「ます」属于补助动词「いる」：剥离后词干仍以 てい/でい
         * 结尾时不能走礼貌体规则，否则 食べています → 食べてう。 */
        for (var s = 0; s < SHIFT.length; s++) {
          var sr = SHIFT[s];
          var stemRaw = w.slice(0, w.length - sr[0].length);
          if (sr[3].indexOf('polite') === 0 && /(てい|でい)$/.test(stemRaw)) continue;
          cand = shift(w, sr[0], sr[1]);
          if (cand) { markExpand(w); push(cand, sr[3], Math.min(0.30, node.cost + sr[4]), node.depth + 1); }
          if (sr[2]) {
            cand = ichidan(w, sr[0]);
            if (cand) { markExpand(w); push(cand, sr[3] + '-ichidan', Math.min(0.30, node.cost + sr[4] + 0.01), node.depth + 1); }
          }
        }

        /* 可能 / 受身 / 使役 */
        cand = ichidan(w, 'られる');
        if (cand) { markExpand(w); push(cand, 'passive-potential', Math.min(0.30, node.cost + 0.08), node.depth + 1); }
        cand = shift(w, 'れる', A2U);
        if (cand) { markExpand(w); push(cand, 'passive', Math.min(0.30, node.cost + 0.10), node.depth + 1); }
        cand = ichidan(w, 'させる');
        if (cand) { markExpand(w); push(cand, 'causative', Math.min(0.30, node.cost + 0.08), node.depth + 1); }
        cand = shift(w, 'せる', A2U);
        if (cand) { markExpand(w); push(cand, 'causative', Math.min(0.30, node.cost + 0.12), node.depth + 1); }
        cand = shift(w, 'される', A2U);
        if (cand) { markExpand(w); push(cand, 'causative-passive', Math.min(0.30, node.cost + 0.12), node.depth + 1); }
        /* る→え段（可能）与一段动词辞书形同形（食べる→食べぶ），不据此标记中间态。 */
        cand = shift(w, 'る', E2U);
        if (cand) push(cand, 'potential', Math.min(0.30, node.cost + 0.09), node.depth + 1);

        /* 条件 / 意志 / 命令 */
        cand = shift(w, 'ば', E2U);
        if (cand) { markExpand(w); push(cand, 'conditional', Math.min(0.30, node.cost + 0.07), node.depth + 1); }
        cand = ichidan(w, 'よう');
        if (cand) { markExpand(w); push(cand, 'volitional', Math.min(0.30, node.cost + 0.07), node.depth + 1); }
        cand = shift(w, 'う', O2U);
        if (cand) { markExpand(w); push(cand, 'volitional', Math.min(0.30, node.cost + 0.10), node.depth + 1); }
        cand = ichidan(w, 'ろ');
        if (cand) { markExpand(w); push(cand, 'imperative', Math.min(0.30, node.cost + 0.10), node.depth + 1); }

        /* 形容词：词干 + い */
        for (var j = 0; j < ADJ.length; j++) {
          if (w.length > ADJ[j][0].length && w.slice(-ADJ[j][0].length) === ADJ[j][0]) {
            cand = w.slice(0, w.length - ADJ[j][0].length) + 'い';
            push(cand, ADJ[j][1], Math.min(0.30, node.cost + ADJ[j][2]), node.depth + 1);
          }
        }

        /* な形容词 / 名词谓语句 */
        for (var n = 0; n < NA.length; n++) {
          if (w.length > NA[n][0].length && w.slice(-NA[n][0].length) === NA[n][0]) {
            cand = w.slice(0, w.length - NA[n][0].length);
            push(cand, NA[n][1], Math.min(0.30, node.cost + NA[n][2]), node.depth + 1);
          }
        }
      }
    });

    /* 中间态降权：中间态比完整还原结果低 0.15，避免“書いて”压过“書く”。 */
    out.sort(function (a, b) {
      var ca = a.cost + (expandMark[a.form] ? 0.15 : 0);
      var cb = b.cost + (expandMark[b.form] ? 0.15 : 0);
      return ca - cb || b.form.length - a.form.length;
    });
    return out;
  }

  /* ============================== 英语 ============================== */
  /* 不规则动词：每行 原形: 变形列表，运行时展开为 word -> lemma。 */
  var EN_VERB_ROWS = {
    be: 'am is are was were been being',
    have: 'has had having', do: 'does did done doing',
    go: 'goes went gone going', say: 'says said saying',
    make: 'made making', take: 'took taken taking', come: 'came coming',
    see: 'saw seen seeing', know: 'knew known knowing', get: 'got gotten getting',
    give: 'gave given giving', find: 'found finding', think: 'thought thinking',
    tell: 'told telling', become: 'became becoming', show: 'showed shown showing',
    leave: 'left leaving', feel: 'felt feeling', put: 'putting',
    bring: 'brought bringing', begin: 'began begun beginning', keep: 'kept keeping',
    hold: 'held holding', write: 'wrote written writing', stand: 'stood standing',
    hear: 'heard hearing', let: 'letting', mean: 'meant meaning',
    set: 'setting', meet: 'met meeting', run: 'ran running',
    pay: 'paid paying', sit: 'sat sitting', speak: 'spoke spoken speaking',
    lie: 'lay lain lying', lead: 'led leading', grow: 'grew grown growing',
    lose: 'lost losing', fall: 'fell fallen falling', send: 'sent sending',
    build: 'built building', understand: 'understood understanding',
    draw: 'drew drawn drawing', break: 'broke broken breaking',
    spend: 'spent spending', cut: 'cutting', rise: 'rose risen rising',
    drive: 'drove driven driving', buy: 'bought buying', wear: 'wore worn wearing',
    choose: 'chose chosen choosing', eat: 'ate eaten eating', drink: 'drank drunk drinking',
    sing: 'sang sung singing', swim: 'swam swum swimming', throw: 'threw thrown throwing',
    catch: 'caught catching', teach: 'taught teaching', fight: 'fought fighting',
    forget: 'forgot forgotten forgetting', sleep: 'slept sleeping', win: 'won winning',
    sell: 'sold selling', cost: 'costing', hit: 'hitting', hurt: 'hurting',
    shut: 'shutting', spread: 'spreading'
  };
  var EN_IRREGULAR = Object.create(null);
  Object.keys(EN_VERB_ROWS).forEach(function (base) {
    EN_VERB_ROWS[base].split(' ').forEach(function (w) { EN_IRREGULAR[w] = base; });
  });

  var EN_PLURAL_ROWS = {
    child: 'children', man: 'men', woman: 'women', person: 'people',
    foot: 'feet', tooth: 'teeth', mouse: 'mice', goose: 'geese', ox: 'oxen',
    criterion: 'criteria', phenomenon: 'phenomena', analysis: 'analyses',
    crisis: 'crises', thesis: 'theses', life: 'lives', wife: 'wives',
    knife: 'knives', leaf: 'leaves', half: 'halves', shelf: 'shelves',
    wolf: 'wolves', thief: 'thieves'
  };
  var EN_IRREGULAR_PLURAL = Object.create(null);
  Object.keys(EN_PLURAL_ROWS).forEach(function (one) { EN_IRREGULAR_PLURAL[EN_PLURAL_ROWS[one]] = one; });

  var EN_IRREGULAR_ADJ = {
    better: 'good', best: 'good', worse: 'bad', worst: 'bad',
    further: 'far', furthest: 'far', farther: 'far', farthest: 'far',
    more: 'much', most: 'much', less: 'little', least: 'little'
  };

  /* 英美拼写：双向映射。 */
  var EN_SPELLING_PAIRS = [
    ['color', 'colour'], ['center', 'centre'], ['theater', 'theatre'],
    ['meter', 'metre'], ['liter', 'litre'], ['fiber', 'fibre'],
    ['gray', 'grey'], ['favorite', 'favourite'], ['honor', 'honour'],
    ['labor', 'labour'], ['neighbor', 'neighbour'], ['rumor', 'rumour'],
    ['humor', 'humour'], ['behavior', 'behaviour'], ['flavor', 'flavour'],
    ['defense', 'defence'], ['offense', 'offence'], ['license', 'licence'],
    ['practice', 'practise'], ['advise', 'advice'], ['program', 'programme'],
    ['catalog', 'catalogue'], ['dialog', 'dialogue'], ['analog', 'analogue'],
    ['analyze', 'analyse'], ['organize', 'organise'], ['realize', 'realise'],
    ['recognize', 'recognise'], ['traveling', 'travelling'], ['canceled', 'cancelled'],
    ['modeling', 'modelling'], ['jewelry', 'jewellery'], ['airplane', 'aeroplane'],
    ['tire', 'tyre'], ['curb', 'kerb'], ['check', 'cheque'], ['story', 'storey']
  ];
  var EN_SPELLING = Object.create(null);
  EN_SPELLING_PAIRS.forEach(function (p) {
    EN_SPELLING[p[0]] = p[1];
    EN_SPELLING[p[1]] = p[0];
  });

  var EN_CONTRACTION = {
    "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
    "can't": 'cannot', "won't": 'will not', "isn't": 'is not',
    "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
    "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
    "i'm": 'i am', "it's": 'it is', "that's": 'that is',
    "let's": 'let us', "you're": 'you are', "we're": 'we are',
    "they're": 'they are', "i've": 'i have', "we've": 'we have',
    "i'll": 'i will', "you'll": 'you will', "he'll": 'he will',
    "she'll": 'she will', "it'll": 'it will', "we'll": 'we will',
    "they'll": 'they will'
  };

  function enLemmatize(term) {
    var raw = T.key(String(term == null ? '' : term));
    var out = [];
    var seen = Object.create(null);

    function add(form, rule, cost) {
      var f = String(form || '').trim();
      if (!f || f === raw) return;
      if (seen[f]) {
        if (seen[f].cost > cost) { seen[f].cost = cost; seen[f].rule = rule; }
        return;
      }
      seen[f] = { form: f, rule: rule, cost: cost, depth: 1 };
      out.push(seen[f]);
    }

    var word = raw.replace(/[’']/g, "'");
    if (EN_IRREGULAR[word]) add(EN_IRREGULAR[word], 'irregular-verb', 0.02);
    if (EN_IRREGULAR_PLURAL[word]) add(EN_IRREGULAR_PLURAL[word], 'irregular-plural', 0.03);
    if (EN_IRREGULAR_ADJ[word]) add(EN_IRREGULAR_ADJ[word], 'irregular-adj', 0.03);
    if (EN_SPELLING[word]) add(EN_SPELLING[word], 'spelling-variant', 0.03);
    if (EN_CONTRACTION[word]) {
      var expanded = EN_CONTRACTION[word];
      add(expanded, 'contraction', 0.05);
      /* doesn't → does not：同时给出否定词干，保证词典里能命中 do。 */
      var base = expanded.split(' not')[0];
      if (base !== expanded) add(base, 'contraction-base', 0.08);
    }

    function suffix(suf, repls, rule, cost) {
      if (word.length < suf.length + 3 || word.slice(-suf.length) !== suf) return;
      var stem = word.slice(0, -suf.length);
      repls.forEach(function (r) { add(stem + r, rule, cost); });
      /* 双写辅音：running → runn → run */
      if (/([bcdfgklmnprstvz])\1$/.test(stem) && !/(ll|ss|ee|oo)$/.test(stem)) {
        repls.forEach(function (r) { add(stem.slice(0, -1) + r, rule, cost + 0.02); });
      }
      /* 去 e 再加后缀：nicer → nice */
      if (rule === 'comparative' || rule === 'superlative' || rule === 'adverb') {
        repls.forEach(function (r) { add(stem + r + 'e', rule + '-e', cost + 0.03); });
      }
    }

    suffix('ies', ['y'], 'plural-y', 0.06);
    suffix('ves', ['f', 'fe'], 'plural-ves', 0.06);
    suffix('es', [''], 'plural-es', 0.07);
    suffix('s', [''], 'plural', 0.08);

    suffix('ied', ['y'], 'past-y', 0.06);
    suffix('ed', [''], 'past', 0.07);
    suffix('ing', [''], 'progressive', 0.07);

    suffix('ier', ['y'], 'comparative-y', 0.06);
    suffix('iest', ['y'], 'superlative-y', 0.06);
    suffix('er', [''], 'comparative', 0.08);
    suffix('est', [''], 'superlative', 0.08);

    suffix('ily', ['y'], 'adverb-y', 0.06);
    suffix('ly', [''], 'adverb', 0.08);

    out.sort(function (a, b) { return a.cost - b.cost || b.form.length - a.form.length; });
    return out;
  }

  D.morph = {
    ja: jaDeinflect,
    en: enLemmatize,
    any: function (term, lang) {
      if (lang === 'ja') return jaDeinflect(term);
      if (lang === 'en') return enLemmatize(term);
      return D.detect(term).hasKana ? jaDeinflect(term) : enLemmatize(term);
    },
    tables: function () {
      return {
        jaShift: 12,
        jaAux: AUX.length,
        enIrregular: Object.keys(EN_IRREGULAR).length,
        enSpelling: EN_SPELLING_PAIRS.length
      };
    }
  };
})(typeof window !== 'undefined' ? window : global);
