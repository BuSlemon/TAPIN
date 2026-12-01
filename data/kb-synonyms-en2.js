/* TAPIN 近义词辨析库 · 英语（续）
 * 与 kb-synonyms-en.js 同一结构；例句 origin 默认编辑示例，非真实语料。
 */
(function (W) {
  'use strict';

  var EN2 = [
    {
      id: 'en-hear-listen', lang: 'en', head: 'hear',
      words: [
        { w: 'hear', core: '听见，强调声音进入耳朵的结果，往往不是主动行为。', scene: '无意听到、听觉能力', register: '中性',
          collocations: ['hear a noise', 'hear from you', 'hear the news'], avoid: ['hear to music（应为 listen to music）'] },
        { w: 'listen', core: '有意识地听，强调动作，必须与 to 连用才能接宾语。', scene: '听音乐、听人说话、认真倾听', register: '中性',
          collocations: ['listen to music', 'listen carefully', 'listen to me'], avoid: ['listen music（缺少 to）'] }
      ],
      contrasts: [
        { a: 'hear', b: 'listen', can: '描述听觉事件时都可出现，但关注点不同', cannot: 'listen 必须接 to 才能带宾语；hear 强调结果', reason: 'hear 是感知结果，listen 是主动动作' }
      ],
      examples: [
        { text: 'I heard a strange noise outside.', trans: '我听见外面有奇怪的声音。', focus: 'hear', note: '无意听到，强调结果。' },
        { text: 'She listens to music every morning.', trans: '她每天早上听音乐。', focus: 'listen', note: '主动听，用 listen to。' }
      ],
      pitfalls: 'listen 后面漏掉 to 是最常见的错误；hear 不能表示“认真听”。',
      level: 'A1-A2',
      quiz: [
        { type: 'scene', stem: '「我刚听见一个奇怪的声音」用哪个词？',
          options: ['heard', 'listened', 'listened to', 'hear to'],
          answer: 'heard', explanation: '无意听见声音用 hear，强调结果。' },
        { type: 'collocation', stem: '「我正在听音乐」用哪个表达？',
          options: ['listening to music', 'hearing music', 'listening music', 'hearing to music'],
          answer: 'listening to music', explanation: '主动听音乐用 listen to music。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-small-little', lang: 'en', head: 'small',
      words: [
        { w: 'small', core: '客观描述尺寸或数量小，可作定语和表语。', scene: '尺寸、数量、规模', register: '中性',
          collocations: ['a small town', 'a small amount', 'small changes'], avoid: ['small time（表示“几乎没时间”用 little time）'] },
        { w: 'little', core: '小而常带感情色彩；与不可数名词连用还可表示“几乎没有”。', scene: '带感情的小、少量', register: '中性偏主观',
          collocations: ['a little girl', 'little time', 'a little water'], avoid: ['a little friends（friends 可数，用 few）'] }
      ],
      contrasts: [
        { a: 'small', b: 'little', can: '修饰具体名词表示“小”时常常可以互换', cannot: '表示“几乎没有时间”只能用 little time；little 不能直接修饰可数复数', reason: 'little 既可表主观小，也可表否定数量' }
      ],
      examples: [
        { text: 'They moved to a small town in the north.', trans: '他们搬到了北方的一个小镇。', focus: 'small', note: '客观描述规模。' },
        { text: 'We have very little time left.', trans: '我们剩下的时间不多了。', focus: 'little', note: 'little + 不可数名词表示“几乎没有”。' }
      ],
      pitfalls: 'a little 是“有一点”，little 是“几乎没有”；肯定与否定含义相反。',
      level: 'A2',
      quiz: [
        { type: 'scene', stem: '「几乎没有时间了」用哪个表达？',
          options: ['little time', 'small time', 'few time', 'a little time'],
          answer: 'little time', explanation: 'time 不可数，little 表示“几乎没有”；a little 表示“有一点”。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-high-tall', lang: 'en', head: 'high',
      words: [
        { w: 'high', core: '高度、水平或程度高，可修饰价格、温度、海拔等抽象量。', scene: '价格、温度、水平、建筑高度', register: '中性',
          collocations: ['a high price', 'high temperature', 'high school'], avoid: ['a high man（人高用 tall）'] },
        { w: 'tall', core: '用于人、树、建筑等细长物体的高度。', scene: '人的身高、树和楼的高度', register: '中性',
          collocations: ['a tall man', 'a tall tree', 'a tall building'], avoid: ['a tall price（价格高用 high）'] }
      ],
      contrasts: [
        { a: 'high', b: 'tall', can: '描述建筑物的高度时 high / tall 都可用', cannot: '人的身高只能用 tall；价格、温度只能用 high', reason: 'tall 侧重从底到顶的细长高度，high 侧重离地高度或抽象程度' }
      ],
      examples: [
        { text: 'He is the tallest player on the team.', trans: '他是队里最高的球员。', focus: 'tall', note: '人的身高用 tall。' },
        { text: 'The hotel charges a high price in summer.', trans: '这家酒店夏天收费很高。', focus: 'high', note: '价格高用 high。' }
      ],
      pitfalls: '中文的“高”对应 high / tall 两个词：人、树用 tall，价格、温度、水平用 high。',
      level: 'A2',
      quiz: [
        { type: 'scene', stem: '「他很高」用哪个词？',
          options: ['tall', 'high', 'highly', 'height'],
          answer: 'tall', explanation: '人的身高用 tall。' },
        { type: 'collocation', stem: '「高价」用哪个表达？',
          options: ['a high price', 'a tall price', 'a highly price', 'a height price'],
          answer: 'a high price', explanation: '价格、温度、水平用 high。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-chance-opportunity', lang: 'en', head: 'chance',
      words: [
        { w: 'chance', core: '口语常用，表示机会，也可表示可能性或偶然。', scene: '日常机会、可能性、偶然', register: '口语 / 中性',
          collocations: ['a chance to try', 'by chance', 'a good chance of success'], avoid: ['by opportunity（不表示偶然）'] },
        { w: 'opportunity', core: '较正式，多指有利的时机或发展机会。', scene: '职业、教育、正式场合', register: '中性偏正式',
          collocations: ['a job opportunity', 'an opportunity to learn', 'equal opportunities'], avoid: ['by opportunity（无此搭配）'] }
      ],
      contrasts: [
        { a: 'chance', b: 'opportunity', can: '表示“有机会做某事”时多数可互换', cannot: 'by chance（偶然）不能换成 by opportunity', reason: 'chance 还包含“偶然、可能性”，opportunity 只表示有利时机' }
      ],
      examples: [
        { text: 'I met her by chance at the station.', trans: '我在车站偶然遇见了她。', focus: 'chance', note: 'by chance 表示偶然。' },
        { text: 'This job is a great opportunity for young designers.', trans: '这份工作对年轻设计师来说是个很好的机会。', focus: 'opportunity', note: '正式的发展机会用 opportunity。' }
      ],
      pitfalls: '“偶然”只能用 by chance；正式文本里的“机会”多用 opportunity。',
      level: 'B1-B2',
      quiz: [
        { type: 'collocation', stem: '「偶然遇见」用哪个表达？',
          options: ['by chance', 'by opportunity', 'on chance', 'in chance'],
          answer: 'by chance', explanation: 'by chance 是固定搭配，表示偶然。' },
        { type: 'scene', stem: '「这是一个很好的就业机会」在正式语境中用哪个词？',
          options: ['a good job opportunity', 'a good job chance', 'a good chance of job', 'good opportunity job'],
          answer: 'a good job opportunity', explanation: '正式语境的发展机会用 opportunity。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-affect-effect', lang: 'en', head: 'affect',
      words: [
        { w: 'affect', core: '动词，表示“影响”，通常是中性或负面的作用。', scene: '健康、情绪、结果受影响', register: '中性偏正式',
          collocations: ['affect the result', 'be affected by', 'affect my mood'], avoid: ['have an affect（名词应为 effect）'] },
        { w: 'effect', core: '名词，表示“影响、效果”；作动词时意为“实现、引起”，很正式。', scene: '政策效果、副作用、因果关系', register: '名词中性 / 动词正式',
          collocations: ['have an effect on', 'side effects', 'cause and effect'], avoid: ['effect my mood（表示影响用 affect）'] }
      ],
      contrasts: [
        { a: 'affect', b: 'effect', can: '语义相关，但词性不同，不能直接互换', cannot: 'effect my mood 不成立；have an affect 也不成立', reason: 'affect 是动词，effect 主要是名词' }
      ],
      examples: [
        { text: 'The weather affected my mood.', trans: '天气影响了我的心情。', focus: 'affect', note: '影响某人/某事用动词 affect。' },
        { text: 'The new policy had a big effect on small businesses.', trans: '新政策对小企业产生了很大影响。', focus: 'effect', note: 'have an effect on 是名词搭配。' }
      ],
      pitfalls: 'affect 与 effect 只差一个字母，先判断词性：动词用 affect，名词用 effect。',
      level: 'B2',
      quiz: [
        { type: 'scene', stem: '「天气影响了我的心情」用哪个词？',
          options: ['affected', 'effected', 'effect', 'affect'],
          answer: 'affected', explanation: '这里需要动词“影响”，用 affect 的过去式 affected。' },
        { type: 'collocation', stem: '「这项政策产生了很大影响」用哪个表达？',
          options: ['had a big effect', 'had a big affect', 'made a big affect', 'did a big effect'],
          answer: 'had a big effect', explanation: 'effect 是名词，have an effect on 是固定搭配。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-borrow-lend', lang: 'en', head: 'borrow',
      words: [
        { w: 'borrow', core: '借入，主语是得到东西的一方。', scene: '向别人借东西', register: '中性',
          collocations: ['borrow a book', 'borrow money from a friend', 'borrow your pen'], avoid: ['borrow me your pen（应为 lend me）'] },
        { w: 'lend', core: '借出，主语是给出东西的一方，结构 lend sb sth。', scene: '把东西借给别人、银行放贷', register: '中性',
          collocations: ['lend me a pen', 'lend money to a friend', 'lend support'], avoid: ['lend from（借入用 borrow from）'] }
      ],
      contrasts: [
        { a: 'borrow', b: 'lend', can: '描述同一件事时可以换视角使用', cannot: 'borrow me your pen 不成立；borrow 后不能直接接人', reason: '借入与借出方向相反，句子主语不同' }
      ],
      examples: [
        { text: 'Can I borrow your pen for a minute?', trans: '我能借用一下你的笔吗？', focus: 'borrow', note: '我借入，用 borrow。' },
        { text: 'He lent me his car for the weekend.', trans: '他把车借给我用了一个周末。', focus: 'lend', note: '他借出，用 lend sb sth。' }
      ],
      pitfalls: '中文“借”不区分方向；英语必须判断是借入（borrow）还是借出（lend）。',
      level: 'A2-B1',
      quiz: [
        { type: 'scene', stem: '「我可以借用你的笔吗？」用哪个词？',
          options: ['borrow your pen', 'lend your pen', 'borrow you pen', 'lend to your pen'],
          answer: 'borrow your pen', explanation: '我借入，用 borrow；lend 表示借出。' },
        { type: 'scene', stem: '银行向企业放贷：The bank ___ money to companies.',
          options: ['lends', 'borrows', 'borrows from', 'lends from'],
          answer: 'lends', explanation: '银行把钱借出，用 lend money to sb。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-bring-take', lang: 'en', head: 'bring',
      words: [
        { w: 'bring', core: '带来，方向朝向说话人或目标地点。', scene: '把东西带到说话人所在处', register: '中性',
          collocations: ['bring your laptop', 'bring me the book', 'bring good news'], avoid: ['bring away（带走用 take away）'] },
        { w: 'take', core: '带走，方向离开说话人所在处。', scene: '把东西带到别处', register: '中性',
          collocations: ['take an umbrella', 'take the trash out', 'take it with you'], avoid: ['take me the book（给我带来用 bring）'] }
      ],
      contrasts: [
        { a: 'bring', b: 'take', can: '都表示携带，但方向相反', cannot: '说话人在场时说“带去那边”用 take，不能用 bring', reason: 'bring 朝说话人，take 离开说话人' }
      ],
      examples: [
        { text: 'Please bring the documents to my office.', trans: '请把文件带到我的办公室来。', focus: 'bring', note: '朝说话人所在处带来。' },
        { text: 'Remember to take your umbrella with you.', trans: '记得带上你的伞。', focus: 'take', note: '随身带走，离开当前地点。' }
      ],
      pitfalls: 'bring / take 的方向由说话人位置决定，而不是由“拿”这个动作决定。',
      level: 'A2',
      quiz: [
        { type: 'scene', stem: '「请把书带来给我」用哪个词？',
          options: ['bring the book to me', 'take the book to me', 'bring the book from me', 'take the book for me'],
          answer: 'bring the book to me', explanation: '朝说话人带来用 bring。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-few-little', lang: 'en', head: 'few',
      words: [
        { w: 'few', core: '修饰可数复数，表示“几乎没有”；a few 表示“有一些”。', scene: '可数名词的数量', register: '中性',
          collocations: ['few friends', 'a few minutes', 'very few people'], avoid: ['few water（water 不可数）'] },
        { w: 'little', core: '修饰不可数名词，表示“几乎没有”；a little 表示“有一点”。', scene: '不可数名词的数量', register: '中性',
          collocations: ['little time', 'a little water', 'very little money'], avoid: ['little friends（friends 可数）'] }
      ],
      contrasts: [
        { a: 'few', b: 'little', can: '都表示“几乎没有”或“有一些”，取决于有无 a', cannot: '可数与不可数名词不能混用', reason: 'few 修饰可数复数，little 修饰不可数' }
      ],
      examples: [
        { text: 'Few people came to the meeting.', trans: '几乎没人来开会。', focus: 'few', note: 'few + 可数复数，含否定意味。' },
        { text: 'There is a little water in the bottle.', trans: '瓶子里还有一点水。', focus: 'little', note: 'a little + 不可数，表示肯定。' }
      ],
      pitfalls: '有无 a 含义相反：few 几乎没有，a few 有一些；little 几乎没有，a little 有一点。',
      level: 'A2-B1',
      quiz: [
        { type: 'scene', stem: '「几乎没有朋友」用哪个表达？',
          options: ['few friends', 'little friends', 'a few friends', 'few friend'],
          answer: 'few friends', explanation: 'friends 可数复数，用 few 表示“几乎没有”。' },
        { type: 'scene', stem: '「有一点水」用哪个表达？',
          options: ['a little water', 'a few water', 'little water', 'a little waters'],
          answer: 'a little water', explanation: 'water 不可数，a little 表示“有一点”。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-price-cost', lang: 'en', head: 'price',
      words: [
        { w: 'price', core: '商品或服务的标价，也可引申为代价。', scene: '购物、定价、代价', register: '中性',
          collocations: ['the price of the book', 'a high price', 'pay the price'], avoid: ['the cost of the book? 也可以，但含义偏向成本'] },
        { w: 'cost', core: '成本、费用，强调为获得某物付出的总开销或代价。', scene: '生活成本、企业成本、代价', register: '中性偏正式',
          collocations: ['the cost of living', 'production costs', 'at all costs'], avoid: ['living price（生活成本用 cost of living）'] }
      ],
      contrasts: [
        { a: 'price', b: 'cost', can: '谈商品花费时都可能出现', cannot: 'the cost of living 不能换成 the price of living', reason: 'price 偏售价，cost 偏成本/总开销' }
      ],
      examples: [
        { text: 'The price of the ticket has gone up.', trans: '票价上涨了。', focus: 'price', note: '商品标价用 price。' },
        { text: 'The cost of living in the city is very high.', trans: '这座城市的生活成本很高。', focus: 'cost', note: '生活成本用 cost of living。' }
      ],
      pitfalls: '问“多少钱”用 price；谈“花了多少成本/代价”用 cost。',
      level: 'B1-B2',
      quiz: [
        { type: 'scene', stem: '「生活成本」用哪个表达？',
          options: ['the cost of living', 'the price of living', 'living price', 'cost living'],
          answer: 'the cost of living', explanation: '生活成本是固定表达 the cost of living。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-travel-trip-journey', lang: 'en', head: 'travel',
      words: [
        { w: 'travel', core: '泛指旅行这件事，通常不可数；作动词表示“旅行”。', scene: '泛指旅行、旅行方式', register: '中性',
          collocations: ['travel broadens the mind', 'air travel', 'travel abroad'], avoid: ['a travel（一次旅行为 a trip）'] },
        { w: 'trip', core: '一次具体的往返行程，可数，常指短途。', scene: '出差、短途游玩', register: '中性 / 口语',
          collocations: ['a business trip', 'a three-day trip', 'take a trip'], avoid: ['a business travel（应为 business trip）'] },
        { w: 'journey', core: '较长距离的旅程，可数，偏正式，强调过程。', scene: '长途旅行、旅程叙述', register: '偏正式 / 书面',
          collocations: ['a long journey', 'the journey to Kyoto', 'a train journey'], avoid: ['a journey of three days? 可以，但口语常用 trip'] }
      ],
      contrasts: [
        { a: 'trip', b: 'travel', can: '都可谈旅行，但语法不同', cannot: 'a business travel 不成立；a travel 也不表示一次行程', reason: 'travel 通常不可数，trip 是可数的具体行程' },
        { a: 'trip', b: 'journey', can: '短途行程两者都可能出现', cannot: '口语中的短途出游更常用 trip；journey 强调较长路程', reason: 'journey 更正式、更强调过程' }
      ],
      examples: [
        { text: 'Travel broadens the mind.', trans: '旅行开阔眼界。', focus: 'travel', note: '泛指旅行，不可数。' },
        { text: 'She is on a business trip to Osaka.', trans: '她正在大阪出差。', focus: 'trip', note: '一次具体行程用 trip。' },
        { text: 'The journey to the village took five hours.', trans: '去那个村子的路程花了五个小时。', focus: 'journey', note: '较长路程用 journey。' }
      ],
      pitfalls: '“出差”是 business trip，不是 business travel；泛指旅行时 travel 不可数。',
      level: 'A2-B1',
      quiz: [
        { type: 'collocation', stem: '「出差」用哪个表达？',
          options: ['a business trip', 'a business travel', 'a business journey', 'business trip a'],
          answer: 'a business trip', explanation: '一次具体的出差行程用可数名词 trip。' },
        { type: 'scene', stem: '「旅行开阔眼界」用哪个表达？',
          options: ['Travel broadens the mind.', 'Trip broadens the mind.', 'A travel broadens the mind.', 'Journey broadens the mind.'],
          answer: 'Travel broadens the mind.', explanation: '泛指旅行时 travel 不可数，不加冠词。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    }
  ];

  W.KB_SYNONYMS = (W.KB_SYNONYMS || []).concat(EN2);
})(window.WF = window.WF || {});
