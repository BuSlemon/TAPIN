/* TAPIN 日语分词与词条定位
 * 目标：按真实词汇边界切分例句，所有实词可交互，助词/助动词可单独查看。
 * 做法：词库（S.allWords）最长匹配 + 活用词干还原 + 内置功能词表。
 * 不依赖外部分词库，纯静态运行。
 */
(function (W) {
  'use strict';

  var S = W.Store;

  /* ------------------------------ 功能词表 ------------------------------ */
  /* [surface, pos, meaning, kind, extra]
   * kind: part 助词 / aux 助动词与活用后缀 / auxv 补助动词 / cop 判定词 / conj 接续词 */
  var FUNC = [
    /* 格助词 */
    ['を', '助词', '宾语助词：标记动作直接作用的对象', 'part'],
    ['が', '助词', '主语助词：标记动作主体或新信息', 'part'],
    ['は', '助词', '主题助词：提出谈话主题', 'part'],
    ['に', '助词', '表示时间点、目的地、归着点或对象', 'part'],
    ['で', '助词', '表示动作场所、手段、原因或材料', 'part'],
    ['と', '助词', '表示共同对象，或引用内容', 'part'],
    ['も', '助词', '也……；甚至……', 'part'],
    ['の', '助词', '表示所属、修饰或名词化', 'part'],
    ['へ', '助词', '表示移动的方向', 'part'],
    ['や', '助词', '列举若干事物（……和……等）', 'part'],
    ['から', '助词', '表示起点、来源或原因', 'part'],
    ['まで', '助词', '表示终点或范围的上限', 'part'],
    ['より', '助词', '表示比较基准（比……）', 'part'],
    ['だけ', '助词', '只、仅仅，限定范围', 'part'],
    ['しか', '助词', '只（必须与否定呼应）', 'part'],
    ['さえ', '助词', '连……都；甚至（强调极端事例）', 'part'],
    ['とさえ', '助词', '连……都（と＋さえ）', 'part'],
    ['にさえ', '助词', '连……都（に＋さえ）', 'part'],
    ['でさえ', '助词', '连……都（で＋さえ）', 'part'],
    ['さえも', '助词', '连……也（さえ＋も）', 'part'],
    ['すら', '助词', '连……都（书面语，强调极端事例）', 'part'],
    ['こそ', '助词', '正是……；才……（强调）', 'part'],
    ['どころか', '助词', '别说……连……都（否定前项）', 'part'],
    ['ばかり', '助词', '净是……；刚刚……', 'part'],
    ['など', '助词', '等等，表示列举或轻视', 'part'],
    ['くらい', '助词', '大约……；到……的程度', 'part'],
    ['ぐらい', '助词', '大约……；到……的程度', 'part'],
    ['ほど', '助词', '到……的程度；越……越……', 'part'],
    ['ね', '助词', '终助词：寻求认同或缓和语气', 'part'],
    ['よ', '助词', '终助词：提示信息或加强语气', 'part'],
    ['わ', '助词', '终助词：轻微感叹（多用于女性）', 'part'],
    ['ぞ', '助词', '终助词：强烈断定（多用于男性）', 'part'],
    ['ぜ', '助词', '终助词：轻松断定（多用于男性）', 'part'],
    ['か', '助词', '终助词：表示疑问或不确定', 'part'],
    ['な', '助词', '终助词：感叹或禁止（な＋动词原形）', 'part'],
    ['さ', '助词', '终助词：轻松断定或强调', 'part'],
    ['かな', '助词', '终助词：……吧，表示不确定', 'part'],
    ['かしら', '助词', '终助词：……吧（女性用语）', 'part'],
    ['って', '助词', '口语引用或话题提示', 'part'],
    ['けど', '助词', '但是……；虽然……', 'part'],
    ['けれど', '助词', '但是……；虽然……', 'part'],
    ['けれども', '助词', '但是……；虽然……', 'part'],
    ['のに', '助词', '明明……却……', 'part'],
    ['ので', '助词', '因为……（客观原因）', 'part'],
    ['ても', '助词', '即使……也……', 'part'],
    ['でも', '助词', '即使……也……；或者', 'part'],
    ['では', '助词', '那么……；在……方面', 'part'],
    ['には', '助词', '在……；给……（に＋は）', 'part'],
    ['にも', '助词', '在……也……（に＋も）', 'part'],
    ['とは', '助词', '所谓……；与……', 'part'],
    ['への', '助词', '向着……的', 'part'],
    ['との', '助词', '与……的', 'part'],
    ['からは', '助词', '从……（から＋は）', 'part'],
    ['までに', '助词', '在……之前（期限）', 'part'],
    ['について', '助词', '关于……', 'part'],
    ['として', '助词', '作为……', 'part'],
    ['にとって', '助词', '对……来说', 'part'],
    ['に対して', '助词', '对……；与……相对', 'part'],
    ['に対する', '助词', '对……的', 'part'],
    ['によって', '助词', '由……；根据……；因为……', 'part'],
    ['による', '助词', '由……引起的；根据……', 'part'],
    ['において', '助词', '在……（书面语）', 'part'],
    ['における', '助词', '在……的（书面语）', 'part'],
    ['に関して', '助词', '关于……', 'part'],
    ['についての', '助词', '关于……的', 'part'],
    ['をはじめ', '助词', '以……为首', 'part'],
    ['を通じて', '助词', '通过……', 'part'],
    ['だけでなく', '助词', '不仅……而且……', 'part'],
    ['ばかりか', '助词', '不仅……而且……', 'part'],
    ['しかない', '助词', '只能……', 'part'],
    ['くらいしか', '助词', '只……一点点', 'part'],
    ['なんか', '助词', '之类；口语轻视', 'part'],
    ['なんて', '助词', '之类；竟然', 'part'],

    /* 判定词与礼貌体 */
    ['です', '助动词', '礼貌断定（是……）', 'cop'],
    ['でした', '助动词', '礼貌过去断定（曾是……）', 'cop'],
    ['ではありません', '助动词', '礼貌否定（不是……）', 'cop'],
    ['ではありませんでした', '助动词', '礼貌过去否定（并不是……）', 'cop'],
    ['じゃありません', '助动词', '口语礼貌否定', 'cop'],
    ['じゃない', '助动词', '口语否定（不是……）', 'cop'],
    ['ではない', '助动词', '否定（不是……）', 'cop'],
    ['だった', '助动词', '过去断定（曾是……）', 'cop'],
    ['だろう', '助动词', '推测（大概……吧）', 'cop'],
    ['でしょう', '助动词', '礼貌推测（大概……吧）', 'cop'],
    ['だ', '助动词', '断定（是……）', 'cop'],
    ['じゃ', '助动词', '口语断定/否定的一部分', 'cop'],

    /* 助动词与活用后缀 */
    ['ます', '助动词', '礼貌体', 'aux'],
    ['ました', '助动词', '礼貌体过去式', 'aux'],
    ['ません', '助动词', '礼貌体否定', 'aux'],
    ['ませんでした', '助动词', '礼貌体过去否定', 'aux'],
    ['ましょう', '助动词', '让我们……吧（意志/劝诱）', 'aux'],
    ['ましょうか', '助动词', '要不要……（提议）', 'aux'],
    ['ませんか', '助动词', '要不要……（邀请）', 'aux'],
    ['まして', '助动词', '礼貌体て形', 'aux'],
    ['ています', '助动词', '正在……；持续状态', 'aux'],
    ['ていました', '助动词', '过去正在……', 'aux'],
    ['しています', '助动词', '正在……（礼貌体）', 'aux'],
    ['していました', '助动词', '过去正在……（礼貌体）', 'aux'],
    ['していません', '助动词', '没有在……（礼貌体）', 'aux'],
    ['していない', '助动词', '没有在……', 'aux'],
    ['していた', '助动词', '过去正在……', 'aux'],
    ['ている', '助动词', '正在……；持续状态', 'aux'],
    ['ていた', '助动词', '过去正在……', 'aux'],
    ['てる', '助动词', '口语「ている」', 'aux'],
    ['てた', '助动词', '口语「ていた」', 'aux'],
    ['てます', '助动词', '口语「ています」', 'aux'],
    ['てました', '助动词', '口语「ていました」', 'aux'],
    ['し', '助动词', 'サ変动词「する」的连用形', 'aux'],
    ['します', '助动词', '做……（礼貌体）', 'aux'],
    ['しました', '助动词', '做了……（礼貌体）', 'aux'],
    ['しません', '助动词', '不做……（礼貌体）', 'aux'],
    ['しない', '助动词', '不做……', 'aux'],
    ['しなかった', '助动词', '没做……', 'aux'],
    ['して', '助动词', '做……而（する的て形）', 'aux'],
    ['て', '助动词', '动词て形：连接、请求或持续', 'aux'],
    ['で', '助动词', '动词て形浊音变：连接或状态', 'aux'],
    ['いて', '助动词', '「て」的イ音便', 'aux'],
    ['いで', '助动词', '「で」的イ音便', 'aux'],
    ['して', '助动词', '「て」的サ変/シ音便', 'aux'],
    ['って', '助动词', '「て」的促音便', 'aux'],
    ['んで', '助动词', '「で」的撥音便', 'aux'],
    ['た', '助动词', '过去式', 'aux'],
    ['いた', '助动词', '过去式イ音便', 'aux'],
    ['いだ', '助动词', '过去式イ音便（浊音）', 'aux'],
    ['した', '助动词', '过去式サ変/シ音便', 'aux'],
    ['った', '助动词', '过去式促音便', 'aux'],
    ['んだ', '助动词', '过去式撥音便', 'aux'],
    ['ない', '助动词', '否定（不……）', 'aux'],
    ['なかった', '助动词', '过去否定（没有……）', 'aux'],
    ['なくて', '助动词', '否定て形（不……而）', 'aux'],
    ['なく', '助动词', '否定连用形', 'aux'],
    ['ず', '助动词', '否定（书面语：不……）', 'aux'],
    ['ずに', '助动词', '不……而（书面语）', 'aux'],
    ['ぬ', '助动词', '否定（书面语）', 'aux'],
    ['れる', '助动词', '被动/可能/尊敬', 'aux'],
    ['られる', '助动词', '被动/可能/尊敬', 'aux'],
    ['れ', '助动词', '被动/可能/尊敬（未然形后）', 'aux'],
    ['られ', '助动词', '被动/可能/尊敬（未然形后）', 'aux'],
    ['せる', '助动词', '使役（让……做）', 'aux'],
    ['させる', '助动词', '使役（让……做）', 'aux'],
    ['たい', '助动词', '想做……', 'aux'],
    ['たかった', '助动词', '过去想做……', 'aux'],
    ['たく', '助动词', '想……（连用）', 'aux'],
    ['たがる', '助动词', '（第三人称）想做……', 'aux'],
    ['ば', '助动词', '条件形（如果……就……）', 'aux'],
    ['たら', '助动词', '条件/时间（……的话；……之后）', 'aux'],
    ['なら', '助动词', '假定条件（如果是……）', 'aux'],
    ['う', '助动词', '意志/推测（……吧）', 'aux'],
    ['よう', '助动词', '意志/推测/比喻（……吧；像……）', 'aux'],
    ['まい', '助动词', '否定推测（不会……吧）', 'aux'],
    ['そう', '助动词', '看起来……；听说……', 'aux'],
    ['らしい', '助动词', '似乎……；像……一样', 'aux'],
    ['みたい', '助动词', '像……一样；好像……', 'aux'],
    ['なさい', '助动词', '请……（命令/指示）', 'aux'],
    ['ください', '助动词', '请……（礼貌请求）', 'aux'],
    ['ちゃう', '助动词', '口语「てしまう」', 'aux'],
    ['ちゃった', '助动词', '口语「てしまった」', 'aux'],
    ['ちゃって', '助动词', '口语「てしまって」', 'aux'],
    ['じゃう', '助动词', '口语「でしまう」', 'aux'],
    ['じゃった', '助动词', '口语「でしまった」', 'aux'],
    ['とく', '助动词', '口语「ておく」', 'aux'],
    ['といた', '助动词', '口语「ておいた」', 'aux'],
    ['どく', '助动词', '口语「でおく」', 'aux'],
    ['なきゃ', '助动词', '口语「なければ」必须', 'aux'],
    ['なくちゃ', '助动词', '口语「なくては」必须', 'aux'],
    ['く', '助动词', '形容词连用形（……地）', 'aux'],
    ['かった', '助动词', '形容词过去式', 'aux'],
    ['くない', '助动词', '形容词否定', 'aux'],
    ['くなかった', '助动词', '形容词过去否定', 'aux'],
    ['ければ', '助动词', '形容词条件形', 'aux'],
    ['すぎる', '助动词', '过度……', 'aux'],
    ['ながら', '助动词', '一边……一边……', 'aux'],
    ['たり', '助动词', '列举动作（……啦……啦）', 'aux'],
    ['だり', '助动词', '列举动作（浊音）', 'aux'],
    ['んです', '助动词', '解释/强调（口语）', 'aux'],
    ['んだ', '助动词', '解释/强调（口语）', 'aux'],
    ['のですが', '助动词', '……但是……', 'aux'],

    /* 补助动词 */
    ['いる', '补助动词', '正在……；持续状态', 'auxv'],
    ['います', '补助动词', '正在……（礼貌体）', 'auxv'],
    ['いた', '补助动词', '过去持续', 'auxv'],
    ['いました', '补助动词', '过去持续（礼貌体）', 'auxv'],
    ['いません', '补助动词', '没有在……；不在（礼貌体）', 'auxv'],
    ['いなかった', '补助动词', '（过去）没有在……', 'auxv'],
    ['いなくて', '补助动词', '不在而……', 'auxv'],
    ['いれば', '补助动词', '如果在……', 'auxv'],
    ['いよう', '补助动词', '在……吧', 'auxv'],
    ['ありません', '补助动词', '没有……（礼貌体）', 'auxv'],
    ['ある', '补助动词', '……着（结果状态）', 'auxv'],
    ['あります', '补助动词', '……着（礼貌体）', 'auxv'],
    ['もらう', '补助动词', '（请别人）为自己做……', 'auxv'],
    ['もらった', '补助动词', '（请别人）为自己做了……', 'auxv'],
    ['もらって', '补助动词', '（请别人）为自己做而……', 'auxv'],
    ['もらいます', '补助动词', '（请别人）为自己做（礼貌体）', 'auxv'],
    ['もらいました', '补助动词', '（请别人）为自己做了（礼貌体）', 'auxv'],
    ['くれる', '补助动词', '（别人）为自己做……', 'auxv'],
    ['くれた', '补助动词', '（别人）为自己做了……', 'auxv'],
    ['くれて', '补助动词', '（别人）为自己做而……', 'auxv'],
    ['くれます', '补助动词', '（别人）为自己做（礼貌体）', 'auxv'],
    ['くれました', '补助动词', '（别人）为自己做了（礼貌体）', 'auxv'],
    ['あげる', '补助动词', '（为别人）做……', 'auxv'],
    ['あげた', '补助动词', '（为别人）做了……', 'auxv'],
    ['あげて', '补助动词', '（为别人）做而……', 'auxv'],
    ['あげます', '补助动词', '（为别人）做（礼貌体）', 'auxv'],
    ['あげました', '补助动词', '（为别人）做了（礼貌体）', 'auxv'],
    ['しまう', '补助动词', '做完……；不小心……', 'auxv'],
    ['しまった', '补助动词', '不小心……了', 'auxv'],
    ['しまって', '补助动词', '不小心……而', 'auxv'],
    ['しまいます', '补助动词', '不小心……（礼貌体）', 'auxv'],
    ['おく', '补助动词', '预先做好……', 'auxv'],
    ['おいた', '补助动词', '预先做好了……', 'auxv'],
    ['おいて', '补助动词', '预先做好而……', 'auxv'],
    ['おきます', '补助动词', '预先做好（礼貌体）', 'auxv'],
    ['みる', '补助动词', '试着做……', 'auxv'],
    ['みた', '补助动词', '试着做了……', 'auxv'],
    ['みて', '补助动词', '试着做而……', 'auxv'],
    ['みます', '补助动词', '试着做（礼貌体）', 'auxv'],
    ['くる', '补助动词', '……起来；一直……下来', 'auxv'],
    ['きます', '补助动词', '……起来（礼貌体）', 'auxv'],
    ['きた', '补助动词', '……起来了', 'auxv'],
    ['いく', '补助动词', '……下去', 'auxv'],
    ['いきます', '补助动词', '……下去（礼貌体）', 'auxv'],
    ['いった', '补助动词', '……下去了', 'auxv'],

    /* 接续词 */
    ['そして', '接续词', '然后；而且', 'conj'],
    ['それで', '接续词', '因此；然后', 'conj'],
    ['しかし', '接续词', '但是', 'conj'],
    ['でも', '接续词', '但是', 'conj'],
    ['だが', '接续词', '但是（书面）', 'conj'],
    ['ところで', '接续词', '顺便说；话说', 'conj'],
    ['また', '接续词', '又；另外', 'conj'],
    ['だから', '接续词', '所以', 'conj'],
    ['それから', '接续词', '然后；还有', 'conj'],
    ['つまり', '接续词', '也就是说', 'conj'],
    ['たとえば', '接续词', '例如', 'conj'],
    ['ちなみに', '接续词', '顺便一提', 'conj'],
    ['ただし', '接续词', '但是（补充条件）', 'conj'],
    ['なお', '接续词', '另外（补充）', 'conj'],
    ['すると', '接续词', '于是', 'conj'],
    ['それに', '接续词', '而且', 'conj'],
    ['それとも', '接续词', '还是……（选择）', 'conj'],
    ['なぜなら', '接续词', '因为……', 'conj'],
    ['もし', '副词', '如果', 'conj'],
    ['では', '接续词', '那么', 'conj']
  ];

  var FUNC_MAP = {};
  FUNC.forEach(function (f) {
    FUNC_MAP[f[0]] = { surface: f[0], pos: f[1], meaning: f[2], kind: f[3], func: true };
  });

  var PUNCT = '。、！？!?「」『』（）()【】…‥・，,．.：:；;〜～—―-－"\'“”‘’';
  var PUNCT_SET = {};
  PUNCT.split('').forEach(function (c) { PUNCT_SET[c] = 1; });

  var NUM_CHARS = '〇一二三四五六七八九十百千万億０１２３４５６７８９';
  var NUM_SET = {};
  NUM_CHARS.split('').forEach(function (c) { NUM_SET[c] = 1; });

  var ICHIDAN_POS = /一段/;
  var GODAN_POS = /五段/;
  var SURU_POS = /サ変|サ变/;
  var KURU_POS = /カ変|カ变/;
  var IADJ_POS = /形容词（い）/;
  var NADJ_POS = /(形容动词|な形容词)/;

  /* 词库缺口补充：[表记, 假名, 词性, 等级, 中文释义] */
  var SUPP = [
    ['日本語', 'にほんご', '名词', 'N5', '日语'],
    ['中国語', 'ちゅうごくご', '名词', 'N5', '汉语'],
    ['韓国語', 'かんこくご', '名词', 'N5', '韩语'],
    ['英語', 'えいご', '名词', 'N5', '英语'],
    ['会社員', 'かいしゃいん', '名词', 'N4', '公司职员'],
    ['中学生', 'ちゅうがくせい', '名词', 'N4', '初中生'],
    ['水族館', 'すいぞくかん', '名词', 'N4', '水族馆'],
    ['京都', 'きょうと', '名词', 'N4', '京都'],
    ['時間', 'じかん', '名词', 'N5', '时间；小时'],
    ['まだ', 'まだ', '副词', 'N5', '还；仍然'],
    ['もう', 'もう', '副词', 'N5', '已经；再'],
    ['この', 'この', '连体词', 'N5', '这个'],
    ['その', 'その', '连体词', 'N5', '那个'],
    ['あの', 'あの', '连体词', 'N5', '那个（远处）']
  ];

  function isKanji(c) { return /[\u4e00-\u9fff\u3005\u3007]/.test(c); }
  function isHira(c) { return /[\u3040-\u309f]/.test(c); }
  function isKata(c) { return /[\u30a0-\u30ff]/.test(c); }
  function isPunct(c) { return !!PUNCT_SET[c]; }

  /* 补助动词在句首层级出现时，实际是主谓语的实义动词 */
  var AUXV_MAIN = {
    'いる': ['居る', 'いる', '在；存在'], 'います': ['居る', 'いる', '在；存在'],
    'いた': ['居る', 'いる', '在（过去）'], 'いました': ['居る', 'いる', '在（过去）'],
    'いません': ['居る', 'いる', '不在；没有'], 'いなかった': ['居る', 'いる', '（过去）不在'],
    'ありません': ['有る', 'ある', '没有'],
    'ある': ['有る', 'ある', '有；在'], 'あります': ['有る', 'ある', '有；在'],
    'あった': ['有る', 'ある', '有（过去）'], 'ありました': ['有る', 'ある', '有（过去）'],
    'しまう': ['しまう', 'しまう', '收拾；做完'], 'しまった': ['しまう', 'しまう', '收拾了；做完了'],
    'おく': ['置く', 'おく', '放置'], 'おいた': ['置く', 'おく', '放置了'],
    'みる': ['見る', 'みる', '看'], 'みた': ['見る', 'みる', '看了'],
    'くる': ['来る', 'くる', '来'], 'きます': ['来る', 'くる', '来（礼貌体）'], 'きた': ['来る', 'くる', '来了'],
    'いく': ['行く', 'いく', '去'], 'いきます': ['行く', 'いく', '去（礼貌体）'], 'いった': ['行く', 'いく', '去了'],
    'もらう': ['もらう', 'もらう', '收到；请人做'], 'もらった': ['もらう', 'もらう', '收到了'],
    'くれる': ['くれる', 'くれる', '（别人）给'], 'くれた': ['くれる', 'くれる', '（别人）给了'],
    'あげる': ['あげる', 'あげる', '给（别人）'], 'あげた': ['あげる', 'あげる', '给了（别人）']
  };

  /* ------------------------------ 词库索引 ------------------------------ */
  var CACHE = {};

  function pushEntry(bucket, entry) {
    var list = bucket[entry.surface.charAt(0)];
    if (!list) bucket[entry.surface.charAt(0)] = list = [];
    list.push(entry);
  }

  function wordType(pos) {
    if (!pos) return 'noun';
    if (NADJ_POS.test(pos)) return 'nadj';
    if (IADJ_POS.test(pos) || /形容词/.test(pos)) return 'adj';
    /* 「名词・サ变」是名词，不能当作动词；只有「动词（サ变）」才是动词 */
    if (/动词/.test(pos)) return 'verb';
    return 'noun';
  }

  function rankOf(w) {
    var s = 0;
    if (w.sourceId === 'jmdict-derived-manual') s += 40;
    if (w.level && /^N[1-5]$/.test(w.level)) s += 6;
    if (w.freq) s += 10;
    if (w.spelling === '居る') s += 18;
    if (w.spelling === '有る') s += 12;
    if (w.spelling === '成る') s += 8;
    if (w.spelling === '為る') s += 30;
    if (w.spelling === '出来る') s += 8;
    return s;
  }

  function addForm(bucket, surface, reading, w, stemType, type, baseSpelling, baseKana, rank, kanaAlias) {
    if (!surface) return;
    pushEntry(bucket, {
      surface: surface,
      kind: 'word',
      word: w,
      reading: reading || '',
      stemType: stemType || '',
      type: type,
      baseSpelling: baseSpelling || w.spelling,
      baseKana: baseKana || w.kana || '',
      rank: rank,
      size: surface.length,
      kanaAlias: !!kanaAlias
    });
    /* 动词词干同时登记假名键，否则「成る→なりました」这类纯假名文本无法还原词干。
     * 只对动词词干做，避免名词/形容词词干制造假同音词。 */
    if (type === 'verb' && stemType && reading && reading !== surface && /[\u4e00-\u9fff]/.test(surface)) {
      pushEntry(bucket, {
        surface: reading,
        kind: 'word',
        word: w,
        reading: reading,
        stemType: stemType || '',
        type: type,
        baseSpelling: baseSpelling || w.spelling,
        baseKana: baseKana || w.kana || '',
        rank: rank,
        size: reading.length,
        kanaAlias: true,
        stemKana: true
      });
    }
  }

  function buildLexicon(lang) {
    if (CACHE[lang]) return CACHE[lang];
    var bucket = {};
    var list = (lang === 'ja') ? (S ? S.wordsOfLang('ja') : []) : [];
    list.forEach(function (w) {
      if (!w || !w.spelling) return;
      var sp = w.spelling;
      var kn = w.kana || '';
      var type = wordType(w.pos);
      var rank = rankOf(w);
      /* 辞书形与假名 */
      addForm(bucket, sp, kn, w, '', type, sp, kn, rank + 20);
      /* 短假名的名词别名会与助词/助动词抢位置（がい・てい），只保留三假名以上 */
      if (kn && kn !== sp && !(type === 'noun' && kn.length < 3)) {
        addForm(bucket, kn, kn, w, '', type, sp, kn, rank + 10, true);
      }
      /* 异读（forms 是活用例句，不能当作词形）；异读优先级低于正式词形 */
      (w.readings || []).forEach(function (a) {
        if (!a || typeof a !== 'string') return;
        if (type === 'noun' && a.length < 3) return;
        addForm(bucket, a, kn, w, '', type, sp, kn, rank + 30, true);
      });

      if (type === 'verb') {
        var kanaStem = kn ? kn.slice(0, -1) : '';
        if (SURU_POS.test(w.pos)) {
          var pre = sp.replace(/する$/, '');
          var kpre = kn.replace(/する$/, '');
          ['し', 'さ', 'せ', 'す'].forEach(function (suf) {
            addForm(bucket, pre + suf, kpre + suf, w, 'suru-' + suf, type, sp, kn, rank + 8);
          });
        } else if (KURU_POS.test(w.pos)) {
          /* 「来て」「来ました」中的「来」要压过同形名词「来（らい）」 */
          addForm(bucket, sp.slice(0, -1), 'き', w, 'kuru-ki', type, sp, kn, rank + 120);
          addForm(bucket, sp.slice(0, -1), 'こ', w, 'kuru-ko', type, sp, kn, rank + 119);
        } else if (ICHIDAN_POS.test(w.pos) || (kn && /[いえ]る$/.test(kn))) {
          addForm(bucket, sp.slice(0, -1), kanaStem, w, 'ichidan', type, sp, kn, rank + 8);
        } else {
          addForm(bucket, sp.slice(0, -1), kanaStem, w, 'godan', type, sp, kn, rank + 8);
          var row = { 'う': 'い', 'く': 'き', 'ぐ': 'ぎ', 'す': 'し', 'つ': 'ち', 'ぬ': 'に', 'ぶ': 'び', 'む': 'み', 'る': 'り' };
          var last = sp.slice(-1);
          var klast = kn ? kn.slice(-1) : '';
          if (row[last]) {
            addForm(bucket,
              sp.slice(0, -1) + row[last],
              kn ? kn.slice(0, -1) + (row[klast] || klast) : '',
              w, 'masu', type, sp, kn, rank + 9);
          }
        }
      } else if (type === 'adj' && /い$/.test(sp)) {
        addForm(bucket, sp.slice(0, -1), kn && /い$/.test(kn) ? kn.slice(0, -1) : kn, w, 'iadj', type, sp, kn, rank + 8);
        addForm(bucket, sp.slice(0, -1) + 'さ', kn && /い$/.test(kn) ? kn.slice(0, -1) + 'さ' : '', w, 'iadj-sa', type, sp, kn, rank + 3);
      } else if (type === 'nadj') {
        addForm(bucket, sp.replace(/な$/, ''), kn ? kn.replace(/な$/, '') : '', w, 'nadj', type, sp, kn, rank + 6);
      }
    });

    /* 词库少量常用缺词（保证复合词边界正确，如 日本語 不能被切成 日本+語） */
    SUPP.forEach(function (t) {
      var w = {
        id: 'supp-ja-' + t[0], lang: 'ja', spelling: t[0], kana: t[1],
        pos: t[2], level: t[3], senses: [{ pos: t[2], def: t[4] }],
        sourceId: 'builtin-supp', dicts: []
      };
      addForm(bucket, t[0], t[1], w, '', 'noun', t[0], t[1], 46);
      if (t[1] !== t[0]) addForm(bucket, t[1], t[1], w, '', 'noun', t[0], t[1], 40, true);
    });

    /* 功能词也进入同一索引，保证「はし」这种词内部不会被助词切断 */
    FUNC.forEach(function (f) {
      pushEntry(bucket, {
        surface: f[0],
        kind: f[3],
        func: true,
        pos: f[1],
        meaning: f[2],
        rank: 5,
        size: f[0].length
      });
    });

    Object.keys(bucket).forEach(function (k) {
      bucket[k].sort(function (a, b) {
        if (b.size !== a.size) return b.size - a.size;
        if (a.kind === 'word' && b.kind !== 'word') return -1;
        if (b.kind === 'word' && a.kind !== 'word') return 1;
        /* 同形同长时优先活用词干（読み＋ます 应识别为 読む，而不是名词「読み」）
         * 单字不启用该规则，避免「語」被当成「語る」的词干。 */
        if (a.kind === 'word' && b.kind === 'word' && a.size >= 2 && !!a.stemType !== !!b.stemType) {
          return a.stemType ? -1 : 1;
        }
        return (b.rank || 0) - (a.rank || 0);
      });
    });

    CACHE[lang] = bucket;
    return bucket;
  }

  function reset() { CACHE = {}; }

  /* ------------------------------ 匹配 ------------------------------ */
  function isAllHira(s) {
    for (var i = 0; i < s.length; i++) if (!isHira(s.charAt(i))) return false;
    return true;
  }

  function matchAt(bucket, text, pos, mode) {
    var list = bucket[text.charAt(pos)];
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (mode === 'word' && e.func) continue;
      if (mode === 'func' && !e.func) continue;
      if (text.substr(pos, e.size) !== e.surface) continue;
      /* 假名词干别名必须后接活用后缀才算命中：
       * 「この」（好む词干）在「この人」中不应成立，「はや」也不应切断「やさしい」。 */
      if (e.stemKana && !matchSuffix(bucket, text, pos + e.size, e.type)) continue;
      return e;
    }
    return null;
  }

  /* 实词与功能词各自找最长匹配，再比较长度。
   * 同长度时，纯假名的功能词优先，避免「は→歯」「に→二」「て→手」这类误判。 */
  function matchBest(bucket, text, pos) {
    var c = matchAt(bucket, text, pos, 'word');
    var f = matchAt(bucket, text, pos, 'func');
    if (!c) return f;
    if (!f) return c;
    if (f.size > c.size) return f;
    if (c.size > f.size) return c;
    /* 同长度纯假名功能词通常优先（は→歯、に→二）；
     * 但活用词干后面若确实跟着可粘附的助动词，必须判为词干：
     * 「なって」是 なる＋て，不是终助词「な」＋って。 */
    if (isAllHira(c.surface) && f.kind !== 'conj') {
      if (c.stemType && matchSuffix(bucket, text, pos + c.size, c.type)) return c;
      return f;
    }
    return c;
  }

  var COP_SUFFIX = {
    'だ': 1, 'です': 1, 'でした': 1, 'でしょう': 1, 'だろう': 1, 'だった': 1,
    'じゃ': 1, 'じゃない': 1, 'ではない': 1, 'ではありません': 1, 'ではありませんでした': 1,
    'みたい': 1, 'らしい': 1, 'そう': 1, 'な': 1, 'に': 1, 'さ': 1
  };

  function allowSuffix(entry, type) {
    if (!entry) return false;
    if (type === 'suru') return entry.kind === 'aux' && entry.surface.charAt(0) === 'し';
    if (type === 'nadj' && COP_SUFFIX[entry.surface]) return true;
    if (entry.kind === 'part' || entry.kind === 'conj') return false;
    if (type === 'verb' || type === 'adj') return true;
    return false;
  }

  /* 在活用词后寻找最长、且允许粘附的助动词/补助动词 */
  function matchSuffix(bucket, text, pos, type) {
    var list = bucket[text.charAt(pos)];
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e.func) continue;
      if (text.substr(pos, e.size) !== e.surface) continue;
      if (!allowSuffix(e, type)) continue;
      return e;
    }
    return null;
  }

  /* ------------------------------ 分词 ------------------------------ */
  var ALNUM_CH = /[0-9A-Za-z０-９Ａ-Ｚａ-ｚ]/;
  var STRONG_PART0 = 'をがはもへのとや';
  var STRONG_PART1 = 'ねよわぞぜ';
  var STRONG_PART2 = ['から', 'まで', 'より', 'だけ', 'しか', 'ほど', 'など'];
  var SUFFIX_START = ['べき', 'はず', 'わけ', 'ため', 'ながら', 'ばかり', 'ところ', 'つもり', 'ほう', 'よう', 'そう', 'らしい', 'みたい'];

  /* 未收录汉字后紧跟的平假名多半是送假名：合并为一个词，遇到明显助词/后缀停下 */
  function hiraRunEnd(src, from) {
    var j = from;
    var cnt = 0;
    while (j < src.length && cnt < 8 && isHira(src.charAt(j))) {
      var rest = src.slice(j);
      if (cnt === 0) {
        if (STRONG_PART0.indexOf(src.charAt(j)) >= 0) break;
      } else {
        var stop = false;
        for (var a = 0; a < SUFFIX_START.length; a++) {
          if (rest.indexOf(SUFFIX_START[a]) === 0) { stop = true; break; }
        }
        if (!stop && (STRONG_PART0.indexOf(src.charAt(j)) >= 0 || STRONG_PART1.indexOf(src.charAt(j)) >= 0)) stop = true;
        if (!stop) {
          for (var b = 0; b < STRONG_PART2.length; b++) {
            if (rest.indexOf(STRONG_PART2[b]) === 0) { stop = true; break; }
          }
        }
        if (stop) break;
      }
      j++;
      cnt++;
    }
    return j;
  }

  function tokenizeJa(text) {
    var src = String(text || '');
    var bucket = buildLexicon('ja');
    var tokens = [];
    var i = 0;

    function push(tok) {
      tok.s = tok.s === undefined ? i : tok.s;
      tokens.push(tok);
    }

    while (i < src.length) {
      var ch = src.charAt(i);

      if (/\s/.test(ch)) { i++; continue; }
      if (isPunct(ch)) {
        tokens.push({ t: ch, s: i, e: i + 1, kind: 'punct', pos: '标点' });
        i++;
        continue;
      }

      if (NUM_SET[ch]) {
        var n = i;
        while (n < src.length && NUM_SET[src.charAt(n)]) n++;
        tokens.push({ t: src.slice(i, n), s: i, e: n, kind: 'num', pos: '数词', meaning: '数字/数量' });
        i = n;
        continue;
      }

      /* 拉丁字母/缩写（DNA、ＤＮＡ、AI 等）整体成一个词 */
      if (ALNUM_CH.test(ch)) {
        var m0 = i;
        while (m0 < src.length && ALNUM_CH.test(src.charAt(m0))) m0++;
        tokens.push({
          t: src.slice(i, m0), s: i, e: m0, kind: 'unk',
          pos: '字母/缩写（未收录）', reading: '', meaning: ''
        });
        i = m0;
        continue;
      }

      /* 「に」后面紧跟 なる／する 的活用时必须按助词处理：
       * 词典里有「担う（になう）」这类词干别名，会贪婪吞掉「に」，
       * 把「賑やかになって」切成「賑やか｜にな｜って」。 */
      if (src.charAt(i) === 'に' &&
          /^(なっ|なり|なる|なら|なれ|なろ|します|しました|しない|しよう|した|して|する|すれ|させ|されて|される)/.test(src.slice(i + 1))) {
        tokens.push({
          t: 'に', s: i, e: i + 1, kind: 'part', pos: '助词',
          meaning: '表示时间点、目的地、归着点或对象', func: true
        });
        i += 1;
        continue;
      }

      var hit = matchBest(bucket, src, i);
      if (hit && hit.func && hit.kind === 'auxv') {
        /* 句首层级的补助动词通常是实义动词（家にいます → 居る） */
        var mainWord = matchAt(bucket, src, i, 'word');
        if (mainWord && mainWord.size >= hit.size) hit = mainWord;
      }
      if (hit) {
        var end = i + hit.surface.length;
        if (hit.func) {
          var mainInfo = hit.kind === 'auxv' ? AUXV_MAIN[hit.surface] : null;
          if (mainInfo) {
            tokens.push({
              t: hit.surface, s: i, e: end, kind: 'word', word: null,
              pos: '动词', base: mainInfo[0], baseKana: mainInfo[1],
              reading: hit.surface, stemType: '', type: 'verb', meaning: mainInfo[2]
            });
            i = end;
            continue;
          }
          tokens.push({
            t: hit.surface,
            s: i,
            e: end,
            kind: hit.kind === 'part' ? 'part' : (hit.kind === 'conj' ? 'conj' : (hit.kind === 'cop' ? 'cop' : hit.kind)),
            pos: hit.pos,
            meaning: hit.meaning,
            func: true
          });
          i = end;
          continue;
        }
        var tok = {
          t: src.slice(i, end),
          s: i,
          e: end,
          kind: 'word',
          word: hit.word,
          pos: hit.word ? hit.word.pos : '',
          base: hit.baseSpelling,
          baseKana: hit.baseKana,
          reading: hit.reading,
          stemType: hit.stemType,
          type: hit.type
        };
        /* 假名写法命中且非活用形：以假名为原形展示，同时保留汉字写法
         * 例：とても（迚も）、つもり（積もり）、この（此の） */
        if (hit.kanaAlias && !hit.stemType && hit.type !== 'verb' && hit.type !== 'adj') {
          tok.base = hit.surface;
          tok.baseKana = hit.surface;
          tok.reading = hit.surface;
          if (hit.baseSpelling !== hit.surface) tok.kanjiForm = hit.baseSpelling;
        }
        tokens.push(tok);

        /* 单字汉字词后紧跟汉字、且合并形式不在词库时（山田・東京），
         * 按未收录专名整体合并，避免逐字切割；仍不虚构释义。 */
        if (hit.type === 'noun' && !hit.stemType && end - i === 1 && isKanji(tok.t)) {
          var pEnd = end;
          while (pEnd < src.length && isKanji(src.charAt(pEnd))) {
            var nh = matchAt(bucket, src, pEnd, 'word');
            if (nh && (nh.size >= 2 || nh.stemType || nh.type === 'verb' || nh.type === 'adj')) break;
            pEnd++;
          }
          if (pEnd > end) {
            tok.t = src.slice(i, pEnd);
            tok.e = pEnd;
            tok.kind = 'unk';
            tok.word = null;
            tok.pos = '专有名词（未收录）';
            tok.base = '';
            tok.baseKana = '';
            tok.reading = '';
            tok.stemType = '';
            tok.type = 'proper';
            i = pEnd;
            continue;
          }
        }

        /* 片假名长串若整体不在词库（ピアニスト），按外来语整体合并，
         * 避免只命中前段短词后把剩余部分切碎。 */
        if (!hit.stemType && tok.type !== 'verb' && tok.type !== 'adj' &&
            isKata(tok.t.charAt(0)) && /^[\u30a0-\u30ffー]+$/.test(tok.t)) {
          var qEnd = end;
          while (qEnd < src.length && isKata(src.charAt(qEnd))) qEnd++;
          if (qEnd > end) {
            tok.t = src.slice(i, qEnd);
            tok.e = qEnd;
            tok.kind = 'unk';
            tok.word = null;
            tok.pos = '外来语（未收录）';
            tok.base = '';
            tok.baseKana = '';
            tok.reading = '';
            tok.type = 'kata';
            i = qEnd;
            continue;
          }
        }

        /* 活用词允许后续助动词粘附；辞书形也允许（やさしい＋です） */
        var chainType = hit.stemType ? hit.type : ((hit.type === 'verb' || hit.type === 'adj') ? hit.type : '');
        if (!chainType && /サ変/.test(tok.pos || '') && src.charAt(end) === 'し') chainType = 'suru';
        var j = end;
        var guard = 0;
        while (chainType && guard++ < 6) {
          if (j >= src.length || isPunct(src.charAt(j)) || /\s/.test(src.charAt(j))) break;
          /* な形容词的「に」「な」不能吞掉后续的 なる／する：
           * 賑やかになってきた → 賑やか｜に｜なってきた；
           * 静かになる → 静か｜に｜なる（否则会切出「静かにな＋る」）。 */
          if (chainType === 'nadj' &&
              /^(に|な)(なっ|なり|なる|なら|なれ|なろ|し|す|する|すれ|さ|せ)/.test(src.slice(j))) break;
          /* サ変未然形「さ」＋れる／られる／せる／させる：并入动词词干，
           * 否则「さ」会被当成终助词，被动链断裂（許される、愛される）。 */
          if (chainType === 'verb' && src.charAt(j) === 'さ' &&
              /^(れる|られ|せる|させ)/.test(src.slice(j + 1))) {
            tok.t = src.slice(i, j + 1);
            tok.e = j + 1;
            if (tok.reading) tok.reading += 'さ';
            j++;
            continue;
          }
          var aux = matchSuffix(bucket, src, j, chainType);
          if (!aux) break;
          tokens.push({
            t: aux.surface,
            s: j,
            e: j + aux.surface.length,
            kind: aux.kind === 'cop' ? 'cop' : (aux.kind === 'auxv' ? 'auxv' : 'aux'),
            pos: aux.pos,
            meaning: aux.meaning,
            func: true
          });
          j += aux.surface.length;
        }
        i = j;
        continue;
      }

      /* 未收录：按文字种类聚成一段，保持可点击但不虚构释义 */
      var k = i + 1;
      if (isKanji(ch)) {
        /* 不在词库的汉字串在遇到动词/形容词词干处断开，
         * 避免把「曲」和「弾いた」并成「曲弾」而丢失活用链。 */
        while (k < src.length && isKanji(src.charAt(k))) {
          var nk = matchAt(bucket, src, k, 'word');
          if (nk && (nk.stemType || nk.type === 'verb' || nk.type === 'adj')) break;
          k++;
        }
        k = hiraRunEnd(src, k);
      } else if (isKata(ch)) {
        while (k < src.length && isKata(src.charAt(k))) k++;
      } else if (isHira(ch)) {
        while (k < src.length && isHira(src.charAt(k)) && !matchBest(bucket, src, k)) k++;
      }
      tokens.push({
        t: src.slice(i, k), s: i, e: k, kind: 'unk',
        pos: isKata(ch) ? '外来语（未收录）' : '未收录词',
        reading: '', meaning: ''
      });
      i = k;
    }
    return tokens;
  }

  function tokenizeEn(text) {
    var src = String(text || '');
    var tokens = [];
    var re = /[A-Za-z0-9'’\-]+|[^\sA-Za-z0-9]/g;
    var m;
    while ((m = re.exec(src))) {
      var t = m[0];
      var start = m.index;
      if (/^\s$/.test(t)) continue;
      if (/^[A-Za-z0-9'’\-]+$/.test(t)) {
        tokens.push({
          t: t, s: start, e: start + t.length, kind: 'word',
          pos: '', reading: '', base: t, type: 'en'
        });
      } else {
        tokens.push({ t: t, s: start, e: start + t.length, kind: 'punct', pos: '标点' });
      }
    }
    return tokens;
  }

  function tokenize(text, lang) {
    return (lang === 'en') ? tokenizeEn(text) : tokenizeJa(text);
  }

  /* ------------------------------ 组词 ------------------------------ */
  /* 内容词与其后的助动词合成一个可点击单位；助词/接续词独立。 */
  function group(tokens, text) {
    var out = [];
    var i = 0;
    while (i < tokens.length) {
      var t = tokens[i];
      if (t.kind === 'punct') {
        out.push({
          id: 'g' + out.length, start: t.s, end: t.e, surface: t.t,
          kind: 'punct', word: null, tokens: [t], clickable: false
        });
        i++;
        continue;
      }
      if (t.kind === 'word') {
        var arr = [t];
        var j = i + 1;
        while (j < tokens.length && (tokens[j].kind === 'aux' || tokens[j].kind === 'auxv' || tokens[j].kind === 'cop')) {
          arr.push(tokens[j]);
          j++;
        }
        var surface = arr.map(function (x) { return x.t; }).join('');
        out.push({
          id: 'g' + out.length,
          start: t.s,
          end: arr[arr.length - 1].e,
          surface: surface,
          kind: 'word',
          word: t.word || null,
          base: t.base || t.t,
          baseKana: t.baseKana || '',
          kanjiForm: t.kanjiForm || '',
          reading: readingOf(t, arr),
          type: t.type,
          stemType: t.stemType,
          infl: inflOf(t, arr),
          tokens: arr,
          clickable: true
        });
        i = j;
        continue;
      }
      if (t.kind === 'unk') {
        out.push({
          id: 'g' + out.length, start: t.s, end: t.e, surface: t.t,
          kind: 'unk', word: null, pos: t.pos, clickable: true, tokens: [t]
        });
        i++;
        continue;
      }
      out.push({
        id: 'g' + out.length, start: t.s, end: t.e, surface: t.t,
        kind: t.kind, word: null, pos: t.pos, meaning: t.meaning,
        func: !!t.func, clickable: true, tokens: [t]
      });
      i++;
    }
    return out;
  }

  function readingOf(t, arr) {
    var r = t.reading || '';
    if (!r) return '';
    for (var i = 1; i < arr.length; i++) r += arr[i].t;
    /* カ変：来ない/来なかった 读作 こ */
    if (arr.length > 1 && t.baseKana === 'くる' && /^(ない|なかった|なくて|ず|ずに|ぬ)/.test(arr[1].t)) {
      r = 'こ' + arr[1].t;
      for (var k = 2; k < arr.length; k++) r += arr[k].t;
    }
    /* 来ます/来た 读作 き */
    if (arr.length > 1 && t.baseKana === 'くる' && /^(ます|ました|て|た|ています|ている|たい)/.test(arr[1].t)) {
      r = 'き' + arr[1].t;
      for (var m = 2; m < arr.length; m++) r += arr[m].t;
    }
    return r;
  }

  function inflOf(t, arr) {
    if (!arr.length || arr.length === 1) return null;
    var suffixes = arr.slice(1).map(function (x) { return x.t; }).join('');
    var base = t.base || t.t;
    var note = '';
    var st = t.stemType || '';
    if (st === 'masu' || /ます|ました|ません|ましょう/.test(suffixes)) note = '礼貌体（ます形）';
    else if (/て|で/.test(suffixes) && !/てください|ている|ています|てしま|ておく|てみる/.test(suffixes)) note = 'て形（连接/请求）';
    else if (/た|った|いた|いだ|した|んだ/.test(suffixes)) note = '过去式（た形）';
    else if (/ない|なかった|なく/.test(suffixes)) note = '否定形（ない形）';
    else if (/たい|たかった/.test(suffixes)) note = '愿望形（たい形）';
    else if (/れる|られる/.test(suffixes)) note = '被动/可能形';
    else if (/せる|させる/.test(suffixes)) note = '使役形';
    else if (/ば|たら|なら/.test(suffixes)) note = '条件形';
    else if (/う|よう/.test(suffixes)) note = '意志形';
    else if (/そう|らしい|みたい/.test(suffixes)) note = '推测/传闻';
    else note = '活用形';
    return { surface: base + ' → ' + (t.t) + suffixes, base: base, suffix: suffixes, note: note };
  }

  /* ------------------------------ 目标词定位 ------------------------------ */
  /* 返回 fill 目标 group 下标；匹配词 id、辞书形、假名或活用词干。 */
  function findTarget(groups, word) {
    if (!word) return -1;
    var i;
    for (i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (g.word && g.word.id === word.id) return i;
    }
    for (i = 0; i < groups.length; i++) {
      var h = groups[i];
      if (h.word && h.word.spelling === word.spelling) return i;
    }
    if (word.kana) {
      for (i = 0; i < groups.length; i++) {
        var g3 = groups[i];
        if (g3.word && g3.word.kana === word.kana && g3.kind === 'word') {
          /* 假名同形时优先 居る 之类的常用词 */
          if (g3.word.spelling === word.spelling) return i;
        }
      }
    }
    for (i = 0; i < groups.length; i++) {
      var g4 = groups[i];
      if (g4.kind !== 'word') continue;
      if (g4.base === word.spelling) return i;
      if (g4.baseKana && g4.baseKana === word.kana) return i;
    }
    return -1;
  }

  /* 释义筛选：只取中文义项、去重合并、按词性优先排序，原始数据不做修改 */
  var CJK_RE = /[\u4e00-\u9fff]/;
  function cleanDef(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().replace(/[。．.；;、,，]+$/, '');
  }
  function firstGloss(s) {
    var t = cleanDef(s);
    return t ? cleanDef(t.split(/[;；]/)[0]) : '';
  }
  function normPos(p) {
    return String(p || '').replace(/（[^）]*）|\([^)]*\)/g, '').trim();
  }
  function posMatch(a, b) {
    var x = normPos(a), y = normPos(b);
    if (!x || !y) return false;
    return x === y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0;
  }
  function senseView(w, opts) {
    opts = opts || {};
    var raw = (w && w.senses) || [];
    var list = [];
    var fallback = '';
    raw.forEach(function (s) {
      var zh = cleanDef(s.defZh);
      var other = cleanDef(s.defEn || s.def);
      var pick = '';
      if (zh && CJK_RE.test(zh)) pick = zh;
      else if (!zh && other && CJK_RE.test(other)) pick = other;
      if (!pick) {
        if (!fallback) fallback = firstGloss(zh || other);
        return;
      }
      list.push({ pos: s.pos || '', def: pick });
    });
    /* 相同或包含关系的释义合并，保留信息更完整的一条 */
    var uniq = [];
    list.forEach(function (it) {
      var key = it.def.replace(/[\s。．.;；、,，()（）]/g, '');
      for (var i = 0; i < uniq.length; i++) {
        var a = uniq[i].def, b = it.def;
        if (a.replace(/[\s。．.;；、,，()（）]/g, '') === key) return;
        if (b.length > a.length && b.indexOf(a) >= 0 && a.length >= 2) { uniq[i] = it; return; }
        if (a.length > b.length && a.indexOf(b) >= 0 && b.length >= 2) return;
      }
      uniq.push(it);
    });
    /* 当前词性一致的义项优先，其余保持词典顺序 */
    var pos = opts.pos || (w && w.pos) || '';
    if (pos && uniq.length > 1) {
      var match = [], rest = [];
      uniq.forEach(function (it) { (posMatch(it.pos, pos) ? match : rest).push(it); });
      if (match.length && rest.length) uniq = match.concat(rest);
    }
    return { list: uniq, fallback: uniq.length ? '' : fallback };
  }
  function primaryDef(w, pos) {
    var v = senseView(w, { pos: pos });
    return v.list.length ? v.list[0].def : (v.fallback || '');
  }

  /* 词条信息：词库词 + 功能词 + 未收录 */
  function infoOfGroup(g) {
    if (!g) return null;
    var w = g.word;
    var prog = null;
    if (w && S) prog = S.progOrNull(w.id);
    var level = w ? w.level : '';
    var dictNames = [];
    if (w && w.dicts && S) {
      w.dicts.forEach(function (id) {
        var d = S.dict(id);
        if (d && dictNames.indexOf(d.name) < 0) dictNames.push(d.name);
      });
    }
    var senses = (w && w.senses) ? w.senses.map(function (s) {
      return {
        pos: s.pos || '',
        def: s.defZh || s.defEn || s.def || '',
        defZh: s.defZh || '',
        defEn: s.defEn || ''
      };
    }) : [];
    var view = senseView(w, { pos: (w && w.pos) || g.pos || '' });
    var mastery = '未学习';
    if (prog && prog.state === 'mastered') mastery = '已掌握';
    else if (prog && prog.state === 'learning') mastery = '学习中';
    return {
      surface: g.surface,
      base: g.base || (w ? w.spelling : g.surface),
      kanji: g.kanjiForm || '',
      reading: g.reading || (w && w.kana) || '',
      pos: (w && w.pos) || g.pos || '',
      meaning: view.list.length ? view.list[0].def : (view.fallback || g.meaning || ''),
      senses: senses,
      level: level,
      dicts: dictNames,
      mastery: mastery,
      infl: g.infl,
      type: g.kind,
      note: g.kind === 'unk' ? '该词尚未收录进本地词库，暂不提供释义。' : ''
    };
  }

  /* 朗读用发音：助词按口语读音输出，避免 TTS 把「は」读成 ha、「を」读成 wo。
   * 只用于语音合成，不改变页面显示与语法分析。 */
  var PART_SAY = { 'は': 'わ', 'へ': 'え', 'を': 'お' };
  function sayOf(g) {
    if (!g) return '';
    var out;
    if (g.kind === 'word') {
      out = g.reading || (g.word && g.word.kana) || g.surface || '';
    } else if (g.tokens && g.tokens.length) {
      out = g.tokens.map(function (t) {
        return (t.kind === 'part' && PART_SAY[t.t]) ? PART_SAY[t.t] : t.t;
      }).join('');
    } else {
      out = g.surface || '';
    }
    return W.Audio && W.Audio.jaPron ? W.Audio.jaPron(out) : out;
  }

  /* 整句朗读文本：保留原文汉字与标点（TTS 依靠汉字取词、依靠标点断句，
   * 整句换成假名会失去词界与语调，听起来前后衔接生硬）；仅把助词/助动词
   * 改成口语实际读音（は→わ、へ→え、を→お）。mask(gi, g) 可返回替换文本，
   * 用于把未作答的目标词遮成「何々」。返回 spans 供逐词高亮使用。 */
  function sentenceSay(text, mask) {
    var src = String(text || '');
    var spans = [];
    if (!src) return { text: '', spans: spans };
    var gs = group(tokenize(src, 'ja'), src);
    var out = '';
    var cursor = 0;
    for (var i = 0; i < gs.length; i++) {
      var g = gs[i];
      if (!g || !g.surface) continue;
      if (typeof g.start === 'number' && typeof g.end === 'number' && g.end > g.start && g.start >= cursor) {
        if (g.start > cursor) out += src.slice(cursor, g.start);
        cursor = g.end;
      }
      var piece = mask ? mask(i, g) : '';
      if (!piece) {
        piece = (g.kind === 'word' || g.kind === 'unk' || g.kind === 'punct') ? g.surface : sayOf(g);
      }
      if (!piece) continue;
      spans.push({ start: out.length, end: out.length + piece.length, gi: i });
      out += piece;
    }
    if (cursor < src.length) out += src.slice(cursor);
    return { text: out, spans: spans };
  }

  W.JaSeg = {
    tokenize: tokenize,
    group: group,
    findTarget: findTarget,
    infoOfGroup: infoOfGroup,
    senseView: senseView,
    primaryDef: primaryDef,
    sayOf: sayOf,
    sentenceSay: sentenceSay,
    funcInfo: function (surface) { return FUNC_MAP[surface] || null; },
    reset: reset
  };
})(window.WF = window.WF || {});
