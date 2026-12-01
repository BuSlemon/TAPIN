/* TAPIN 开放式语言知识库 · 来源注册表
 * 只登记项目实际使用或明确允许接入的来源。每个来源独立管理，
 * 记录授权、访问方式、robots 策略与摘录政策，采集失败不会影响其他来源。
 * 注意：本文件不包含任何来源正文；正文只在采集后以受限长度进入本地知识库。
 */
(function (W) {
  'use strict';

  var SOURCES = [
    {
      id: 'jmdict', name: 'JMdict 3.6.2（EDRDG）', short: 'JMdict',
      lang: 'ja', kind: '词典', adapter: 'bundled', corpus: 'ja',
      credibility: 'A', priority: 100,
      url: 'https://www.edrdg.org/jmdict/j_jmdict.html',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      attribution: '© Electronic Dictionary Research and Development Group',
      terms: '允许再分发与改编，需保留署名并以相同方式共享。',
      robots: '本地已授权数据包，不涉及在线抓取。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '项目内置日语词条与例句均来自该数据包，采集时按词条保留出处。'
    },
    {
      id: 'cefrj', name: 'CEFR-J / Octanove 英语分级词表', short: 'CEFR-J',
      lang: 'en', kind: '词典', adapter: 'bundled', corpus: 'en',
      credibility: 'A', priority: 95,
      url: 'https://github.com/openlanguageprofiles/olp-en-cefrj',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      attribution: 'CEFR-J Wordlist / Octanove Open Language Profiles',
      terms: '允许再分发与改编，需署名并以相同方式共享。',
      robots: '本地已授权数据包。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '提供 CEFR 等级与基础释义，作为英语难度的主要依据。'
    },
    {
      id: 'ecdict', name: 'ECDICT 英汉词典', short: 'ECDICT',
      lang: 'en', kind: '词典', adapter: 'bundled', corpus: 'en',
      credibility: 'A', priority: 85,
      url: 'https://github.com/skywind3000/ECDICT',
      license: 'MIT', licenseUrl: 'https://opensource.org/licenses/MIT',
      attribution: '© skywind3000 / ECDICT contributors',
      terms: 'MIT 许可，允许使用与再分发，需保留版权声明。',
      robots: '本地已授权数据包。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '提供中文释义；与 CEFR-J 合并入同一词条，不在知识库中重复建条。'
    },
    {
      id: 'ewn', name: 'Open English WordNet 2025', short: 'OEWN',
      lang: 'en', kind: '词典', adapter: 'bundled', corpus: 'en',
      credibility: 'A', priority: 80,
      url: 'https://github.com/globalwordnet/english-wordnet',
      license: 'WordNet License', licenseUrl: 'https://wordnet.princeton.edu/license-and-commercial-use',
      attribution: '© Princeton WordNet / Open English WordNet contributors',
      terms: '允许自由使用与再分发，需保留版权与许可声明。',
      robots: '本地已授权数据包。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '提供英文释义、同义关系与真实例句，用于知识提取与近义辨析佐证。'
    },
    {
      id: 'tapin-editorial', name: 'TAPIN 编辑整理', short: 'TAPIN 编辑',
      lang: 'both', kind: '编辑资料', adapter: 'editorial',
      credibility: 'B', priority: 70,
      url: '', license: 'TAPIN 原创编辑内容', licenseUrl: '',
      attribution: 'TAPIN 编辑整理（非权威词典结论）',
      terms: '仅限本应用内使用。',
      robots: '不涉及抓取。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '近义辨析、短语与语法说明为编辑撰写，示例若为原创会单独标注，不冒充真实语料。'
    },
    {
      id: 'wikipedia-ja', name: 'Wikipedia 日本語版 API', short: 'Wikipedia JA',
      lang: 'ja', kind: '文章', adapter: 'wikipedia', wikiLang: 'ja',
      credibility: 'B', priority: 60,
      url: 'https://ja.wikipedia.org/', api: 'https://ja.wikipedia.org/w/api.php',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      attribution: 'Wikipedia 日本語版贡献者',
      terms: '通过官方 API 获取摘要，保留条目链接与版本信息。',
      robots: '官方 API 端点；仅使用 action=query 摘要接口，不抓取正文页面。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true, defaultTitles: ['日本語', '東京'],
      note: '用于获取可追溯的日语真实文章素材；访问频率由任务队列限制。'
    },
    {
      id: 'wikipedia-en', name: 'Wikipedia English API', short: 'Wikipedia EN',
      lang: 'en', kind: '文章', adapter: 'wikipedia', wikiLang: 'en',
      credibility: 'B', priority: 60,
      url: 'https://en.wikipedia.org/', api: 'https://en.wikipedia.org/w/api.php',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      attribution: 'Wikipedia contributors',
      terms: '通过官方 API 获取摘要，保留条目链接与版本信息。',
      robots: '官方 API 端点；仅使用 action=query 摘要接口，不抓取正文页面。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true, defaultTitles: ['Language', 'Tokyo'],
      note: '用于获取可追溯的英语真实文章素材；访问频率由任务队列限制。'
    },
    {
      id: 'aozora', name: '青空文庫', short: '青空文庫',
      lang: 'ja', kind: '文章', adapter: 'manual',
      credibility: 'B', priority: 50,
      url: 'https://www.aozora.gr.jp/',
      license: '公有领域（作者逝世满 70 年）', licenseUrl: 'https://www.aozora.gr.jp/guide/kijousha/',
      attribution: '青空文庫（底本信息随素材记录）',
      terms: '仅导入已确认进入公有领域的作品；保留底本与校对信息。',
      robots: '不自动抓取；由管理员手动导入已核验文本。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '手动导入入口的示例来源。'
    },
    {
      id: 'nhk-easy', name: 'NHK Easy News（仅知识点提取）', short: 'NHK Easy',
      lang: 'ja', kind: '新闻', adapter: 'manual',
      credibility: 'B', priority: 40,
      url: 'https://www3.nhk.or.jp/news/easy/',
      license: '版权保留（未获再分发授权）', licenseUrl: '',
      attribution: 'NHK',
      terms: '不复制原文，不展示原句；只允许记录“某词在某主题新闻中出现”的抽象事实。',
      robots: '禁止批量抓取。',
      excerptPolicy: 'knowledge-only', commercialUse: false,
      enabled: true,
      note: '演示合规策略：该来源的素材只能以 knowledge-only 模式入库，学习中不显示原文摘录。'
    },
    {
      id: 'openstax', name: 'OpenStax 开放教材', short: 'OpenStax',
      lang: 'en', kind: '教材', adapter: 'manual',
      credibility: 'A', priority: 45,
      url: 'https://openstax.org/',
      license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: 'Rice University / OpenStax',
      terms: '允许再分发与改编，需署名。',
      robots: '不自动抓取；由管理员手动导入。',
      excerptPolicy: 'excerpt-ok', commercialUse: true,
      enabled: true,
      note: '开放教材的手动导入入口。'
    },
    {
      id: 'jlpt-samples', name: 'JLPT 公开样题（项目内置）', short: 'JLPT 样题',
      lang: 'ja', kind: '考试', adapter: 'bundled', corpus: 'exam',
      credibility: 'B', priority: 30,
      url: 'https://www.jlpt.jp/samples/',
      license: '官方公开样题（仅限学习研究，不再分发原文）', licenseUrl: '',
      attribution: '独立行政法人 国際交流基金 / 日本国際教育支援協会',
      terms: '原文不进入知识库；仅保留词条出现情况等统计事实。',
      robots: '不抓取；使用项目构建期已采集的统计结果。',
      excerptPolicy: 'knowledge-only', commercialUse: false,
      enabled: false,
      note: '考试词频已并入通用词库；本来源在知识库中仅作追溯登记，不参与增量采集。'
    }
  ];

  var MAP = {};
  SOURCES.forEach(function (s) { MAP[s.id] = s; });

  W.KB_SOURCES = SOURCES;
  W.KB_SOURCE_MAP = MAP;
})(window.WF = window.WF || {});
