/* TAPIN 语法识别
 * 基于分词结果的词元边界做结构匹配，不对原句做裸子串检索。
 * 语法条目数据优先复用 data/grammar-ja.js 的 bank，补充规则只声明结构。
 */
(function (W) {
  'use strict';

  var BANK = (W.GrammarJa && W.GrammarJa.byId) || {};
  var MAX_CARDS = 10;
  var MAX_BASICS = 6;

  var TE = ['て', 'で', 'って', 'んで', 'いて', 'いで', 'して'];
  var MASU = ['ます', 'ました', 'ません', 'ませんでした', 'ましょう', 'ましょうか', 'ませんか', 'まして'];
  var NARU = ['なる', 'なります', 'なった', 'なりました', 'なって', 'なれば', 'ならない', 'なりません', 'なり', 'なっ', 'なれ', 'な'];
  var SURU = ['する', 'します', 'した', 'しています', 'して', 'しない', 'しなさい', 'しよう', 'し', 'さ', 'せ', 'す'];
  var ARU = ['ある', 'あります', 'あった', 'ありました', 'あって'];
  var IRU = ['いる', 'います', 'いた', 'いました', 'いない', 'いません', 'いなかった', 'いて', 'いれば', 'いよう'];
  var KURE = ['くれる', 'くれます', 'くれた', 'くれました', 'くれて'];
  var MORAU = ['もらう', 'もらいます', 'もらった', 'もらいました', 'もらって'];
  var AGERU = ['あげる', 'あげます', 'あげた', 'あげました', 'あげて'];
  var NEG = ['ない', 'ません', 'なかった', 'ありません', 'なかったです'];

  function rule(id, seqs, o) {
    var b = BANK[id] || {};
    o = o || {};
    return {
      id: id,
      name: o.name || b.name || id,
      seqs: seqs,
      category: o.category || b.category || '独立句型',
      level: o.level || b.level || b.jlpt_level || '',
      meaning: o.meaning || b.meaning || '',
      formation: o.formation || b.formation || '',
      explanation: o.explanation || b.explanation || '',
      usage: o.usage || b.usage || b.context_usage || '',
      example: o.example || b.example || '',
      exampleTranslation: o.example_translation || b.example_translation || '',
      similar: o.similar || b.similar || [],
      confusables: o.confusables || b.confusables || [],
      mistakes: o.mistakes || b.common_errors || [],
      priority: o.priority || b.priority || 50,
      basic: !!o.basic,
      prev: o.prev || '',
      next: o.next || '',
      scan: o.scan || null,
      roleTpl: o.role || ''
    };
  }

  /* ------------------------------ 语法规则 ------------------------------ */
  var RULES = [
    /* 高阶句型 */
    rule('nakereba', [
      [['なければ', 'なくては', 'なくちゃ', 'なきゃ'], ['ならない', 'なりません', 'いけない', 'いけません', 'だめだ', 'だめです']],
      [['なければ', 'なくては'], ['いけ', 'なら'], ['ない', 'ません']]
    ], { prev: 'verb', priority: 120 }),
    rule('koto-ga-aru', [
      [['こと', '事'], ['が'], ['ある', 'あります', 'あった', 'ありました']]
    ], { prev: 'pred', priority: 110 }),
    rule('you-ni-naru', [
      [['よう'], ['に'], NARU]
    ], { prev: 'pred', priority: 110 }),
    rule('you-hikyo', [], { scan: function (flat, i) {
      /* 「〜よう」比況/推测：必须接在普通形之后；意志形（食べよう）的词干
       * 带 stemType，不能当作比況，否则会出现学术错误。 */
      var c = flat[i];
      if (!c || c.t !== 'よう') return 0;
      if (c.kind !== 'aux' && c.kind !== 'cop') return 0;
      var p = flat[i - 1];
      if (!p) return 0;
      if (p.kind === 'word') {
        /* 意志形（食べよう）的词干带 stemType，不能当作比況。 */
        if (p.stemType) return 0;
        if (!(p.type === 'verb' || p.type === 'adj' || p.type === 'nadj')) return 0;
      } else if (!(p.kind === 'aux' || p.kind === 'auxv' || p.kind === 'cop')) {
        /* 「〜たようだ」「〜ですよう」等，助动词后也可接「よう」。 */
        return 0;
      }
      var n = flat[i + 1];
      /* 「ように」「ようだ／ようです」整体作为一个语法单位；
       * 「ようになる／ようにする」有更长的专属规则，会优先命中。 */
      if (n && (n.t === 'に' || n.t === 'だ' || n.t === 'です' || n.t === 'で')) return 2;
      return 1;
    }, priority: 70, name: '～よう（比況・推测）', category: '助动词',
      meaning: '像……一样；似乎……', formation: '动词・形容词普通形 + よう（だ／に）',
      explanation: '接普通形表示比喻或推测；接意志形时表示意志，与比況不同。',
      usage: '描述比喻、样态或委婉推测。',
      example: '雪のように白い。', example_translation: '像雪一样白。',
      confusables: ['意志形「〜よう」（如 食べよう）表示打算、劝诱'] }),
    rule('te-kudasai', [
      [TE, ['ください', '下さい']]
    ], { prev: 'verb', priority: 100 }),
    rule('te-shimau', [
      [TE, ['しまう', 'しまった', 'しまいます', 'しまって', 'しまおう', 'しまい']],
      [['ちゃう', 'ちゃった', 'ちゃって', 'じゃう', 'じゃった']]
    ], { priority: 100 }),
    rule('te-iru', [
      [TE, IRU],
      [['ています', 'ていました', 'ていません', 'ていて', 'ている', 'ていた', 'てる', 'てた', 'てます', 'てました']],
      [['でいます', 'でいました', 'でいる', 'でいた', 'でいて']],
      [['しています', 'していました', 'していません', 'していない', 'している', 'していた', 'していて']]
    ], { priority: 95 }),
    rule('te-kuru', [
      [TE, ['くる', 'きます', 'きた', 'きました', 'きて', 'こない', 'こなかった']],
      [TE, ['き'], ['た', 'ます', 'ました', 'て']]
    ], { prev: 'verb', priority: 86, name: '～てくる（趋向・变化）', category: '补助动词',
      meaning: '……过来；渐渐……起来', formation: '动词て形 + くる',
      explanation: '表示动作向说话人方向移动，或状态从过去持续变化到现在。',
      usage: '描述方向性动作、变化的发展过程。',
      example: '雨が降ってきました。', example_translation: '下起雨来了。',
      confusables: ['～ていく（方向相反或持续到未来）'] }),
    rule('te-iku', [
      [TE, ['いく', 'いきます', 'いった', 'いきました', 'いって', 'いこう']],
      [TE, ['いっ'], ['た', 'て']],
      [TE, ['いき'], ['ます', 'ました']]
    ], { prev: 'verb', priority: 86, name: '～ていく（趋向・持续）', category: '补助动词',
      meaning: '……下去；渐渐……', formation: '动词て形 + いく',
      explanation: '表示动作远离说话人，或状态持续向未来变化。',
      usage: '描述方向性动作、未来的变化趋势。',
      example: 'これからも勉強していきます。', example_translation: '今后也会继续学习下去。',
      confusables: ['～てくる（方向相反或变化持续到现在）'] }),
    rule('tsumori', [
      [['つもり'], ['だ', 'です', 'だった', 'でした']]
    ], { prev: 'pred', priority: 92 }),
    rule('naide-kudasai', [
      [['ない', 'なく'], ['で'], ['ください', '下さい']],
      [['ないで'], ['ください', '下さい']]
    ], { prev: 'verb', priority: 90 }),
    rule('te-kara', [
      [TE, ['から']]
    ], { prev: 'verb', priority: 88 }),
    rule('te-miru', [
      [TE, ['みる', 'みます', 'みた', 'みました', 'みて', 'みよう']]
    ], { prev: 'verb', priority: 88 }),
    rule('te-oku', [
      [TE, ['おく', 'おきます', 'おいた', 'おいて', 'おこう']],
      [['とく', 'といた', 'どく', 'どいた']]
    ], { prev: 'verb', priority: 86 }),
    rule('te-aru', [
      [TE, ['ある', 'あります', 'あった', 'ありました', 'あって']]
    ], { prev: 'verb', priority: 84 }),
    rule('te-ageru', [[TE, AGERU]], { priority: 84, name: '～てあげる（授受）',
      category: '补助动词', meaning: '（为别人）做……', formation: '动词て形 + あげる',
      explanation: '表示说话人或己方为别人做某事。', usage: '施惠方是说话人一方时使用。',
      example: '友達に本を貸してあげました。', example_translation: '把书借给了朋友。',
      confusables: ['～てくれる（别人为我方做）', '～てもらう（请别人做）'] }),
    rule('te-kureru', [[TE, KURE]], { priority: 84, name: '～てくれる（授受）',
      category: '补助动词', meaning: '（别人）为我做……', formation: '动词て形 + くれる',
      explanation: '表示别人为说话人或己方做某事，带有感谢语气。', usage: '受益方是说话人一方时使用。',
      example: '母が弁当を作ってくれました。', example_translation: '妈妈为我做了便当。',
      confusables: ['～てあげる（我方为别人做）', '～てもらう（请别人做）'] }),
    rule('te-morau', [[TE, MORAU]], { priority: 84, name: '～てもらう（授受）',
      category: '补助动词', meaning: '请别人为自己做……', formation: '动词て形 + もらう',
      explanation: '表示说话人接受别人所做的动作，动作主体用「に」标记。', usage: '请托别人做事并接受其恩惠。',
      example: '先生に作文を直してもらいました。', example_translation: '请老师修改了作文。',
      confusables: ['～てくれる（别人主动为我做）', '～てあげる（我为别人做）'] }),
    rule('you-ni-suru', [
      [['よう'], ['に'], SURU]
    ], { prev: 'pred', priority: 82 }),
    rule('koto-ni-naru', [
      [['こと', '事'], ['に'], NARU]
    ], { prev: 'pred', priority: 82 }),
    rule('koto-ga-dekiru', [
      [['こと', '事'], ['が'], ['できる', 'できます', 'できた', 'できました']]
    ], { prev: 'pred', priority: 80 }),
    rule('tabi-ni', [[['たび', '度'], ['に']]], { prev: 'pred', priority: 84 }),
    rule('uchi-ni', [[['うち'], ['に']]], { prev: 'pred', priority: 76 }),
    rule('okage-de', [[['おかげ'], ['で']]], { priority: 78 }),
    rule('wake-dewa-nai', [
      [['わけ'], ['では', 'じゃ'], NEG],
      [['わけではない', 'わけではありません', 'わけじゃない', 'わけじゃありません']]
    ], { priority: 80 }),
    rule('beki', [
      [['べき'], ['ではない', 'ではありません', 'じゃない', 'じゃありません', 'だ', 'です', 'だった', 'でした']],
      [['べき']]
    ], {
      priority: 82,
      name: '～べき（应该）',
      category: '独立句型',
      meaning: '应该……；理应……',
      formation: '动词辞书形 ＋ べき（＋だ／ではない）',
      explanation: '表示从道理、义务或社会规范上“应该”做某事。否定形式「べきではない」表示“不应该……”。',
      usage: '书面语与社会规范、道德判断，比「なければならない」更主观。',
      example: '約束は守るべきだ。',
      example_translation: '应该遵守约定。',
      similar: ['～はずだ（理应）'],
      confusables: ['～なければならない（必须）'],
      mistakes: ['接续是动词辞书形＋べき，不能接ます形。']
    }),
    rule('hazu-ga-nai', [
      [['はず'], ['が'], NEG]
    ], { priority: 80 }),
    rule('ni-chigai-nai', [
      [['に'], ['違い', 'ちがい'], ['ない', 'ありません', 'なかった']]
    ], { priority: 78 }),
    rule('kara-to-itte', [
      [['から'], ['と'], ['いって', '言って']]
    ], { priority: 78 }),
    rule('zaru-wo-enai', [
      [['ざる'], ['を'], ['得ない', 'えない', '得ません', 'えません']],
      [['ざる'], ['を'], ['得', 'え'], NEG]
    ], { priority: 78 }),
    rule('wo-kawagiri-ni', [
      [['を'], ['皮切り', 'かわきり'], ['に']]
    ], { priority: 76 }),
    rule('ni-soku-shite', [
      [['に'], ['即し', 'そくし'], ['て']]
    ], { priority: 74 }),
    rule('ga-hayai-ka', [
      [['が'], ['早い', 'はやい'], ['か']]
    ], { priority: 74 }),
    rule('zu-niwa-okanai', [
      [['ず'], ['には'], ['おかない', 'おきません']],
      [['ず'], ['には'], ['おか'], NEG]
    ], { priority: 74 }),

    /* 常用活用与补助表达 */
    rule('tai', [
      [['たい', 'たかった', 'たく', 'たくない', 'たくなかった', 'たいです', 'たかったです']]
    ], { prev: 'stem', category: '动词活用', priority: 88, name: '～たい（愿望）',
      meaning: '想……；希望……', formation: '动词ます形去ます + たい',
      explanation: '表示说话人自己的愿望，对象常用「が」。',
      usage: '表达想做某事的意愿。',
      example: '水が飲みたいです。', example_translation: '我想喝水。',
      confusables: ['～たがる（第三人称的愿望）'] }),
    rule('sugiru', [
      [['すぎる', 'すぎます', 'すぎた', 'すぎて', 'すぎ']]
    ], { prev: 'stem', priority: 80 }),
    rule('sou-da-youtai', [
      [['そう'], ['だ', 'です', 'だった', 'でした']]
    ], { prev: 'stem', priority: 70 }),
    rule('rashii', [
      [['らしい', 'らしく', 'らしいです'], ['です']],
      [['らしい', 'らしく']]
    ], { prev: 'pred', category: '助动词', priority: 72, name: '～らしい（推测）',
      meaning: '似乎……；听说……', formation: '普通形 + らしい',
      explanation: '根据传闻或客观迹象进行推测。', usage: '转述 heard 的信息或据观察判断。',
      example: '明日は雨らしい。', example_translation: '明天好像要下雨。',
      confusables: ['～そうだ（様態：看起来），～ようだ（主观推测）'] }),
    rule('mitai', [
      [['みたい'], ['です', 'だった', 'でした']],
      [['みたい']]
    ], { prev: 'pred', category: '口语表达', priority: 72, name: '～みたい（口语推测）',
      meaning: '好像……；像……一样', formation: '普通形 + みたい',
      explanation: '口语中的推测或比喻表达。', usage: '日常会话中表示不确定的判断。',
      example: 'だれか来たみたい。', example_translation: '好像有人来了。',
      confusables: ['～らしい（有客观依据），～ようだ（书面、主观）'] }),
    rule('kamo-shirenai', [
      [['かも'], ['しれない', 'しれません', 'しれなかった']],
      [['かもしれない', 'かもしれません', 'かもしれなかった']]
    ], { prev: 'pred', priority: 76, name: '～かもしれない',
      category: '独立句型', meaning: '也许……；可能……',
      formation: '普通形 + かもしれない',
      explanation: '表示不确定的推测，可能性低于「でしょう」。',
      usage: '对不确定的事情做推测。',
      example: '彼はもう帰ったかもしれない。', example_translation: '他也许已经回去了。',
      similar: ['～だろう', '～でしょう'],
      confusables: ['～に違いない（确信度高）'] }),
    rule('passive', [
      [['れる', 'られる', 'れます', 'られます', 'れた', 'られた', 'れて', 'られて', 'れない', 'られない']],
      [['れ'], ['た', 'ます', 'ました', 'て', 'ない', 'ません']],
      [['られ'], ['た', 'ます', 'ました', 'て', 'ない', 'ません']]
    ], { prev: 'stem', category: '动词活用', priority: 68, name: '～れる／られる（被动・可能・尊敬）',
      meaning: '被……；能……；或敬语', formation: '动词未然形 + れる／られる',
      explanation: '同一形式可表示被动、可能或尊敬，需要根据上下文判断。',
      usage: '被动句、可能表达或敬语。',
      example: '先生にほめられた。', example_translation: '被老师表扬了。',
      confusables: ['～せる／させる（使役）'] }),
    rule('causative', [
      [['せる', 'させる', 'せます', 'させます', 'せた', 'させた', 'せて', 'させて', 'せない', 'させない']]
    ], { prev: 'stem', category: '动词活用', priority: 68, name: '～せる／させる（使役）',
      meaning: '让……做……', formation: '动词未然形 + せる／させる',
      explanation: '表示让别人做某事。', usage: '指示、允许或强制他人行动。',
      example: '子どもを外で遊ばせた。', example_translation: '让孩子在外面玩了。',
      confusables: ['～てもらう（请别人做，语气更礼貌）'] }),
    rule('ba', [[['ば']]], { prev: 'stem', category: '动词活用', priority: 66, name: '～ば（条件形）',
      meaning: '如果……就……', formation: '动词假定形 + ば',
      explanation: '表示假定条件，后句为由此产生的结果。', usage: '书面或说明条件时使用。',
      example: '安ければ買います。', example_translation: '如果便宜就买。' }),
    rule('tara', [
      [['たら']], [['た'], ['ら']]
    ], { prev: 'pred', category: '动词活用', priority: 66, name: '～たら（条件）',
      meaning: '……的话；……之后', formation: '动词た形 + ら',
      explanation: '表示假定条件或动作完成后的时间关系。', usage: '日常会话中范围很广的条件表达。',
      example: '駅に着いたら電話してください。', example_translation: '到车站后请打电话。' }),
    rule('nara', [[['なら']]], { prev: 'pred', category: '动词活用', priority: 64, name: '～なら（假定）',
      meaning: '如果是……的话', formation: '普通形 / 名词 + なら',
      explanation: '承接对方话题提出假定或建议。', usage: '针对已知信息做条件判断。',
      example: '日本へ行くなら、京都がいい。', example_translation: '如果去日本，京都很好。' }),
    rule('masu', [
      [MASU]
    ], { prev: 'verb', category: '动词活用', priority: 85, name: '～ます（礼貌体）',
      meaning: '礼貌体的现在/将来或过去', formation: '动词ます形 + ます',
      explanation: '礼貌体的核心形式，用于正式场合或对不熟悉的人说话。',
      usage: '陈述、提问、邀请等的礼貌表达。',
      example: '毎日日本語を勉強します。', example_translation: '每天学习日语。',
      confusables: ['普通形（だ・辞书形），用于亲密关系或书面叙述'] }),
    rule('copula', [
      [['です', 'でした', 'だ', 'だった', 'だろう', 'でしょう']],
      [['ではありません', 'ではありませんでした', 'ではない', 'じゃない', 'じゃありません', 'じゃなかった']]
    ], { prev: 'nominal', category: '独立句型', priority: 75, name: '判断句（です／だ）',
      meaning: '是……；否定时为「不是……」', formation: '名词・な形容词 + です／だ',
      explanation: '名词谓语句的断定形式，です为礼貌体，だ为普通体。',
      usage: '说明身份、性质、状态。',
      example: 'ここは駅です。', example_translation: '这里是车站。',
      similar: ['～である（书面断定）'],
      confusables: ['～いる／ある（存在句，不表示断定）'] }),
    rule('te-form', [
      [TE]
    ], { prev: 'verb', category: '动词活用', priority: 55, name: '～て形（连接・并列）',
      meaning: '……然后……；……着', formation: '动词て形',
      explanation: '连接两个动作，或表示原因、方式、状态。', usage: '句子中间的连接与补充说明。',
      example: '朝ごはんを食べて、学校へ行きます。', example_translation: '吃完早饭去学校。' }),
    rule('i-adj-past', [
      [['かった', 'かったです']]
    ], { prev: 'adj', category: '形容词活用', priority: 60, name: 'い形容词过去式',
      meaning: '过去是……的', formation: 'い形容词词干 + かった',
      explanation: 'い形容词的过去肯定形式。', usage: '描述过去的状态或感受。',
      example: '昨日は寒かったです。', example_translation: '昨天很冷。' }),
    rule('i-adj-neg', [
      [['くない', 'くなかった', 'くありません', 'くありませんでした']]
    ], { prev: 'adj', category: '形容词活用', priority: 60, name: 'い形容词否定',
      meaning: '不……', formation: 'い形容词词干 + くない',
      explanation: 'い形容词的否定形式。', usage: '否定某种性质或状态。',
      example: 'この部屋は広くないです。', example_translation: '这个房间不宽敞。' }),
    rule('ku-naru', [
      [['く'], NARU]
    ], { prev: 'adj', category: '形容词活用', priority: 78, name: '～くなる（变化）',
      meaning: '变得……', formation: 'い形容词词干 + くなる',
      explanation: '表示状态向某方向变化。', usage: '描述天气、能力、感觉的变化。',
      example: 'だんだん寒くなりました。', example_translation: '渐渐变冷了。',
      confusables: ['～になる（な形容词・名词的变化）'] }),
    rule('ni-naru', [
      [['に'], NARU]
    ], { prev: 'nominal', category: '形容词活用', priority: 78, name: '～になる（变化）',
      meaning: '变得……；成为……', formation: 'な形容词词干 / 名词 + になる',
      explanation: '表示性质或身份发生变化。', usage: '描述状态转变或成为某身份。',
      example: '静かになりました。', example_translation: '变安静了。' }),
    rule('ni-suru', [], { scan: function (flat, i) {
      /* 「〜にする」：な形容词/名词 + に + する，表示选择或使其改变。
       * 只接受词元边界上的「に」，避免把「〜にして」等误判。 */
      if (flat[i].t !== 'に' || flat[i].kind !== 'part') return 0;
      var p = flat[i - 1], n = flat[i + 1];
      if (!p || !n) return 0;
      if (!(p.kind === 'word' && (p.type === 'nadj' || p.type === 'noun'))) return 0;
      if (SURU.indexOf(n.t) < 0) return 0;
      return 2;
    }, priority: 78, name: '～にする（选择・改变）', category: '形容词活用',
      meaning: '使……变成……；决定选……', formation: 'な形容词词干 / 名词 + にする',
      explanation: '表示人为地使状态改变，或从多个选项中做出选择。',
      usage: '表达决定、选择或改造。',
      example: '部屋をきれいにしました。', example_translation: '把房间收拾干净了。',
      confusables: ['～になる（自然变化，不强调人的作用）'] }),
    rule('existence', [
      [['が'], ['ある', 'あります', 'いる', 'います', 'いた', 'いました']]
    ], { prev: 'nominal', priority: 62, name: '～がある／がいる（存在句）',
      category: '独立句型', meaning: '有……；存在……',
      formation: '名词 + が + ある／いる',
      explanation: '表示事物或人的存在。无生命用ある，有生命用いる。',
      usage: '介绍某处存在某物。',
      example: '机の上に本があります。', example_translation: '桌上有书。' }),
    rule('ni-existence', [
      [['に'], ['いる', 'います', 'いた', 'いました', 'ある', 'あります', 'あった', 'ありました']]
    ], { prev: 'nominal', priority: 62, name: '～にいる／にある（存在场所）',
      category: '助词组合', meaning: '在……（表示人或物存在的场所）',
      formation: '场所名词 + に + いる／ある',
      explanation: '表示某物或某人存在的场所。', usage: '描述位置与存在。',
      example: '部屋に猫がいます。', example_translation: '房间里有猫。' }),
    rule('shika-nai', [], { scan: function (flat, i) {
      if (flat[i].t !== 'しか') return 0;
      for (var k = i + 1; k < flat.length && k < i + 9; k++) {
        if (flat[k].kind === 'punct') return 0;
        if (NEG.indexOf(flat[k].t) >= 0) return k - i + 1;
      }
      return 0;
    }, priority: 78, name: '～しか～ない（限定）', category: '助词组合',
      meaning: '只……；仅仅……', formation: '名词 + しか + 否定形',
      explanation: '与否定呼应，表示限定，语气比「だけ」更强。',
      usage: '强调只有某物或只能做某事。',
      example: '水しか飲みません。', example_translation: '只喝水。',
      confusables: ['～だけ（可直接与肯定呼应）'] }),
    rule('desu-polite', [[['です', 'でした']]], { prev: 'pred', priority: 50,
      name: '～です（礼貌体）', category: '形容词活用', meaning: '礼貌地陈述状态',
      formation: '形容词・动词普通形 + です',
      explanation: '在形容词或句末追加です，使表达变得礼貌。',
      usage: '对长辈或不熟悉的人礼貌陈述。',
      example: '今日は寒いです。', example_translation: '今天很冷。',
      confusables: ['判断句「名词 + です」表示断定'] }),

    /* 助词组合 */
    rule('nagara', [[['ながら']]], { prev: 'stem', priority: 90 }),
    rule('node', [[['ので']]], { prev: 'pred', priority: 75 }),
    rule('noni', [[['のに']]], { prev: 'pred', priority: 74, name: '～のに（逆接）',
      category: '助词组合', meaning: '明明……却……',
      formation: '普通形 + のに',
      explanation: '表示与预期相反的结果，带有不满或遗憾。',
      usage: '表达出乎意料的逆接。',
      example: '一生懸命勉強したのに、落ちた。', example_translation: '明明努力学习，却落榜了。',
      confusables: ['～が／けれど（中性逆接，无遗憾语气）'] }),
    rule('temo', [[['ても', 'でも']]], { prev: 'pred', priority: 74, name: '～ても（让步）',
      category: '助词组合', meaning: '即使……也……',
      formation: '动词て形 + も',
      explanation: '表示让步条件，后句不因前句而改变。',
      usage: '强调无论如何结果不变。',
      example: '雨が降っても行きます。', example_translation: '即使下雨也去。',
      confusables: ['～でも（接续词：但是）'] }),
    rule('kara', [[['から']]], { prev: 'pred', priority: 65 }),
    rule('te-kara-connect', [
      [['から']]
    ], { prev: 'aux', priority: 85, name: '～てから（之后）',
      category: '独立句型', meaning: '……之后',
      formation: '动词て形 + から',
      explanation: '表示前一个动作完成之后再做后一个动作。',
      usage: '说明动作的先后顺序。',
      example: '宿題をしてから遊びます。', example_translation: '做完作业再玩。' }),
    rule('dake', [[['だけ']]], { prev: 'nominal', priority: 60, name: '～だけ（限定）',
      category: '助词组合', meaning: '只；仅仅',
      formation: '名词・普通形 + だけ',
      explanation: '表示限定范围，可与肯定或否定共用。',
      usage: '限定数量或范围。',
      example: '水だけ飲みました。', example_translation: '只喝了水。',
      confusables: ['～しか～ない（必须与否定呼应）'] }),
    rule('bakari', [[['ばかり']]], { prev: 'pred', priority: 60, name: '～ばかり',
      category: '助词组合', meaning: '净是……；刚刚……',
      formation: '动词て形 / 名词 + ばかり',
      explanation: '表示反复出现或限定于某事，也可表示刚做完。',
      usage: '批评某种反复行为或说明刚刚发生。',
      example: '遊んでばかりいます。', example_translation: '总是在玩。' }),
    rule('to-iu', [
      [['と'], ['いう', 'いいます', '言う', '言います', 'いって', '言って']]
    ], { priority: 66, name: '～という（引用・名称）', category: '助词组合',
      meaning: '叫做……；说……', formation: '名词 + という / 引用句 + という',
      explanation: '表示名称、引用内容或传闻。', usage: '介绍名称或转述说话内容。',
      example: 'これは「すし」という料理です。', example_translation: '这是叫做“寿司”的料理。' }),
    rule('ni-tsuite', [
      [['について']], [['に'], ['ついて']]
    ], { priority: 70, name: '～について（关于）', category: '助词组合',
      meaning: '关于……', formation: '名词 + について',
      explanation: '表示谈论或思考的主题。', usage: '正式说明讨论对象。',
      example: '日本の歴史について調べます。', example_translation: '调查关于日本历史的内容。' }),
    rule('to-shite', [
      [['として']], [['と'], ['して']]
    ], { priority: 70, name: '～として（作为）', category: '助词组合',
      meaning: '作为……', formation: '名词 + として',
      explanation: '表示身份、立场或资格。', usage: '说明以某种身份做某事。',
      example: '留学生として日本へ来ました。', example_translation: '作为留学生来到日本。' }),
    rule('ni-totte', [
      [['にとって']], [['に'], ['とって']]
    ], { priority: 70, name: '～にとって（对……来说）', category: '助词组合',
      meaning: '对……来说', formation: '名词 + にとって',
      explanation: '表示从某人的立场看问题。', usage: '评价对某人而言的价值或意义。',
      example: '私にとって日本語は大切です。', example_translation: '对我来说日语很重要。' }),
    rule('ni-taishite', [
      [['に対して']], [['に'], ['対し', 'たいし'], ['て']]
    ], { priority: 70, name: '～に対して（对……）', category: '助词组合',
      meaning: '对……；与……相对', formation: '名词 + に対して',
      explanation: '表示动作对象或对比关系。', usage: '指出态度、行动所指向的对象。',
      example: '先生に対して失礼です。', example_translation: '对老师很失礼。' }),
    rule('ni-yotte', [
      [['によって']], [['に'], ['よって']]
    ], { priority: 70, name: '～によって（由・根据）', category: '助词组合',
      meaning: '由……；根据……；因为……', formation: '名词 + によって',
      explanation: '表示动作主体、手段依据或原因。', usage: '被动句主体、信息来源或原因。',
      example: 'この本は彼によって書かれました。', example_translation: '这本书由他写成。' }),

    /* 惯用表达与固定搭配：必须优先于单个助词被识别 */
    rule('kokoro-wo-itameru', [
      [['心', 'こころ'], ['を'], ['痛め', '痛む', '痛み', '痛ま', '傷め', '傷つけ']]
    ], { priority: 118, name: '～に心を痛める', category: '惯用表达',
      meaning: '为……而心痛、忧虑', formation: '名词 + に + 心を痛める',
      explanation: '表示对某人的处境或某事感到痛心、担忧，是固定搭配，不能拆成「心」＋「を」＋「痛める」逐词理解。',
      usage: '多用于书面语，对象用「に」标记。',
      example: '彼は友人の苦境に心を痛めた。', example_translation: '他为朋友的困境感到痛心。',
      similar: ['～を気にかける', '～を案じる'] }),
    rule('to-sae-omou', [
      [['とさえ'], ['思']],
      [['と'], ['さえ'], ['思']]
    ], { priority: 116, name: '～とさえ思う', category: '惯用表达',
      meaning: '甚至觉得……', formation: '普通形 + とさえ思う',
      explanation: '「さえ」提示极端事例，表示连这种情况都会想到，语气比「と思う」更强。',
      usage: '常与消极或意外的内容搭配，表达强烈感受。',
      example: 'もう終わったとさえ思った。', example_translation: '甚至觉得已经结束了。' }),
    rule('dewa-nai-ka', [
      [['ではないか']],
      [['ではない'], ['か']],
      [['じゃない'], ['か']]
    ], { priority: 110, name: '～ではないか（反问・确认）', category: '惯用表达',
      meaning: '难道不是……吗；不是……吗', formation: '名词・な形容词 + ではないか',
      explanation: '以反问形式提出自己的判断，常带有惊讶、不满或强烈的确认语气，并非单纯否定。',
      usage: '句末语调下降表确认，上升表反问。',
      example: 'これは夢ではないか。', example_translation: '这难道不是梦吗？' }),
    rule('to-omou', [
      [['と'], ['思']]
    ], { priority: 84, name: '～と思う（引用・想法）', category: '引用',
      meaning: '认为……；觉得……', formation: '普通形 + と思う',
      explanation: '「と」引用思考内容，表示说话人的判断或推测。',
      usage: '礼貌体常用「と思います」，语气比断定缓和。',
      example: '明日は雨が降ると思います。', example_translation: '我觉得明天会下雨。' }),

    /* 基础助词：不进入语法卡，作为「基础助词」单独展示 */
    rule('kara-from', [[['から']]], { prev: 'nominal', priority: 45, basic: true, name: '～から（起点）',
      category: '助词', meaning: '从……开始', formation: '名词 + から',
      explanation: '表示时间、场所或来源的起点。', usage: '说明起点或出处。',
      example: '九時から始まります。', example_translation: '从九点开始。' }),
    rule('made', [[['まで']]], { prev: 'nominal', priority: 45, basic: true, name: '～まで（终点）',
      category: '助词', meaning: '到……为止', formation: '名词 + まで',
      explanation: '表示时间或空间的终点。', usage: '说明范围终点。',
      example: '五時まで働きます。', example_translation: '工作到五点。' }),
    rule('yori', [[['より']]], { prev: 'nominal', priority: 40, basic: true, name: '～より（比较）',
      category: '助词', meaning: '比……', formation: '名词 + より + 形容词',
      explanation: '表示比较基准。', usage: '比较两者程度。',
      example: '今日は昨日より暑いです。', example_translation: '今天比昨天热。' }),
    rule('e-direction', [[['へ']]], { prev: 'nominal', priority: 40, basic: true, name: '～へ（方向）',
      category: '助词', meaning: '向……；往……', formation: '名词 + へ',
      explanation: '表示移动的方向或目的地。', usage: '与移动动词搭配。',
      example: '学校へ行きます。', example_translation: '去学校。' }),
    rule('wo', [[['を']]], { prev: 'nominal', priority: 38, basic: true, name: '～を（宾语）',
      category: '助词', meaning: '标记动作的直接对象', formation: '名词 + を + 他动词',
      explanation: '提示他动词所作用的对象。', usage: '动宾结构中的宾语标记。',
      example: '水を飲みます。', example_translation: '喝水。' }),
    rule('wa', [[['は']]], { prev: 'nominal', priority: 36, basic: true, name: '～は（主题）',
      category: '助词', meaning: '提示谈话主题', formation: '名词 + は',
      explanation: '把某事物提为话题，后文对它进行说明。', usage: '介绍已知信息或对比。',
      example: '私は学生です。', example_translation: '我是学生。' }),
    rule('ga', [[['が']]], { prev: 'nominal', priority: 36, basic: true, name: '～が（主语）',
      category: '助词', meaning: '标记动作主体或新信息', formation: '名词 + が',
      explanation: '提示主语，常引入新信息或强调主体。', usage: '描述发现、存在或强调时使用。',
      example: '猫がいます。', example_translation: '有猫。' }),
    rule('ni', [[['に']]], { prev: 'nominal', priority: 34, basic: true, name: '～に（时间・对象・归着点）',
      category: '助词', meaning: '在……；到……；对……', formation: '名词 + に',
      explanation: '表示时间点、存在场所、动作对象或移动的目的地。', usage: '说明时间、对象或归着点。',
      example: '七時に起きます。', example_translation: '七点起床。' }),
    rule('de', [[['で']]], { prev: 'nominal', priority: 34, basic: true, name: '～で（场所・手段）',
      category: '助词', meaning: '在……；用……', formation: '名词 + で',
      explanation: '表示动作发生的场所、手段、材料或原因。', usage: '说明动作在哪里或用什么进行。',
      example: '図書館で勉強します。', example_translation: '在图书馆学习。' }),
    rule('to', [[['と']]], { prev: 'nominal', priority: 32, basic: true, name: '～と（共同・引用）',
      category: '助词', meaning: '和……；说……', formation: '名词 + と',
      explanation: '表示共同行动的对象，或引用内容。', usage: '说明一起做某事或引述话语。',
      example: '友達と話します。', example_translation: '和朋友说话。' }),
    rule('no', [[['の']]], { prev: 'nominal', priority: 30, basic: true, name: '～の（所属・修饰）',
      category: '助词', meaning: '……的；表示所属或修饰', formation: '名词 + の + 名词',
      explanation: '连接两个名词，表示所属、内容或修饰关系。', usage: '也可接在动词后使短语名词化。',
      example: 'これは私の本です。', example_translation: '这是我的书。' }),
    rule('mo', [[['も']]], { prev: 'nominal', priority: 30, basic: true, name: '～も（也・甚至）',
      category: '助词', meaning: '也……；甚至……', formation: '名词 + も',
      explanation: '表示与前面提到的事物相同，或强调数量之多。', usage: '用于追加同类事物。',
      example: '私も行きます。', example_translation: '我也去。' })
  ];

  /* ------------------------------ 匹配引擎 ------------------------------ */
  /* 把 group 内部的词元摊平，语法只在词元边界上匹配 */
  function flatten(groups) {
    var flat = [];
    (groups || []).forEach(function (g, gi) {
      var arr = (g && g.tokens && g.tokens.length) ? g.tokens : [{
        t: g.surface, s: g.start, e: g.end, kind: g.kind, pos: g.pos
      }];
      arr.forEach(function (t) {
        flat.push({
          t: t.t,
          s: t.s,
          e: t.e,
          kind: t.kind || g.kind,
          type: t.type || g.type || '',
          pos: t.pos || g.pos || '',
          stemType: t.stemType || '',
          gi: gi
        });
      });
    });
    return flat;
  }

  function prevOk(rule, flat, i) {
    if (!rule.prev) return true;
    var p = flat[i - 1];
    if (!p) return false;
    var type = p.type || '';
    var kind = p.kind || '';
    switch (rule.prev) {
      case 'verb': return kind === 'word' && type === 'verb';
      case 'adj': return kind === 'word' && type === 'adj';
      case 'nadj': return kind === 'word' && type === 'nadj';
      case 'stem': return kind === 'word' && type === 'verb' && !!p.stemType;
      case 'pred':
        return (kind === 'word' && (type === 'verb' || type === 'adj' || type === 'nadj')) ||
          kind === 'aux' || kind === 'auxv' || kind === 'cop';
      case 'aux': return kind === 'aux';
      case 'nominal':
        /* 语料中少数名词（如「孤児」）首义被标成「形容词」，仍应视为名词性成分；
         * 真正的い形容词标为「形容词（い）」，不受影响。 */
        if (kind === 'word' && type === 'adj' && /^形容词$/.test(p.pos || '')) return true;
        return (kind === 'word' && type !== 'verb' && type !== 'adj') || kind === 'num' || kind === 'unk';
      default: return true;
    }
  }

  function seqLen(flat, i, seq) {
    if (i + seq.length > flat.length) return 0;
    for (var k = 0; k < seq.length; k++) {
      if (seq[k].indexOf(flat[i + k].t) < 0) return 0;
    }
    return seq.length;
  }

  function spanOf(flat, i, len) {
    return {
      start: flat[i].s,
      end: flat[i + len - 1].e,
      startGi: flat[i].gi,
      endGi: flat[i + len - 1].gi
    };
  }

  /* 取匹配位置前后的词作为本句作用描述的锚点 */
  function anchorWord(groups, gi, endGi) {
    if (groups[gi] && groups[gi].kind === 'word') return groups[gi].surface;
    for (var i = gi - 1; i >= 0; i--) {
      if (groups[i] && groups[i].kind === 'word') return groups[i].surface;
    }
    for (var j = endGi + 1; j < groups.length; j++) {
      if (groups[j] && groups[j].kind === 'word') return groups[j].surface;
    }
    return '';
  }

  function roleOf(rule, groups, src, c) {
    var surface = c.surface;
    var g0 = groups[c.startGi] || {};
    var g1 = groups[c.endGi] || g0;
    var inside = typeof g0.start === 'number' && c.start > g0.start;
    var scope = (typeof g0.start === 'number') ? src.slice(g0.start, g1.end) : surface;
    if (rule.roleTpl) {
      return rule.roleTpl.replace(/\{surface\}/g, surface).replace(/\{scope\}/g, scope)
        .replace(/\{meaning\}/g, rule.meaning);
    }
    var meaning = String(rule.meaning || '').replace(/[。；]$/, '');
    var head;
    if (inside && scope && scope !== surface) {
      head = '本句中「' + scope + '」中的「' + surface + '」';
    } else {
      var anchor = anchorWord(groups, c.startGi - 1, c.endGi);
      head = '本句中「' + surface + '」';
      if (anchor && anchor !== surface) head += '接在「' + anchor + '」之后';
    }
    return head + (meaning ? '，表示：' + meaning : '，是句子的语法成分') + '。';
  }

  /* 语法识别：返回按句中出现顺序排列的卡片数据 */
  function analyze(text, tokens, groups) {
    var src = String(text || '');
    var gs = groups || [];
    if (!src || !gs.length) return [];
    var flat = flatten(gs);
    var cands = [];

    RULES.forEach(function (rule) {
      if (rule.scan) {
        for (var s = 0; s < flat.length; s++) {
          var scanLen = rule.scan(flat, s);
          if (!scanLen) continue;
          var ssp = spanOf(flat, s, scanLen);
          cands.push({
            rule: rule, start: ssp.start, end: ssp.end,
            startGi: ssp.startGi, endGi: ssp.endGi,
            surface: src.slice(ssp.start, ssp.end)
          });
        }
        return;
      }
      rule.seqs.forEach(function (seq) {
        for (var i = 0; i < flat.length; i++) {
          if (!prevOk(rule, flat, i)) continue;
          var len = seqLen(flat, i, seq);
          if (!len) continue;
          var sp = spanOf(flat, i, len);
          cands.push({
            rule: rule,
            start: sp.start,
            end: sp.end,
            startGi: sp.startGi,
            endGi: sp.endGi,
            surface: src.slice(sp.start, sp.end)
          });
        }
      });
    });

    /* 重叠消解：更长、更具体的结构优先，同一语法只保留一次 */
    cands.sort(function (a, b) {
      return ((b.end - b.start) - (a.end - a.start)) ||
        ((b.rule.priority || 0) - (a.rule.priority || 0)) ||
        (a.start - b.start);
    });

    var chosen = [];
    var seen = {};
    cands.forEach(function (c) {
      if (seen[c.rule.id]) return;
      var overlap = chosen.some(function (o) {
        return c.start < o.end && o.start < c.end;
      });
      if (overlap) return;
      seen[c.rule.id] = 1;
      chosen.push(c);
    });

    /* 按优先级筛出主卡片，再按出现位置排序；
     * 单助词归入「基础助词」，不占用语法卡名额，由界面排在语法卡下方 */
    var basics = [];
    var cards = [];
    chosen.forEach(function (c) {
      if (c.rule.basic) basics.push(c); else cards.push(c);
    });
    cards.sort(function (a, b) {
      return ((b.rule.priority || 0) - (a.rule.priority || 0)) || (a.start - b.start);
    });
    cards = cards.slice(0, MAX_CARDS);
    cards.sort(function (a, b) { return a.start - b.start; });
    basics.sort(function (a, b) { return a.start - b.start; });
    basics = basics.slice(0, MAX_BASICS);

    function cardOf(c) {
      var r = c.rule;
      var posEnd = c.endGi + 1;
      return {
        id: r.id,
        name: r.name,
        form: r.name,
        surface: c.surface,
        formation: r.formation,
        meaning: r.meaning,
        role: roleOf(r, gs, src, c),
        category: r.category || '独立句型',
        level: r.level || '',
        position: '第 ' + (c.startGi + 1) + (c.endGi > c.startGi ? '–' + posEnd : '') + ' 词',
        start: c.start,
        end: c.end,
        startGroup: c.startGi,
        endGroup: c.endGi,
        explanation: r.explanation,
        usage: r.usage,
        example: r.example,
        exampleTranslation: r.exampleTranslation,
        similar: r.similar || [],
        confusables: r.confusables || [],
        mistakes: r.mistakes || []
      };
    }

    var out = cards.map(cardOf);
    out.basics = basics.map(cardOf);
    return out;
  }

  W.AiGrammar = {
    analyze: analyze,
    rules: RULES,
    maxCards: MAX_CARDS,
    maxBasics: MAX_BASICS
  };
})(window.WF = window.WF || {});
