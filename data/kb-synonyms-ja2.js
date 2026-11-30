/* TAPIN 近义词辨析库 · 日语（续） */
(function (W) {
  'use strict';

  var JA2 = [
    {
      id: 'ja-aku-akeru', lang: 'ja', head: '開く',
      words: [
        { w: '開く', core: '自动词（あく），门、窗、店等自己打开或处于打开状态。', scene: '门开了、店开门、有空位', register: '中性',
          collocations: ['ドアが開く', '店が開く', '席が開く'], avoid: ['ドアを開く? 可以（他动词读ひらく/あける），但基础阶段先记「が＋開く」'] },
        { w: '開ける', core: '他动词（あける），人为打开门、窗、箱子等。', scene: '开门、开窗、打开包装', register: '中性',
          collocations: ['ドアを開ける', '窓を開ける', '箱を開ける'], avoid: ['ドアが開ける（自动词用「開く」）'] }
      ],
      contrasts: [
        { a: '開く', b: '開ける', can: '描述同一扇门的两种视角', cannot: '「ドアが開ける」不成立；「ドアを開く」在基础用法中也少见', reason: '自动词与他动词：が＋開く，を＋開ける' }
      ],
      examples: [
        { text: '風でドアが開きました。', trans: '门被风吹开了。', focus: '開く', note: '门自己打开，用「が＋開く」。' },
        { text: '暑いので窓を開けました。', trans: '因为热，把窗户打开了。', focus: '開ける', note: '人为打开窗户，用「を＋開ける」。' }
      ],
      pitfalls: '自他动词成对记忆：開く（あく）／開ける（あける）；助词决定用哪个。',
      level: 'N5-N4',
      quiz: [
        { type: 'scene', stem: '「门开了」用哪个表达？',
          options: ['ドアが開いた', 'ドアを開けた', 'ドアが開けた', 'ドアを開かれた'],
          answer: 'ドアが開いた', explanation: '门自己打开，用自动词「開く」和助词「が」。' },
        { type: 'scene', stem: '「打开窗户」用哪个表达？',
          options: ['窓を開ける', '窓が開く', '窓を開けられる', '窓が開ける'],
          answer: '窓を開ける', explanation: '人为打开窗户，用他动词「開ける」和助词「を」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-shimaru-shimeru', lang: 'ja', head: '閉まる',
      words: [
        { w: '閉まる', core: '自动词（しまる），门、店、窗自己关闭。', scene: '门关上、店打烊', register: '中性',
          collocations: ['ドアが閉まる', '店が閉まる', '窓が閉まる'], avoid: ['ドアを閉まる（带宾语用「閉める」）'] },
        { w: '閉める', core: '他动词（しめる），人为关闭门、窗、店等。', scene: '关门、关窗、打烊', register: '中性',
          collocations: ['ドアを閉める', '窓を閉める', '店を閉める'], avoid: ['ドアが閉める（自动词用「閉まる」）'] }
      ],
      contrasts: [
        { a: '閉まる', b: '閉める', can: '描述同一扇门的开合状态', cannot: '「ドアを閉まる」不成立；助词与动词必须匹配', reason: '自动词与他动词的典型对立' }
      ],
      examples: [
        { text: '風でドアが閉まりました。', trans: '门被风吹得关上了。', focus: '閉まる', note: '门自己关上。' },
        { text: '出かける前に窓を閉めてください。', trans: '出门前请把窗户关上。', focus: '閉める', note: '人为关闭，用「を＋閉める」。' }
      ],
      pitfalls: '与「開く／開ける」同一模式：が＋閉まる，を＋閉める。',
      level: 'N5-N4',
      quiz: [
        { type: 'scene', stem: '「店打烊了」用哪个表达？',
          options: ['店が閉まった', '店を閉めた', '店が閉めた', '店を閉まった'],
          answer: '店が閉まった', explanation: '店自己关门/打烊，用自动词「閉まる」。' },
        { type: 'scene', stem: '「请关窗」用哪个表达？',
          options: ['窓を閉めてください', '窓が閉まってください', '窓を閉まってください', '窓が閉めてください'],
          answer: '窓を閉めてください', explanation: '人为关窗用「を＋閉める」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-omou-kangaeru', lang: 'ja', head: '思う',
      words: [
        { w: '思う', core: '主观地觉得、认为，多为当下的感受或判断。', scene: '表达意见、感觉、猜测', register: '中性 / 日常',
          collocations: ['いいと思う', 'そう思う', '～だろうと思う'], avoid: ['じっくり思う（认真思考用「考える」）'] },
        { w: '考える', core: '思考、斟酌，强调有过程的理性思考。', scene: '分析问题、考虑方案', register: '中性偏正式',
          collocations: ['よく考える', '方法を考える', '将来を考える'], avoid: ['彼は来ると思う? 可以；但「考える」更强调判断过程'] }
      ],
      contrasts: [
        { a: '思う', b: '考える', can: '表达“我认为”时两者都能用', cannot: '“认真思考方案”用「考える」；「思う」不强调思考过程', reason: '「思う」偏感性、即时，「考える」偏理性、过程' }
      ],
      examples: [
        { text: 'この案はいいと思います。', trans: '我觉得这个方案不错。', focus: '思う', note: '表达主观判断。' },
        { text: 'もう少しよく考えたほうがいいですよ。', trans: '最好再仔细考虑一下。', focus: '考える', note: '强调思考过程。' }
      ],
      pitfalls: '面试或正式场合说「考えておきます」（我会考虑），比「思っておきます」自然得多。',
      level: 'N4-N3',
      quiz: [
        { type: 'scene', stem: '「我觉得他会来」用哪个词？',
          options: ['思う', '考える', '知る', '分かる'],
          answer: '思う', explanation: '表达主观判断、猜测用「思う」。' },
        { type: 'scene', stem: '「认真考虑这个问题」用哪个词？',
          options: ['考える', '思う', '感じる', '見る'],
          answer: '考える', explanation: '有过程的理性思考用「考える」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-hayai-hayai', lang: 'ja', head: '早い',
      words: [
        { w: '早い', core: '时间上早、提前，或某个时期来得早。', scene: '早起、早到、时间尚早', register: '中性',
          collocations: ['朝が早い', '早く起きる', 'まだ早い'], avoid: ['走るのが早い? 速度用「速い」'] },
        { w: '速い', core: '速度、动作快。', scene: '跑得快、车速、网速', register: '中性',
          collocations: ['足が速い', '速く走る', '回転が速い'], avoid: ['朝が速い（时间早用「早い」）'] }
      ],
      contrasts: [
        { a: '早い', b: '速い', can: '读音相同，都读「はやい」', cannot: '时间早只能用「早い」；速度只能用「速い」', reason: '汉字区分时间与速度' }
      ],
      examples: [
        { text: '今日はいつもより早く起きました。', trans: '今天比平时起得早。', focus: '早い', note: '时间提前用「早い」。' },
        { text: '彼は走るのがとても速いです。', trans: '他跑得非常快。', focus: '速い', note: '速度用「速い」。' }
      ],
      pitfalls: '「早い」看时间，「速い」看速度；“网速快”也用「速い」。',
      level: 'N5-N4',
      quiz: [
        { type: 'scene', stem: '「今天起得很早」用哪个词？',
          options: ['早い', '速い', '遠い', '強い'],
          answer: '早い', explanation: '时间上早用「早い」。' },
        { type: 'scene', stem: '「他跑得快」用哪个词？',
          options: ['速い', '早い', '近い', '高い'],
          answer: '速い', explanation: '速度用「速い」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-sumimasen-gomennasai', lang: 'ja', head: 'すみません',
      words: [
        { w: 'すみません', core: '礼貌的万能表达：道歉、搭话、道谢都可用，适合陌生人或上级。', scene: '电车、店铺、职场', register: '礼貌 / 中性',
          collocations: ['すみません、通してください', '遅れてすみません', 'どうもすみません'], avoid: ['对亲密朋友频繁使用会显得有距离'] },
        { w: 'ごめんなさい', core: '直接的道歉，多用于家人、朋友、孩子之间。', scene: '亲密关系中的道歉', register: '口语 / 亲近',
          collocations: ['ごめんなさい、許して', '遅れてごめん', '本当にごめんなさい'], avoid: ['对上司说「ごめんなさい」会显得不够正式'] }
      ],
      contrasts: [
        { a: 'すみません', b: 'ごめんなさい', can: '都可以表示道歉', cannot: '在商务场合对客户道歉，优先「申し訳ありません」而非「ごめんなさい」', reason: '「すみません」更礼貌、用途更广；「ごめんなさい」更亲近、直接' }
      ],
      examples: [
        { text: 'すみません、少し通してください。', trans: '不好意思，请让我过一下。', focus: 'すみません', note: '搭话、请求时也用「すみません」。' },
        { text: '約束に遅れてごめんなさい。', trans: '约会迟到了，对不起。', focus: 'ごめんなさい', note: '对亲近的人直接道歉。' }
      ],
      pitfalls: '「すみません」不只是道歉，还能用于叫住店员、表达感谢；「ごめんなさい」主要用于道歉。',
      level: 'N5-N4',
      quiz: [
        { type: 'scene', stem: '在电车上不小心踩到陌生人的脚，最合适的道歉是？',
          options: ['すみません', 'ごめんなさい', 'どうも', 'お疲れ様'],
          answer: 'すみません', explanation: '对陌生人或正式场合用「すみません」更得体。' },
        { type: 'scene', stem: '对好朋友随口道歉，最自然的是？',
          options: ['ごめん', 'すみません', '申し訳ありません', '失礼いたします'],
          answer: 'ごめん', explanation: '亲密关系中的随口道歉用「ごめん／ごめんなさい」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-arigatou-doumo', lang: 'ja', head: 'ありがとう',
      words: [
        { w: 'ありがとう', core: '通用感谢，礼貌形为「ありがとうございます」。', scene: '日常感谢、正式感谢', register: '口语 / 礼貌',
          collocations: ['ありがとうございます', '本当にありがとう', '手伝ってくれてありがとう'], avoid: ['对上级只说「ありがとう」略显随意'] },
        { w: 'どうも', core: '简短随意，可表示谢谢、打招呼或含糊回应，含义依赖语境。', scene: '同事、熟人之间的随口回应', register: '口语 / 随意',
          collocations: ['どうもありがとう', 'どうもすみません', 'どうも'], avoid: ['正式感谢只用「どうも」会显得含糊'] }
      ],
      contrasts: [
        { a: 'ありがとう', b: 'どうも', can: '「どうもありがとう」可以连用，语气更随意', cannot: '正式场合单独说「どうも」不够明确', reason: '「ありがとう」语义明确；「どうも」是多用途的省略表达' }
      ],
      examples: [
        { text: '手伝ってくれてありがとうございます。', trans: '谢谢你帮我。', focus: 'ありがとう', note: '礼貌形用于正式感谢。' },
        { text: 'コーヒー、どうも。', trans: '咖啡，谢啦。', focus: 'どうも', note: '熟人之间简短道谢。' }
      ],
      pitfalls: '「どうも」可以表示谢谢，也可以表示“你好”“对不起”，听者需要靠语境判断。',
      level: 'N5-N4',
      quiz: [
        { type: 'scene', stem: '对老师表达感谢，最合适的是？',
          options: ['ありがとうございます', 'どうも', 'ごめんなさい', 'お世話様'],
          answer: 'ありがとうございます', explanation: '正式、礼貌的感谢用「ありがとうございます」。' },
        { type: 'scene', stem: '同事顺手帮你带了咖啡，随口道谢最自然的是？',
          options: ['どうも', 'ありがとうございます', '申し訳ありません', 'かしこまりました'],
          answer: 'どうも', explanation: '熟人之间的随口道谢可以用「どうも」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'ja-ookii-ookina', lang: 'ja', head: '大きい',
      words: [
        { w: '大きい', core: '形容词，可作谓语和定语，客观描述大小或程度。', scene: '尺寸、数量、程度', register: '中性',
          collocations: ['大きい荷物', '家が大きい', '大きい声'], avoid: ['大きいな問題（应为「大きな問題」）'] },
        { w: '大きな', core: '连体词，只能修饰名词，语感偏书面或带感情色彩。', scene: '书面表达、抽象问题', register: '书面 / 带感情',
          collocations: ['大きな問題', '大きな影響', '大きな夢'], avoid: ['この荷物は大きなです（不能作谓语）'] }
      ],
      contrasts: [
        { a: '大きい', b: '大きな', can: '修饰具体名词时多数可以互换', cannot: '「大きな」不能作谓语，也不能接「です」；「大きいな」不成立', reason: '「大きな」是连体词，只能放在名词前' }
      ],
      examples: [
        { text: 'この箱は思ったより大きいです。', trans: '这个箱子比想象的大。', focus: '大きい', note: '作谓语用「大きい」。' },
        { text: 'これは大きな問題です。', trans: '这是一个大问题。', focus: '大きな', note: '修饰名词、带书面语感。' }
      ],
      pitfalls: '「大きな」只能修饰名词，且不能说「大きなです」；需要作谓语时用「大きいです」。',
      level: 'N4-N3',
      quiz: [
        { type: 'collocation', stem: '下面哪个用法正确？',
          options: ['大きな夢', '夢が大きな', '大きなです', '大きなが夢'],
          answer: '大きな夢', explanation: '「大きな」是连体词，只能放在名词前作定语。' },
        { type: 'scene', stem: '「这个箱子很大」用哪个表达？',
          options: ['この箱は大きいです', 'この箱は大きなです', 'この箱は大きながです', 'この箱は大きなだ'],
          answer: 'この箱は大きいです', explanation: '作谓语时用形容词「大きい」。' }
      ],
      source: { ids: ['jmdict'], note: '义项对照参考 JMdict，辨析与例句由 TAPIN 编辑整理。' }
    }
  ];

  W.KB_SYNONYMS = (W.KB_SYNONYMS || []).concat(JA2);
})(window.WF = window.WF || {});
