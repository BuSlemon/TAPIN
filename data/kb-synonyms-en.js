/* TAPIN 近义词辨析库 · 英语（编辑整理）
 * 结构：核心差异一句话 + 场景 + 语域 + 搭配 + 可替换程度 + 对比例句 + 易错提醒 + 辨析题。
 * 例句 origin='editorial' 表示 TAPIN 编辑示例，不是真实语料；学习页会显式标注。
 * 义项对照参考 Open English WordNet / CEFR-J / ECDICT，辨析文字为编辑撰写。
 */
(function (W) {
  'use strict';

  var EN = [
    {
      id: 'en-big-large-great', lang: 'en', head: 'big',
      words: [
        { w: 'big', core: '强调尺寸、体积或程度大，最口语、最通用。', scene: '日常对话、描述具体物体', register: '口语 / 中性',
          collocations: ['a big house', 'a big problem', 'a big difference'], avoid: ['a big amount（不自然，用 a large amount）'] },
        { w: 'large', core: '偏正式，多用于尺寸、数量和规模，常与抽象名词搭配。', scene: '新闻、报告、数据描述', register: '中性偏正式',
          collocations: ['a large amount', 'a large number of', 'a large scale'], avoid: ['a large problem（通常说 a big / serious problem）'] },
        { w: 'great', core: '主要表示程度高、重要性或优秀，不是单纯的尺寸大。', scene: '评价、抽象程度', register: '中性 / 书面',
          collocations: ['a great idea', 'great importance', 'a great deal of'], avoid: ['a great house（会被理解为“很棒的房子”）'] }
      ],
      contrasts: [
        { a: 'big', b: 'large', can: '描述具体物体的尺寸时多数可以互换', cannot: 'large amount / large number 是固定搭配，不能换成 big', reason: 'large 更正式，且受名词搭配限制' },
        { a: 'big', b: 'great', can: '表示“程度大”时有时可以互换（big / great success）', cannot: '修饰具体尺寸时不能互换：a big house ≠ a great house', reason: 'great 的核心是评价或重要性，不是尺寸' }
      ],
      examples: [
        { text: 'They live in a big house near the station.', trans: '他们住在车站附近一栋很大的房子里。', focus: 'big', note: '描述具体尺寸，口语里用 big 最自然。' },
        { text: 'A large amount of data was collected.', trans: '收集了大量数据。', focus: 'large', note: 'amount 的固定搭配用 large。' },
        { text: 'That sounds like a great idea.', trans: '那听起来是个很棒的主意。', focus: 'great', note: 'great 评价“好”，与尺寸无关。' }
      ],
      pitfalls: 'big 与 great 都可能被译成“大”：具体物体尺寸用 big；抽象程度、重要性或评价用 great。',
      level: 'A1-A2',
      quiz: [
        { type: 'collocation', stem: '表示「大量数据」时，下面哪个搭配最自然？',
          options: ['a large amount of data', 'a big amount of data', 'a great amount of data', 'a large number of data'],
          answer: 'a large amount of data', explanation: 'amount 常与 large 搭配；data 在此为不可数，不用 number。' },
        { type: 'scene', stem: '「这栋房子很大」在口语中最自然的是？',
          options: ['a big house', 'a great house', 'a large number house', 'a bigly house'],
          answer: 'a big house', explanation: '具体尺寸用 big；great house 会被理解为“很棒的房子”。' }
      ],
      source: { ids: ['ewn', 'cefrj', 'ecdict'], note: '义项对照参考 OEWN / CEFR-J / ECDICT，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-look-watch-see', lang: 'en', head: 'look',
      words: [
        { w: 'look', core: '主动把视线投向某处，强调“看”的动作，常与 at 连用。', scene: '提醒别人看某个方向或物体', register: '中性 / 口语',
          collocations: ['look at the board', 'look carefully', 'look out of the window'], avoid: ['look TV（必须用 watch TV）'] },
        { w: 'watch', core: '有意识地持续观看动态对象，强调过程。', scene: '电视、比赛、表演、照看孩子', register: '中性',
          collocations: ['watch TV', 'watch a match', 'watch the children'], avoid: ['watch a picture（静态画面用 look at）'] },
        { w: 'see', core: '强调视觉感知的结果“看见”，也可表示“明白”。', scene: '视觉结果、见面、理解', register: '中性',
          collocations: ['see a doctor', 'see the difference', 'see you later'], avoid: ['see TV（看电视用 watch）'] }
      ],
      contrasts: [
        { a: 'watch', b: 'see', can: 'see a film 在美式英语中可表示“看电影”', cannot: 'see TV 不能表示“看电视”，必须 watch TV', reason: 'watch 强调持续观看，see 强调看见的结果' },
        { a: 'look', b: 'watch', can: '都涉及视线，但不能随意互换', cannot: 'Look at the match 只表示看一眼，不表示观看整场', reason: 'look 是瞬间动作，watch 是持续过程' }
      ],
      examples: [
        { text: 'I watched the whole match on TV.', trans: '我在电视上看完了整场比赛。', focus: 'watch', note: '持续观看有过程的比赛。' },
        { text: 'Can you see the mountain from here?', trans: '你从这里能看见那座山吗？', focus: 'see', note: '强调视觉结果。' },
        { text: 'Look at the board, please.', trans: '请看黑板。', focus: 'look', note: '把视线转向某处，用 look at。' }
      ],
      pitfalls: '中文的“看”覆盖了三个词：看电视用 watch，看见用 see，看一眼用 look at。',
      level: 'A1-A2',
      quiz: [
        { type: 'collocation', stem: '「看电视」用哪个动词最自然？',
          options: ['watch', 'see', 'look', 'sight'],
          answer: 'watch', explanation: 'watch TV 是固定搭配；see TV 不表示看电视。' },
        { type: 'scene', stem: '「你能看见那座山吗？」强调视觉结果，用哪个词？',
          options: ['see', 'watch', 'look', 'stare'],
          answer: 'see', explanation: 'see 强调“看见”的结果；watch 强调持续观看。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-say-tell-speak-talk', lang: 'en', head: 'say',
      words: [
        { w: 'say', core: '说出具体内容，后面直接接说话内容，不直接接“人”。', scene: '引述原话、表达观点', register: '中性',
          collocations: ['say hello', 'say something', 'say to me'], avoid: ['say me（应为 tell me）'] },
        { w: 'tell', core: '告诉某人，结构是 tell sb sth；也用于讲故事、讲笑话。', scene: '传递信息、讲故事', register: '中性 / 口语',
          collocations: ['tell me the truth', 'tell a story', 'tell the difference'], avoid: ['tell to me（应为 tell me）'] },
        { w: 'speak', core: '说话、讲某种语言，偏正式；也用于电话。', scene: '语言能力、正式发言、电话', register: '正式 / 中性',
          collocations: ['speak Japanese', 'speak to the manager', 'speak in public'], avoid: ['speak me（应为 speak to me）'] },
        { w: 'talk', core: '交谈，强调双向交流，常与 to / with / about 连用。', scene: '聊天、讨论问题', register: '口语 / 中性',
          collocations: ['talk to a friend', 'talk about the plan', 'talk with the teacher'], avoid: ['talk a language（用 speak a language）'] }
      ],
      contrasts: [
        { a: 'say', b: 'tell', can: '都可以引出说话内容', cannot: 'say me 不成立，必须 tell me', reason: 'tell 必须有一个“被告知的人”作宾语' },
        { a: 'speak', b: 'talk', can: '表示“和某人说话”时都可以', cannot: 'talk a language 不成立；语言能力用 speak', reason: 'talk 强调交流过程，speak 强调发声或语言能力' }
      ],
      examples: [
        { text: 'She said nothing about the meeting.', trans: '她对会议只字未提。', focus: 'say', note: 'say 后直接接说话内容。' },
        { text: 'Please tell me the truth.', trans: '请告诉我真相。', focus: 'tell', note: 'tell sb sth 结构。' },
        { text: 'He speaks three languages.', trans: '他会说三种语言。', focus: 'speak', note: '语言能力用 speak。' },
        { text: 'We need to talk about the schedule.', trans: '我们需要谈谈日程安排。', focus: 'talk', note: '双向讨论用 talk about。' }
      ],
      pitfalls: '最常见的错误是把“告诉我”说成 say me；tell 必须带人作宾语。',
      level: 'A1-B1',
      quiz: [
        { type: 'collocation', stem: '「告诉我真相」用哪个结构？',
          options: ['tell me the truth', 'say me the truth', 'speak me the truth', 'talk me the truth'],
          answer: 'tell me the truth', explanation: 'tell 后接“被告知的人”；say 不能直接接人。' },
        { type: 'scene', stem: '「你会说日语吗？」用哪个动词？',
          options: ['speak', 'say', 'tell', 'talk'],
          answer: 'speak', explanation: '表示“会说某种语言”用 speak。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-make-do', lang: 'en', head: 'make',
      words: [
        { w: 'make', core: '制造、创造出一个结果或产物，常与决定、错误、钱、进步搭配。', scene: '产出、造成结果', register: '中性',
          collocations: ['make a decision', 'make a mistake', 'make progress', 'make money'], avoid: ['make homework（应为 do homework）'] },
        { w: 'do', core: '执行一项动作或任务，强调过程，常与工作、作业、家务搭配。', scene: '日常任务、工作、活动', register: '中性',
          collocations: ['do homework', 'do the dishes', 'do business', 'do exercise'], avoid: ['do a decision（应为 make a decision）'] }
      ],
      contrasts: [
        { a: 'make', b: 'do', can: '少数固定说法可互换，如 make / do a deal', cannot: 'make a decision 与 do homework 都是固定搭配，不能互换', reason: 'make 偏“产出结果”，do 偏“执行过程”' }
      ],
      examples: [
        { text: 'We need to make a decision by Friday.', trans: '我们必须在周五前做出决定。', focus: 'make', note: '决定是“做出来”的结果。' },
        { text: 'I have to do my homework tonight.', trans: '我今晚得做作业。', focus: 'do', note: '作业是执行的任务。' }
      ],
      pitfalls: '不要按中文“做”逐字翻译；make / do 的搭配需要整块记忆。',
      level: 'A2-B1',
      quiz: [
        { type: 'collocation', stem: '下面哪个搭配正确？',
          options: ['make a decision', 'do a decision', 'make a homework', 'do a mistake'],
          answer: 'make a decision', explanation: 'decision 与 make 搭配；homework 与 do 搭配，mistake 与 make 搭配。' },
        { type: 'collocation', stem: '「做作业」用哪个搭配？',
          options: ['do homework', 'make homework', 'do a homework', 'make a homework'],
          answer: 'do homework', explanation: 'homework 是不可数名词，与 do 搭配，不加 a。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-job-work', lang: 'en', head: 'job',
      words: [
        { w: 'job', core: '可数名词，指具体的职位或一项工作任务。', scene: '求职、职位、单项任务', register: '中性 / 口语',
          collocations: ['a new job', 'apply for a job', 'a part-time job'], avoid: ['a lot of job（应为 a lot of work）'] },
        { w: 'work', core: '不可数名词，指工作总量或劳动；也可作动词。', scene: '工作量、职业活动', register: '中性',
          collocations: ['a lot of work', 'work experience', 'go to work'], avoid: ['a work（表示一份工作时用 a job）'] }
      ],
      contrasts: [
        { a: 'job', b: 'work', can: '谈“职业”时都可出现，但句子结构不同', cannot: 'a lot of job 不成立；a work 也不表示一份工作', reason: 'job 可数，work 不可数' }
      ],
      examples: [
        { text: 'She found a new job at a design studio.', trans: '她在一家设计工作室找到了新工作。', focus: 'job', note: '具体职位用可数的 job。' },
        { text: 'I have a lot of work to do today.', trans: '我今天有很多工作要做。', focus: 'work', note: '工作量不可数。' }
      ],
      pitfalls: 'work 表示“作品”时可数（works of art），但表示“工作”时不可数。',
      level: 'A2',
      quiz: [
        { type: 'collocation', stem: '「他找到了一份新工作」用哪个表达？',
          options: ['a new job', 'a new work', 'a new working', 'new job a'],
          answer: 'a new job', explanation: '表示一份具体工作用可数名词 job。' },
        { type: 'collocation', stem: '「我有很多工作要做」用哪个表达？',
          options: ['a lot of work to do', 'a lot of job to do', 'many work to do', 'many works to do'],
          answer: 'a lot of work to do', explanation: 'work 表示工作量时不可数，用 a lot of。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    },
    {
      id: 'en-learn-study', lang: 'en', head: 'learn',
      words: [
        { w: 'learn', core: '学到、学会，强调结果；也用于得知消息。', scene: '掌握技能、获得知识', register: '中性',
          collocations: ['learn to swim', 'learn a language', 'learn from mistakes'], avoid: ['learn for an exam（强调备考过程用 study）'] },
        { w: 'study', core: '学习、研究，强调过程，常用于备考与学术研究。', scene: '复习、备考、研究', register: '中性偏正式',
          collocations: ['study for an exam', 'study history', 'study abroad'], avoid: ['study to swim（学游泳用 learn to swim）'] }
      ],
      contrasts: [
        { a: 'learn', b: 'study', can: '都可以接“学科/语言”作宾语', cannot: 'study to swim 不表示学会游泳；learn for an exam 也不自然', reason: 'learn 重结果，study 重过程' }
      ],
      examples: [
        { text: 'She learned to swim last summer.', trans: '她去年夏天学会了游泳。', focus: 'learn', note: '学会一项技能，强调结果。' },
        { text: 'He is studying for the entrance exam.', trans: '他正在为入学考试复习。', focus: 'study', note: '备考过程用 study for。' }
      ],
      pitfalls: '“学了很多但没学会”描述过程用 study；“终于学会了”用 learn。',
      level: 'A2-B1',
      quiz: [
        { type: 'scene', stem: '「她学会了游泳」用哪个表达？',
          options: ['learned to swim', 'studied to swim', 'studied swimming', 'learned swim'],
          answer: 'learned to swim', explanation: 'learn to do 表示学会做某事；study 强调学习过程。' },
        { type: 'collocation', stem: '「为考试复习」用哪个表达？',
          options: ['studying for the exam', 'learning for the exam', 'studying to the exam', 'learning the exam for'],
          answer: 'studying for the exam', explanation: 'study for an exam 是固定搭配。' }
      ],
      source: { ids: ['ewn', 'cefrj'], note: '义项对照参考 OEWN / CEFR-J，辨析与例句由 TAPIN 编辑整理。' }
    }
  ];

  W.KB_SYNONYMS = (W.KB_SYNONYMS || []).concat(EN);
})(window.WF = window.WF || {});
