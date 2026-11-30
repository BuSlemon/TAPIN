﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 日语语法标注库（本地 AI 回退数据）
 * 每条语法包含结构化字段；annotate() 负责定位、校验与重叠处理。
 * 注意：当前静态版本没有外部 AI，语法标注由本库生成，不冒充大模型回复。
 */
(function (W) {
  'use strict';

  var GRAMMAR = [
    {
      id: 'te-kudasai', name: '～てください', patterns: ['てください'], priority: 100, level: 'N5',
      meaning: '请……', formation: '动词て形 + ください',
      explanation: '礼貌地请求或指示对方做某事，语气比命令形柔和。',
      usage: '请求、指示、说明操作步骤时使用。',
      example: '少々お待ちください。', example_translation: '请稍等一下。'
    },
    {
      id: 'te-iru', name: '～ている', patterns: ['ています', 'ている'], priority: 95, level: 'N5',
      meaning: '正在……；持续的状态', formation: '动词て形 + いる',
      explanation: '表示动作正在进行，或动作结果形成的持续状态。',
      usage: '描述正在发生的动作或当前状态。',
      example: '今、本を読んでいます。', example_translation: '现在正在看书。'
    },
    {
      id: 'nakereba', name: '～なければならない', patterns: ['なければならない'], priority: 120, level: 'N4',
      meaning: '必须……；不得不……', formation: '动词ない形 + なければならない',
      explanation: '表示义务或不可避免的必要性。',
      usage: '说明规则、义务或必须完成的事项。',
      example: '明日までに提出しなければならない。', example_translation: '必须在明天之前提交。'
    },
    {
      id: 'koto-ga-aru', name: '～ことがある', patterns: ['ことがある'], priority: 110, level: 'N4',
      meaning: '有过……的经历', formation: '动词た形 + ことがある',
      explanation: '表示过去曾经有过某种经历。',
      usage: '谈论经验、经历时使用。',
      example: '富士山に登ったことがある。', example_translation: '我爬过富士山。'
    },
    {
      id: 'you-ni-naru', name: '～ようになる', patterns: ['ようになる'], priority: 110, level: 'N4',
      meaning: '变得……；逐渐能够……', formation: '动词辞书形 + ようになる',
      explanation: '表示能力、习惯或状态发生变化。',
      usage: '描述能力提升、习惯养成或状态转变。',
      example: '日本語が話せるようになりました。', example_translation: '已经变得会说日语了。'
    },
    {
      id: 'nagara', name: '～ながら', patterns: ['ながら'], priority: 105, level: 'N4',
      meaning: '一边……一边……', formation: '动词ます形去ます + ながら',
      explanation: '表示两个动作同时进行。',
      usage: '描述同时进行的动作。',
      example: '音楽を聞きながら勉強します。', example_translation: '一边听音乐一边学习。'
    },
    {
      id: 'node', name: '～ので', patterns: ['ので'], priority: 100, level: 'N4',
      meaning: '因为……', formation: '普通形 + ので',
      explanation: '表示客观原因，语气比「から」更柔和。',
      usage: '说明原因、理由时使用。',
      example: '雨が降っているので、家にいます。', example_translation: '因为在下雨，所以待在家里。'
    },
    {
      id: 'kara', name: '～から', patterns: ['から'], priority: 90, level: 'N5',
      meaning: '因为……；从……', formation: '普通形 + から',
      explanation: '表示原因或起点。',
      usage: '说明理由或时间、地点的起点。',
      example: '時間がないから、急ぎましょう。', example_translation: '因为没有时间，快点吧。'
    },
    {
      id: 'te-shimau', name: '～てしまう', patterns: ['てしまう', 'てしまった'], priority: 100, level: 'N4',
      meaning: '不小心……；……完了', formation: '动词て形 + しまう',
      explanation: '表示动作完成，或带有遗憾、后悔的语气。',
      usage: '描述无意造成的结果或彻底完成。',
      example: '財布を忘れてしまった。', example_translation: '不小心把钱包忘了。'
    },
    {
      id: 'wo', name: '～を', patterns: ['を'], priority: 20, level: 'N5',
      meaning: '宾语助词，标记动作对象', formation: '名词 + を + 动词',
      explanation: '提示动作直接作用的对象。',
      usage: '句子中出现他动词时，标记其宾语。',
      example: '水を飲みます。', example_translation: '喝水。'
    },
    {
      id: 'wa', name: '～は', patterns: ['は'], priority: 18, level: 'N5',
      meaning: '主题助词，提示谈话主题', formation: '名词 + は',
      explanation: '提出句子的主题，后接对该主题的说明。',
      usage: '介绍或对比主题时使用。',
      example: '私は学生です。', example_translation: '我是学生。'
    },
    {
      id: 'ga', name: '～が', patterns: ['が'], priority: 18, level: 'N5',
      meaning: '主语助词，标记动作主体', formation: '名词 + が',
      explanation: '提示主语，常用于新信息或能力、喜好的对象。',
      usage: '说明谁做了什么，或描述状态主体。',
      example: '猫がいます。', example_translation: '有一只猫。'
    },
    {
      id: 'ni', name: '～に', patterns: ['に'], priority: 16, level: 'N5',
      meaning: '表示时间、方向或对象', formation: '名词 + に',
      explanation: '标记动作发生的时间、目的地、归着点或对象。',
      usage: '说明时间点、移动方向或动作对象。',
      example: '七時に起きます。', example_translation: '七点起床。'
    },
    {
      id: 'de', name: '～で', patterns: ['で'], priority: 16, level: 'N5',
      meaning: '表示地点、手段或原因', formation: '名词 + で',
      explanation: '标记动作发生的场所、使用的手段或原因。',
      usage: '说明在哪里、用什么方式做某事。',
      example: '図書館で勉強します。', example_translation: '在图书馆学习。'
    },
    {
      id: 'to', name: '～と', patterns: ['と'], priority: 14, level: 'N5',
      meaning: '和……；引用内容', formation: '名词 + と / 普通形 + と',
      explanation: '表示共同动作的对象，或引用说话、思考的内容。',
      usage: '表示“和某人一起”或引用内容。',
      example: '友達と映画を見ます。', example_translation: '和朋友看电影。'
    },
    {
      id: 'te-kara', name: '～てから', patterns: ['てから'], priority: 88, level: 'N5',
      category: '独立句型', meaning: '……之后', formation: '动词て形 + から',
      explanation: '表示前一个动作完成之后，再进行后一个动作。',
      usage: '说明时间先后顺序，后项不能是持续状态。',
      example: '手を洗ってから、ご飯を食べます。', example_translation: '洗完手之后再吃饭。'
    },
    {
      id: 'tsumori', name: '～つもりだ', patterns: ['つもりだ', 'つもりです'], priority: 92, level: 'N5',
      category: '独立句型', meaning: '打算……', formation: '动词辞书形 / ない形 + つもりだ',
      explanation: '表示说话人预先形成的意图或计划。',
      usage: '陈述自己的打算；询问对方计划时常用「つもりですか」。',
      example: '来年、日本へ留学するつもりです。', example_translation: '我打算明年去日本留学。',
      common_errors: ['不能直接接名词：×学生つもり → ○学生のつもり']
    },
    {
      id: 'naide-kudasai', name: '～ないでください', patterns: ['ないでください'], priority: 90, level: 'N5',
      category: '独立句型', meaning: '请不要……', formation: '动词ない形 + でください',
      explanation: '礼貌地请求对方不要做某事。',
      usage: '提示禁止事项、注意事项时使用。',
      example: 'ここに車を止めないでください。', example_translation: '请不要在这里停车。'
    },
    {
      id: 'te-miru', name: '～てみる', patterns: ['てみる', 'てみます'], priority: 88, level: 'N4',
      category: '独立句型', meaning: '试着做……', formation: '动词て形 + みる',
      explanation: '表示尝试做某事，观察结果如何。',
      usage: '初次尝试、试探性动作。',
      example: 'この料理を食べてみてください。', example_translation: '请尝尝这道菜。'
    },
    {
      id: 'te-oku', name: '～ておく', patterns: ['ておく', 'ておきます'], priority: 86, level: 'N4',
      category: '独立句型', meaning: '预先做好……；保持……', formation: '动词て形 + おく',
      explanation: '表示为将来做准备而事先完成某动作，或让状态保持下去。',
      usage: '提前准备、放置不管时使用。',
      example: '会議の前に資料を配っておきます。', example_translation: '开会前先把资料发好。'
    },
    {
      id: 'te-aru', name: '～てある', patterns: ['てある', 'てあります'], priority: 84, level: 'N4',
      category: '独立句型', meaning: '已经……着（状态）', formation: '他动词て形 + ある',
      explanation: '表示某人有意做了某动作，其结果状态持续存在。',
      usage: '描述准备就绪的状态，主语通常是物。',
      example: '窓が開けてあります。', example_translation: '窗户开着。',
      confusables: ['～ている（自动词结果状态，不强调人为意图）']
    },
    {
      id: 'sugiru', name: '～すぎる', patterns: ['すぎる', 'すぎます'], priority: 80, level: 'N4',
      category: '活用', meaning: '过于……', formation: '动词ます形去ます / 形容词词干 + すぎる',
      explanation: '表示程度超过适当范围，常带负面评价。',
      usage: '评价过度、过量时使用。',
      example: 'この問題は難しすぎます。', example_translation: '这道题太难了。'
    },
    {
      id: 'sou-da-youtai', name: '～そうだ（様態）', patterns: ['そうだ', 'そうです'], priority: 70, level: 'N4',
      category: '独立句型', meaning: '看起来好像……', formation: '动词ます形去ます / 形容词词干 + そうだ',
      explanation: '根据外观或印象作出的判断，不是传闻。',
      usage: '看到、感到某种迹象时使用。',
      example: 'このケーキはおいしそうです。', example_translation: '这个蛋糕看起来很好吃。',
      confusables: ['～そうだ（伝聞）：普通形 + そうだ，表示“听说”']
    },
    {
      id: 'you-ni-suru', name: '～ようにする', patterns: ['ようにする', 'ようにしています'], priority: 82, level: 'N3',
      category: '独立句型', meaning: '尽量做到……；养成……习惯', formation: '动词辞书形 / ない形 + ようにする',
      explanation: '表示有意识地努力维持某种行为或状态。',
      usage: '说明生活习惯、努力目标时使用。',
      example: '毎朝、早く起きるようにしています。', example_translation: '我尽量每天早上早起。',
      confusables: ['～ことにする（自己决定做某事，强调决定本身）']
    },
    {
      id: 'koto-ni-naru', name: '～ことになる', patterns: ['ことになる', 'ことになりました'], priority: 82, level: 'N3',
      category: '独立句型', meaning: '（客观）决定……；结果变成……', formation: '动词辞书形 / ない形 + ことになる',
      explanation: '表示由外部因素或集体决定的结果，不强调个人意志。',
      usage: '通知、说明安排与结果时使用。',
      example: '来月から大阪支店に転勤することになりました。', example_translation: '决定下个月起调到大阪分公司。',
      confusables: ['～ことにする（自己决定，主语为说话人）']
    },
    {
      id: 'tabi-ni', name: '～たびに', patterns: ['たびに'], priority: 84, level: 'N3',
      category: '独立句型', meaning: '每次……都……', formation: '动词辞书形 + たびに / 名词の + たびに',
      explanation: '表示每当某情况发生时，后项必然随之发生。',
      usage: '描述反复出现的规律或习惯。',
      example: 'この写真を見るたびに、子どもの頃を思い出す。', example_translation: '每次看到这张照片，都会想起小时候。'
    },
    {
      id: 'uchi-ni', name: '～うちに', patterns: ['うちに'], priority: 76, level: 'N3',
      category: '独立句型', meaning: '趁着……；在……期间', formation: '动词ている形 / 形容词 / 名词の + うちに',
      explanation: '表示在某种状态持续期间完成某事，或状态不知不觉发生变化。',
      usage: '提示时机、期限，或描述渐变过程。',
      example: '熱いうちに食べてください。', example_translation: '请趁热吃。'
    },
    {
      id: 'okage-de', name: '～おかげで', patterns: ['おかげで', 'おかげです'], priority: 78, level: 'N3',
      category: '独立句型', meaning: '多亏……', formation: '名词の / 动词・形容词连体形 + おかげで',
      explanation: '表示由于某原因而得到好结果，带有感谢语气。',
      usage: '表达积极结果的原因。',
      example: '先生のおかげで、試験に合格できました。', example_translation: '多亏老师，我考试合格了。',
      confusables: ['～せいで（导致坏结果的原因）']
    },
    {
      id: 'wake-dewa-nai', name: '～わけではない', patterns: ['わけではない', 'わけではありません'], priority: 80, level: 'N2',
      category: '独立句型', meaning: '并不是……', formation: '动词・形容词连体形 + わけではない',
      explanation: '部分否定某结论，表示并非整体情况如此。',
      usage: '纠正对方可能的误解时使用。',
      example: '日本語が分からないわけではありません。', example_translation: '并不是不懂日语。'
    },
    {
      id: 'hazu-ga-nai', name: '～はずがない', patterns: ['はずがない', 'はずはない'], priority: 80, level: 'N2',
      category: '独立句型', meaning: '不可能……', formation: '动词・形容词连体形 + はずがない',
      explanation: '基于客观判断强烈否定某事的可能性。',
      usage: '表示几乎不可能的推测。',
      example: 'あの人がそんなことをするはずがない。', example_translation: '那个人不可能做那种事。'
    },
    {
      id: 'ni-chigai-nai', name: '～に違いない', patterns: ['に違いない', 'にちがいない'], priority: 78, level: 'N2',
      category: '独立句型', meaning: '一定是……', formation: '动词・形容词连体形 / 名词 + に違いない',
      explanation: '表示说话人基于根据的强烈确信。',
      usage: '表达有把握的推测。',
      example: '電気がついているから、彼は家にいるに違いない。', example_translation: '灯还亮着，他一定在家。'
    },
    {
      id: 'kara-to-itte', name: '～からといって', patterns: ['からといって'], priority: 78, level: 'N2',
      category: '独立句型', meaning: '虽说……也并非……', formation: '普通形 + からといって（＋否定）',
      explanation: '表示不能仅以某理由就得出后项结论。',
      usage: '后项多接否定，批评简单化的推论。',
      example: '値段が高いからといって、品質がいいとは限らない。', example_translation: '虽说价格贵，也未必质量就好。'
    },
    {
      id: 'zaru-wo-enai', name: '～ざるを得ない', patterns: ['ざるを得ない', 'ざるをえない'], priority: 78, level: 'N2',
      category: '独立句型', meaning: '不得不……', formation: '动词ない形去ない + ざるを得ない',
      explanation: '表示虽有不愿，但客观情况迫使必须做。',
      usage: '书面语中表达无奈的必要性。',
      example: '上司の命令なので、従わざるを得ない。', example_translation: '因为是上司的命令，不得不服从。',
      common_errors: ['する 接续特殊：×しざるを得ない → ○せざるを得ない']
    },
    {
      id: 'wo-kawagiri-ni', name: '～を皮切りに', patterns: ['を皮切りに', 'をかわきりに'], priority: 76, level: 'N1',
      category: '书面语表达', meaning: '以……为开端', formation: '名词 + を皮切りに（して）',
      explanation: '表示以某事件为起点，之后同类事情接连展开。',
      usage: '书面报道、演讲介绍一系列活动的起点。',
      example: '東京公演を皮切りに、全国ツアーが始まった。', example_translation: '以东京公演为开端，全国巡演开始了。'
    },
    {
      id: 'ni-soku-shite', name: '～に即して', patterns: ['に即して', 'にそくして'], priority: 74, level: 'N1',
      category: '书面语表达', meaning: '依照……；按照……', formation: '名词 + に即して / に即した + 名词',
      explanation: '表示以某规范、事实为依据来进行动作。',
      usage: '正式文体中说明依据法律、现实情况。',
      example: '現実に即して計画を立て直す必要がある。', example_translation: '有必要依照现实重新制定计划。'
    },
    {
      id: 'ga-hayai-ka', name: '～が早いか', patterns: ['が早いか', 'がはやいか'], priority: 74, level: 'N1',
      category: '书面语表达', meaning: '刚……就……', formation: '动词た形 / 辞书形 + が早いか',
      explanation: '表示前项动作刚一发生，后项几乎同时发生。',
      usage: '书面叙述瞬间相继发生的动作。',
      example: 'ベルが鳴るが早いか、学生たちは教室を飛び出した。', example_translation: '铃刚一响，学生们就冲出了教室。'
    },
    {
      id: 'zu-niwa-okanai', name: '～ずにはおかない', patterns: ['ずにはおかない', 'ずには済まない'], priority: 74, level: 'N1',
      category: '书面语表达', meaning: '必定会……；不能不……', formation: '动词ない形去ない + ずにはおかない',
      explanation: '表示某种强烈作用必然引起某结果，或情感上无法抑制。',
      usage: '书面语中强调必然性。',
      example: 'その映画は見る者を感動させずにはおかない。', example_translation: '那部电影必定让观众感动。',
      common_errors: ['する 接续特殊：×しずにはおかない → ○せずにはおかない']
    }
  ];

  var BY_ID = {};
  GRAMMAR.forEach(function (g) { BY_ID[g.id] = g; });

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* 校验并修复外部/自动生成的结构化语法；重叠时保留更长、更具体的结构 */
  function normalize(sentence, list) {
    var text = String(sentence || '');
    var len = text.length;
    var clean = [];

    (list || []).forEach(function (raw) {
      if (!raw) return;
      var item = Object.assign({}, BY_ID[raw.grammar_id] || {}, raw);
      var start = Number(item.start);
      var end = Number(item.end);
      if (!isFinite(start) || !isFinite(end) || start < 0 || end <= start || end > len) {
        var surface = item.surface || item.pattern || '';
        var at = surface ? text.indexOf(surface) : -1;
        if (at < 0) return;
        start = at;
        end = at + surface.length;
      }
      var surfaceText = text.slice(start, end);
      if (!surfaceText) return;
      if (!item.grammar_id) item.grammar_id = 'g-' + start + '-' + end;
      item.start = start;
      item.end = end;
      item.surface = surfaceText;
      item.grammar_name = item.grammar_name || item.name || surfaceText;
      item.meaning = item.meaning || '';
      item.formation = item.formation || '';
      item.explanation = item.explanation || '';
      item.jlpt_level = item.jlpt_level || item.level || '';
      item.context_usage = item.context_usage ||
        ('本句中「' + text.slice(Math.max(0, start - 8), Math.min(len, end + 8)) + '」表示：' + item.meaning);
      item.priority = item.priority || 10;
      clean.push(item);
    });

    clean.sort(function (a, b) {
      return (b.priority - a.priority) || ((b.end - b.start) - (a.end - a.start)) || (a.start - b.start);
    });

    var chosen = [];
    clean.forEach(function (g) {
      var overlap = chosen.some(function (o) { return g.start < o.end && o.start < g.end; });
      if (!overlap) chosen.push(g);
    });
    chosen.sort(function (a, b) { return a.start - b.start; });
    return chosen.slice(0, 6);
  }

  /* 本地语法标注：按语法库中的固定形式定位，不是运行时随意猜测 */
  function annotate(sentence) {
    var text = String(sentence || '');
    if (!text) return [];
    var found = [];
    GRAMMAR.forEach(function (g) {
      g.patterns.forEach(function (p) {
        var from = 0, at;
        while ((at = text.indexOf(p, from)) >= 0) {
          found.push({
            grammar_id: g.id,
            start: at,
            end: at + p.length,
            surface: p,
            name: g.name,
            meaning: g.meaning,
            formation: g.formation,
            explanation: g.explanation,
            usage: g.usage,
            context_usage: '本句中「' + text.slice(Math.max(0, at - 8), Math.min(text.length, at + p.length + 8)) + '」表示：' + g.meaning,
            example: g.example,
            example_translation: g.example_translation,
            level: g.level,
            priority: g.priority
          });
          from = at + p.length;
        }
      });
    });
    var seen = {};
    found = found.filter(function (g) {
      if (seen[g.grammar_id]) return false;
      seen[g.grammar_id] = 1;
      return true;
    });
    return normalize(text, found);
  }

  W.GrammarJa = {
    bank: GRAMMAR,
    byId: BY_ID,
    annotate: annotate,
    normalize: normalize
  };
})(window.WF = window.WF || {});
