/* TAPIN 知识库 · 英语语法知识点（编辑整理）
 * 只收录结构清晰、可在真实素材中定位的形式；pattern 命中后才会抽出入库。
 * 说明为 TAPIN 编辑整理，不冒充权威教材结论。
 */
(function (W) {
  'use strict';

  W.KB_GRAMMAR_EN = [
    {
      id: 'en-used-to', name: 'used to + 动词原形', level: 'B1',
      patterns: ['used to ', 'didn\'t use to ', 'did not use to '],
      meaning: '过去常常……（现在已不这样）', formation: '主语 + used to + 动词原形',
      explanation: '表示过去反复发生的习惯或过去的状态，隐含与现在对照。',
      usage: '否定为 didn\'t use to，疑问为 Did you use to…?',
      pitfall: '不要与 be used to doing（习惯于）混淆。',
      example: 'I used to walk to school when I was a child.'
    },
    {
      id: 'en-be-going-to', name: 'be going to', level: 'A2',
      patterns: ['am going to ', 'is going to ', 'are going to ', 'was going to ', 'were going to '],
      meaning: '打算……；即将……', formation: 'be + going to + 动词原形',
      explanation: '表示已决定的打算，或根据现有迹象做出的预测。',
      usage: '口语中常用于计划；正式书面计划也可用 will。',
      pitfall: 'be going to 后接动词原形，不能接 to do 以外的形式。',
      example: 'We are going to visit the museum tomorrow.'
    },
    {
      id: 'en-in-order-to', name: 'in order to', level: 'B1',
      patterns: ['in order to '],
      meaning: '为了……', formation: 'in order to + 动词原形',
      explanation: '表达目的，比 to do 更正式、目的更明确。',
      usage: '否定形式为 in order not to do。',
      pitfall: 'in order to 后不能接名词；接名词要用 for。',
      example: 'She got up early in order to catch the first train.'
    },
    {
      id: 'en-although', name: 'although / though', level: 'B1',
      patterns: ['although ', 'though '],
      meaning: '虽然；尽管', formation: 'although + 从句，主句不用 but',
      explanation: '引导让步状语从句，表示与主句预期相反的情况。',
      usage: '书面语多用 although；though 更口语，可置于句末。',
      pitfall: 'although 与 but 不能同时使用。',
      example: 'Although it was raining, they continued the game.'
    },
    {
      id: 'en-despite', name: 'despite / in spite of', level: 'B2',
      patterns: ['despite ', 'in spite of '],
      meaning: '尽管……', formation: 'despite / in spite of + 名词或动名词',
      explanation: '表示让步，后接名词性成分而不是完整从句。',
      usage: 'despite 更正式；in spite of 语气更强。',
      pitfall: '不能说 despite of；也不能直接接从句。',
      example: 'Despite the heavy traffic, we arrived on time.'
    },
    {
      id: 'en-not-only-but-also', name: 'not only … but also …', level: 'B2',
      patterns: ['not only ', 'but also '],
      meaning: '不仅……而且……', formation: 'not only + A + but also + B（A、B 结构对称）',
      explanation: '强调两个并列信息，后一项通常是重点。',
      usage: '连接主语时，谓语与 but also 后的主语保持一致。',
      pitfall: 'not only 置于句首时，所在分句需要部分倒装。',
      example: 'She is not only a good teacher but also a talented writer.'
    },
    {
      id: 'en-so-that', name: 'so … that …', level: 'B1',
      patterns: [' so that ', 'so that '],
      meaning: '如此……以至于……', formation: 'so + 形容词/副词 + that + 结果从句',
      explanation: '表示程度导致的结果。',
      usage: 'so that 也可单独表示目的，需要根据语境区分。',
      pitfall: 'so 后接形容词或副词；such 后接名词。',
      example: 'The box was so heavy that nobody could lift it.'
    },
    {
      id: 'en-the-more', name: 'the more … the more …', level: 'B2',
      patterns: ['the more ', 'the less '],
      meaning: '越……越……', formation: 'the + 比较级 + 主语 + 谓语, the + 比较级 + 主语 + 谓语',
      explanation: '表示两个变化同向或反向关联。',
      usage: '前后两个分句都用 the + 比较级开头。',
      pitfall: '不要漏掉两个 the，也不要使用最高级。',
      example: 'The more you practice, the more confident you become.'
    },
    {
      id: 'en-would-rather', name: 'would rather', level: 'B2',
      patterns: ['would rather '],
      meaning: '宁愿……', formation: 'would rather + 动词原形（than + 动词原形）',
      explanation: '表达偏好，常与 than 构成对比。',
      usage: 'would rather 后接从句时用过去式表示虚拟。',
      pitfall: 'would rather 后不能直接接 to do。',
      example: 'I would rather stay at home than go out tonight.'
    },
    {
      id: 'en-have-to', name: 'have to / must', level: 'A2',
      patterns: ['have to ', 'has to ', 'had to ', 'must '],
      meaning: '必须；不得不', formation: 'have to + 动词原形；must + 动词原形',
      explanation: 'have to 多表示外部要求，must 多表示说话人主观判断。',
      usage: '否定形式含义差异大：don\'t have to 表示“不必”，mustn\'t 表示“禁止”。',
      pitfall: '不要把 mustn\'t 理解为“不必”。',
      example: 'You have to show your passport at the entrance.'
    }
  ];

  var MAP = {};
  W.KB_GRAMMAR_EN.forEach(function (g) { MAP[g.id] = g; });
  W.KB_GRAMMAR_EN_MAP = MAP;
})(window.WF = window.WF || {});
