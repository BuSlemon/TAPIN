/* TAPIN 辞书定义
 * 四套词库严格分离：日语通用（JLPT）/ 日语专题 / 英语通用（CEFR）/ 英语考试。
 * 真实词库由 tools/import/build_corpus.py 与 build_exam_topics.py 生成
 * （data/corpus-ja.js / corpus-en.js / corpus-index.js）。
 * 一个单词可以属于多个辞书，但共享唯一 word_id 与同一份用户学习进度；
 * 分类索引不会重复计入全局词条总数。
 */
(function (W) {
  'use strict';

  var JA_SRC = 'JMdict 3.6.2 (EDRDG) + Yomitan JLPT Vocabulary';
  var JA_LIC = 'CC BY-SA 4.0';
  var EN_SRC = 'CEFR-J / English Vocabulary Profile + ECDICT + Open English WordNet 2025';
  var EN_LIC = 'CC BY-SA 4.0 (CEFR-J) / MIT (ECDICT) / WordNet License';
  var JM = 'JMdict 3.6.2';
  var JML = 'CC BY-SA 4.0 (JMdict / EDRDG)';
  var ECD = 'ECDICT 1.0.28 考试标签（skywind3000/ECDICT）';
  var ECD_LIC = 'MIT (ECDICT)';
  var TEM_SRC = 'KyleBing/english-vocabulary 专四专八词表';
  var TEM_LIC = 'BSD-3-Clause';

  function topic(id, name, desc, rule) {
    return {
      id: id, name: name, lang: 'ja', level: '专题', kind: '专题', desc: desc,
      version: JM, source: rule, license: JML
    };
  }
  function exam(id, name, level, desc) {
    return {
      id: id, name: name, lang: 'en', level: level, kind: '考试', desc: desc,
      version: 'ECDICT 1.0.28', source: ECD, license: ECD_LIC
    };
  }

  var DICTS = [
    /* ------------------------ 日语通用（JLPT） ------------------------ */
    { id: 'jlpt-n5', name: 'JLPT N5 基础', lang: 'ja', level: 'N5', kind: '分级', desc: '日语入门必备：日常动作、基础名词与形容词。', version: 'JMdict 3.6.2', source: JA_SRC, license: JA_LIC },
    { id: 'jlpt-n4', name: 'JLPT N4 进阶', lang: 'ja', level: 'N4', kind: '分级', desc: '日常生活常用的动词与抽象名词。', version: 'JMdict 3.6.2', source: JA_SRC, license: JA_LIC },
    { id: 'jlpt-n3', name: 'JLPT N3 中级', lang: 'ja', level: 'N3', kind: '分级', desc: '新闻与职场中常见的表达。', version: 'JMdict 3.6.2', source: JA_SRC, license: JA_LIC },
    { id: 'jlpt-n2', name: 'JLPT N2 中高级', lang: 'ja', level: 'N2', kind: '分级', desc: '书面语与商务场景高频词。', version: 'JMdict 3.6.2', source: JA_SRC, license: JA_LIC },
    { id: 'jlpt-n1', name: 'JLPT N1 高级', lang: 'ja', level: 'N1', kind: '分级', desc: '难读汉字词与正式书面表达。', version: 'JMdict 3.6.2', source: JA_SRC, license: JA_LIC },
    { id: 'ja-unrated', name: '日语未分级', lang: 'ja', level: '未分级', kind: '未分级', desc: 'JMdict common 词条中无法追溯 JLPT 等级的部分，按词频标记排序。', version: 'JMdict 3.6.2', source: 'JMdict common（未匹配 JLPT 等级）', license: JA_LIC },

    /* ------------------------ 日语专题（10 类） ------------------------ */
    topic('ja-biz', '商务日语', '会议、财务、合约与公司运营场景词汇（JMdict 商务/经济/金融标签）。', 'JMdict field ∈ {bus, econ, finc, stockm}（EDRDG）'),
    topic('ja-trade', '外贸日语', '贸易、通关、结算、订单与单证场景词汇（词头关键词 + 英文释义派生）。', 'JMdict 词头关键词与英文释义派生（派生规则，非官方考纲）'),
    topic('ja-travel', '旅游日语', '旅行、观光、住宿与景点场景词汇（词头关键词派生）。', 'JMdict 词头关键词派生'),
    topic('ja-food', '餐饮服务', '食材、料理、点单与后厨服务词汇（JMdict food 标签 + 关键词）。', 'JMdict field=food 或词头关键词'),
    topic('ja-work', '职场日语', '求职、会议、汇报与人事关系词汇（词头关键词派生）。', 'JMdict 词头关键词派生'),
    topic('ja-daily', '日常会话', '口语与亲近语体词汇，覆盖日常寒暄与生活对话。', 'JMdict misc ∈ {col, fam}（口语/亲近语体）'),
    topic('ja-shop', '购物与生活', '购物、店铺、结算与退换货场景词汇（词头关键词派生）。', 'JMdict 词头关键词派生'),
    topic('ja-transit', '交通与出行', '铁路、航空、道路与城市出行词汇（JMdict field + 关键词）。', 'JMdict field ∈ {rail, aviat, motor} 或词头关键词'),
    topic('ja-it', 'IT 与计算机', '计算机、互联网与通信技术词汇（JMdict 专业领域标签）。', 'JMdict field ∈ {comp, internet, telec}（EDRDG）'),
    topic('ja-acad', '学术与专业表达', '语言、数理、生化、法律等学术领域词汇（JMdict 学科标签）。', 'JMdict field ∈ {ling, math, physics, chem, biol, phil, stat, geol, astron, law}（EDRDG）'),

    /* ------------------------ 英语通用（CEFR） ------------------------ */
    { id: 'cefr-a1', name: 'CEFR A1 入门', lang: 'en', level: 'A1', kind: '分级', desc: '最基础的日常词汇。', version: 'CEFR-J 1.0', source: EN_SRC, license: EN_LIC },
    { id: 'cefr-a2', name: 'CEFR A2 基础', lang: 'en', level: 'A2', kind: '分级', desc: '基础生活场景用词。', version: 'CEFR-J 1.0', source: EN_SRC, license: EN_LIC },
    { id: 'cefr-b1', name: 'CEFR B1 进阶', lang: 'en', level: 'B1', kind: '分级', desc: '学习与工作中的常用表达。', version: 'CEFR-J 1.0', source: EN_SRC, license: EN_LIC },
    { id: 'cefr-b2', name: 'CEFR B2 中高级', lang: 'en', level: 'B2', kind: '分级', desc: '学术与职场常见抽象词。', version: 'CEFR-J 1.0', source: EN_SRC, license: EN_LIC },
    { id: 'cefr-c1', name: 'CEFR C1 高级', lang: 'en', level: 'C1', kind: '分级', desc: '正式写作与高阶阅读词汇。', version: 'Octanove 1.0', source: 'Octanove Vocabulary Profile C1/C2 (OLP / CEFR-J)', license: 'CEFR-J 条款（再分发需确认）' },
    { id: 'cefr-c2', name: 'CEFR C2 精通', lang: 'en', level: 'C2', kind: '分级', desc: '低频但高价值的书面词汇。', version: 'Octanove 1.0', source: 'Octanove Vocabulary Profile C1/C2 (OLP / CEFR-J)', license: 'CEFR-J 条款（再分发需确认）' },
    { id: 'en-unrated', name: '英语未分级', lang: 'en', level: '未分级', kind: '未分级', desc: 'ECDICT 高频词中无法匹配 CEFR 等级的部分。', version: 'ECDICT 1.0.28', source: 'ECDICT 高频词（未匹配 CEFR 等级）', license: 'MIT' },

    /* ------------------------ 英语考试（8 类） ------------------------ */
    exam('gk', '高考英语', '高考', '高考英语参考词表（ECDICT 考试标签 gk，独立于 CEFR，非官方考纲）。'),
    exam('cet4', 'CET-4 四级', 'CET-4', '大学英语四级参考词表（ECDICT 考试标签 cet4，独立于 CEFR）。'),
    exam('cet6', 'CET-6 六级', 'CET-6', '大学英语六级参考词表（ECDICT 考试标签 cet6，独立于 CEFR）。'),
    { id: 'tem4', name: 'TEM-4 专四', lang: 'en', level: 'TEM-4', kind: '考试', desc: '英语专业四级词表（KyleBing 专四，BSD-3-Clause）。', version: 'commit 731240a', source: TEM_SRC, license: TEM_LIC },
    { id: 'tem8', name: 'TEM-8 专八', lang: 'en', level: 'TEM-8', kind: '考试', desc: '英语专业八级词表（KyleBing 专八，BSD-3-Clause）。', version: 'commit 731240a', source: TEM_SRC, license: TEM_LIC },
    exam('ky', '考研英语', '考研', '考研英语参考词表（ECDICT 考试标签 ky，独立于 CEFR）。'),
    exam('ielts', 'IELTS 雅思', 'IELTS', '雅思参考词表（ECDICT 考试标签 ielts，非官方词表）。'),
    exam('toefl', 'TOEFL 托福', 'TOEFL', '托福参考词表（ECDICT 考试标签 toefl，非官方词表）。'),

    /* ------------------------ 知识库专题（动态增长） ------------------------ */
    { id: 'kb-ja', name: '日语知识库新词', lang: 'ja', level: '专题', kind: '专题', desc: '从开放语料提取并通过校验的日语新词，随知识库更新增长。', version: '动态', source: 'TAPIN 知识库（来源与授权随条目记录）', license: '随来源条目' },
    { id: 'kb-en', name: '英语知识库新词', lang: 'en', level: '专题', kind: '专题', desc: '从开放语料提取并通过校验的英语新词，随知识库更新增长。', version: '动态', source: 'TAPIN 知识库（来源与授权随条目记录）', license: '随来源条目' }
  ];

  var LEVEL_ORDER = {
    ja: ['N5', 'N4', 'N3', 'N2', 'N1'],
    en: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
  };

  W.DICTS = DICTS;
  W.LEVEL_ORDER = LEVEL_ORDER;
})(window.WF = window.WF || {});
