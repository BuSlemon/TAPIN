/* TAPIN 辞书引擎｜文字层
 * 简繁 / 中日汉字关联（Unihan 18.0.0）、假名折叠、罗马音双向转换。
 */
(function (W) {
  'use strict';

  var D = W.WF && W.WF.DictEngine;
  if (!D) return;

  /* 数据文件挂载在 WF.DICT_CJK（见 data/dict-cjk-map.js 生成头）。 */
  var RAW = (W.WF && W.WF.DICT_CJK) || null;
  var ready = false;
  var foldMap = Object.create(null);
  var groupMap = Object.create(null);
  var s2t = Object.create(null);
  var t2s = Object.create(null);
  var onMap = Object.create(null);
  var kunMap = Object.create(null);

  function parseMap(str) {
    var out = Object.create(null);
    String(str || '').split(';').forEach(function (pair) {
      var i = pair.indexOf(':');
      if (i <= 0) return;
      out[pair.slice(0, i)] = pair.slice(i + 1);
    });
    return out;
  }

  function init() {
    if (ready) return;
    ready = true;
    if (!RAW) {
      D.log.warn('CJK_DATA_MISSING', '未加载 data/dict-cjk-map.js，简繁与中日汉字关联不可用');
      return;
    }
    (RAW.groups || []).forEach(function (g) {
      var chars = Array.from(g);
      if (!chars.length) return;
      chars.forEach(function (ch) {
        groupMap[ch] = chars;
        /* 组内以码位最小字为规范形，避免不同来源折叠结果不一致 */
        if (!foldMap[ch]) foldMap[ch] = chars[0];
      });
    });
    s2t = parseMap(RAW.s2t);
    t2s = parseMap(RAW.t2s);
    onMap = parseMap(RAW.on);
    kunMap = parseMap(RAW.kun);
    D.log.info('CJK_READY', '汉字关联表就绪', {
      version: RAW.version,
      groups: (RAW.groups || []).length
    });
  }

  function fold(text) {
    init();
    var s = String(text == null ? '' : text);
    var out = '';
    Array.from(s).forEach(function (ch) { out += foldMap[ch] || ch; });
    return out;
  }

  function convert(text, map) {
    init();
    var out = '';
    Array.from(String(text == null ? '' : text)).forEach(function (ch) { out += map[ch] || ch; });
    return out;
  }

  function toSimp(text) { return convert(text, t2s); }
  function toTrad(text) { return convert(text, s2t); }

  function variantsOf(ch) {
    init();
    return (groupMap[ch] || [ch]).slice();
  }

  function readingsOf(ch) {
    init();
    var on = onMap[ch] ? onMap[ch].split(',').filter(Boolean) : [];
    var kun = kunMap[ch] ? kunMap[ch].split(',').filter(Boolean) : [];
    return {
      on: on,
      kun: kun,
      onPlain: on.map(function (x) { return x.replace(/\./g, ''); }),
      kunPlain: kun.map(function (x) { return x.replace(/\./g, ''); })
    };
  }

  /* ------------------------------ 假名 ------------------------------ */
  function kataToHira(s) {
    return String(s == null ? '' : s).replace(/[\u30A1-\u30F6]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0x60);
    });
  }
  function hiraToKata(s) {
    return String(s == null ? '' : s).replace(/[\u3041-\u3096]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) + 0x60);
    });
  }
  function foldKana(s) {
    return D.text.key(kataToHira(s)).replace(/[\s\u3000]/g, '');
  }
  function stripLong(s) {
    return String(s == null ? '' : s).replace(/[ー－ｰ]/g, '');
  }

  /* ------------------------------ 罗马音 ------------------------------ */
  /* 黑本式为主表；reverse 时额外接受训令式与常见替代拼写。 */
  var SYL = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
    'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
    'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
    'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
    'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
    'わ': 'wa', 'ゐ': 'i', 'ゑ': 'e', 'を': 'o', 'ん': 'n',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
    'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
    'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
    'ゔ': 'vu', 'ゎ': 'wa',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'っ': '',
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
    'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
    'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
    'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
    'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
    'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
    'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
    'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo', 'ふゅ': 'fyu',
    'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo',
    'てぃ': 'ti', 'てゅ': 'tyu', 'でぃ': 'di', 'でゅ': 'dyu',
    'とぅ': 'tu', 'どぅ': 'du', 'しぇ': 'she', 'じぇ': 'je', 'ちぇ': 'che',
    'すぃ': 'si', 'ずぃ': 'zi', 'つぁ': 'tsa', 'つぃ': 'tsi', 'つぇ': 'tse', 'つぉ': 'tso',
    'いぇ': 'ye', 'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
    'くぁ': 'kwa', 'くぃ': 'kwi', 'くぇ': 'kwe', 'くぉ': 'kwo', 'ぐぁ': 'gwa'
  };

  var REV = null;
  function buildReverse() {
    if (REV) return REV;
    REV = Object.create(null);
    Object.keys(SYL).forEach(function (kana) {
      if (kana === 'っ') return;
      var r = SYL[kana];
      if (!REV[r]) REV[r] = kana;
    });
    var alias = {
      si: 'し', ti: 'ち', tu: 'つ', hu: 'ふ', zi: 'じ',
      sya: 'しゃ', syu: 'しゅ', syo: 'しょ',
      tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ',
      zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
      di: 'ぢ', du: 'づ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
      sha: 'しゃ', shu: 'しゅ', sho: 'しょ',
      cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ',
      fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ',
      va: 'ゔぁ', vi: 'ゔぃ', ve: 'ゔぇ', vo: 'ゔぉ',
      ye: 'いぇ', wi: 'うぃ', we: 'うぇ',
      'n\'': 'ん'
    };
    Object.keys(alias).forEach(function (k) { if (!REV[k]) REV[k] = alias[k]; });
    return REV;
  }

  function kanaToRomaji(kana) {
    var s = kataToHira(kana);
    var chars = Array.from(s);
    var out = '';
    var i = 0;
    while (i < chars.length) {
      var ch = chars[i];
      if (ch === 'っ') {
        var next = null;
        var nlen = 1;
        if (i + 2 < chars.length && SYL[chars[i + 1] + chars[i + 2]]) {
          next = SYL[chars[i + 1] + chars[i + 2]];
          nlen = 2;
        } else if (SYL[chars[i + 1]]) {
          next = SYL[chars[i + 1]];
        }
        if (next) {
          var c = next.charAt(0);
          if (next.indexOf('ch') === 0) out += 't';
          else if (c === 'c') out += 't';
          else out += c;
        }
        i++;
        continue;
      }
      if (ch === 'ー' || ch === '－' || ch === 'ｰ') {
        var m = out.match(/[aeiou](?!.*[aeiou])/);
        out += m ? m[0] : '';
        i++;
        continue;
      }
      if (i + 1 < chars.length && SYL[ch + chars[i + 1]]) {
        out += SYL[ch + chars[i + 1]];
        i += 2;
        continue;
      }
      out += SYL[ch] || ch;
      i++;
    }
    return out;
  }

  function normalizeRomaji(s) {
    var x = D.text.compact(s || '')
      .replace(/[āàáâä]/g, 'a').replace(/[īìíîï]/g, 'i')
      .replace(/[ūùúûü]/g, 'u').replace(/[ēèéêë]/g, 'e')
      .replace(/[ōòóôö]/g, 'o')
      .replace(/[’']/g, '');
    x = x.replace(/ou/g, 'o').replace(/oo/g, 'o').replace(/uu/g, 'u')
      .replace(/sh/g, 's').replace(/ch/g, 't').replace(/ts/g, 't')
      .replace(/[^a-z]/g, '');
    return x;
  }

  function romajiVariants(kana) {
    var base = kanaToRomaji(kana);
    var out = [base];
    var kunrei = base
      .replace(/sha/g, 'sya').replace(/shu/g, 'syu').replace(/sho/g, 'syo')
      .replace(/shi/g, 'si').replace(/cha/g, 'tya').replace(/chu/g, 'tyu')
      .replace(/cho/g, 'tyo').replace(/chi/g, 'ti').replace(/tsu/g, 'tu')
      .replace(/fu/g, 'hu').replace(/ja/g, 'zya').replace(/ju/g, 'zyu')
      .replace(/jo/g, 'zyo').replace(/ji/g, 'zi');
    if (kunrei !== base) out.push(kunrei);
    var collapsed = normalizeRomaji(base);
    if (collapsed && out.indexOf(collapsed) < 0) out.push(collapsed);
    return out;
  }

  var SAY = {
    'こんにちは': 'konnichiwa',
    'こんばんは': 'konbanwa',
    'ではない': 'dewanai',
    'ではありません': 'dewaarimasen',
    'ではなく': 'dewanaku'
  };
  function particleRomaji(kana) {
    var h = kataToHira(kana);
    if (SAY[h]) return SAY[h];
    if (h === 'は') return 'wa';
    if (h === 'へ') return 'e';
    if (h === 'を') return 'o';
    if (/^(では|には|とは|からは|までは|へは)/.test(h)) {
      return kanaToRomaji(h).replace(/^deha/, 'dewa').replace(/niwa/, 'niwa');
    }
    return '';
  }

  function romajiToKana(romaji) {
    var rev = buildReverse();
    var s = D.text.compact(romaji || '')
      .replace(/[āàáâä]/g, 'a').replace(/[īìíîï]/g, 'i')
      .replace(/[ūùúûü]/g, 'u').replace(/[ēèéêë]/g, 'e')
      .replace(/[ōòóôö]/g, 'o')
      .replace(/[^a-z']/g, '');
    if (!s) return '';
    var keys = Object.keys(rev).sort(function (a, b) { return b.length - a.length; });
    var out = '';
    var i = 0;
    while (i < s.length) {
      var matched = '';
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (s.substr(i, key.length) === key) { matched = key; break; }
      }
      if (matched) {
        out += rev[matched];
        i += matched.length;
        continue;
      }
      var ch = s.charAt(i);
      if (ch === ch.toUpperCase() || /[bcdfghjklmpqrstvwxyz]/.test(ch)) {
        if (s.charAt(i + 1) === ch && ch !== 'n') { out += 'っ'; i++; continue; }
        if (ch === 'n') { out += 'ん'; i++; continue; }
        return '';
      }
      if (ch === 'n') {
        var nxt = s.charAt(i + 1);
        out += (!nxt || /[^aeiouy]/.test(nxt)) ? 'ん' : 'な';
        i++;
        continue;
      }
      return '';
    }
    return out;
  }

  /* ---------------------- 拼音 / 形近 / 谐音容错（T4） ---------------------- */

  /* 常用拼音音节表：用于把紧凑全拼（nihao）切回音节，从而推导首字母（nh）。 */
  var PINYIN_SYLLABLES = ('a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ' +
    'ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai ' +
    'chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei deng di dia dian ' +
    'diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fo fou fu ga gai ' +
    'gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen ' +
    'heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue ' +
    'jun ka kai kan kang kao ke ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le ' +
    'lei leng li lia lian liang liao lie lin ling liu long lou lu luan lue lun luo lv lve ma mai man mang mao ' +
    'me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang ' +
    'niao nie nin ning niu nong nou nu nuan nue nuo nv nve o ou pa pai pan pang pao pei pen peng pi pian piao ' +
    'pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren ' +
    'reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she ' +
    'shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta ' +
    'tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng ' +
    'wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo ' +
    'yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhen zheng zhi ' +
    'zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo').split(' ');
  var PINYIN_BY_LEN = PINYIN_SYLLABLES.slice().sort(function (a, b) { return b.length - a.length; });

  function pinyinSplit(compact) {
    var s = String(compact == null ? '' : compact).toLowerCase().replace(/[^a-z]/g, '');
    var out = [];
    var i = 0;
    while (i < s.length) {
      var matched = '';
      for (var k = 0; k < PINYIN_BY_LEN.length; k++) {
        var syl = PINYIN_BY_LEN[k];
        if (s.substr(i, syl.length) === syl) { matched = syl; break; }
      }
      if (!matched) matched = s.charAt(i);
      out.push(matched);
      i += matched.length;
    }
    return out;
  }

  /** 首字母：同时支持「ni hao」空格全拼与「nihao」紧凑全拼，返回去重后的候选串。 */
  function pinyinInitials(input) {
    var text = String(input == null ? '' : input).toLowerCase();
    var out = [];
    var seen = Object.create(null);
    function add(value) {
      if (value && !seen[value]) { seen[value] = 1; out.push(value); }
    }
    if (/[\s\u3000]/.test(text)) {
      add(text.split(/[\s\u3000]+/).filter(Boolean).map(function (p) {
        return p.charAt(0);
      }).join(''));
    }
    var compact = D.text.compact(text);
    if (compact) {
      add(pinyinSplit(compact).map(function (p) { return p.charAt(0); }).join(''));
    }
    return out;
  }

  /* 拼音近音归一：zh/z、ch/c、sh/s、ng/n、l/n、ü/v→u，用于谐音与听写误差召回。 */
  function pinyinSound(input) {
    var s = D.text.compact(input);
    if (!s) return '';
    s = s.replace(/zh/g, 'z').replace(/ch/g, 'c').replace(/sh/g, 's')
      .replace(/ng/g, 'n')
      .replace(/[uv]/g, 'u')
      .replace(/l/g, 'n');
    return s.replace(/([a-z])\1+/g, '$1');
  }

  /* 假名谐音归一：小写假名、促音、长音、ぢ/づ、を/ゐ/ゑ、ゔ 等书写差异。 */
  function kanaSound(input) {
    var s = kataToHira(String(input == null ? '' : input));
    if (!s) return '';
    return s
      .replace(/[ぁぃぅぇぉ]/g, function (c) { return 'あいうえお'.charAt('ぁぃぅぇぉ'.indexOf(c)); })
      .replace(/[ゃゅょ]/g, function (c) { return 'やゆよ'.charAt('ゃゅょ'.indexOf(c)); })
      .replace(/ゎ/g, 'わ')
      .replace(/っ/g, '')
      .replace(/[ー―－\-]/g, '')
      .replace(/ぢ/g, 'じ')
      .replace(/づ/g, 'ず')
      .replace(/を/g, 'お')
      .replace(/ゐ/g, 'い')
      .replace(/ゑ/g, 'え')
      .replace(/ゔ/g, 'ぶ');
  }

  /* 英文音近键：ph→f、ck→k、c→k/s、qu→kw、x→ks，去重复字母与词尾静音 e。 */
  function phoneticKey(input) {
    var s = String(input == null ? '' : input).toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return '';
    s = s.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's')
      .replace(/ph/g, 'f')
      .replace(/ck/g, 'k')
      .replace(/qu/g, 'kw')
      .replace(/x/g, 'ks')
      .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
      .replace(/q/g, 'k')
      .replace(/z/g, 's');
    s = s.replace(/([bdfgklmnprstv])\1+/g, '$1');
    if (s.length > 3 && s.charAt(s.length - 1) === 'e') s = s.slice(0, -1);
    return s;
  }

  /* 显式形近组：补充 Unihan 变体表覆盖不到的 日/目、シ/ツ、カ/力 等输入混淆。 */
  var SHAPE_GROUPS = [
    '日目自', '未末', '己已巳', '力カ', '口ロ', '工エ', '二ニ', '千チ', '人入', '八ハ',
    '田由甲申', '午牛', '土士', '木本', '大太', '万方', '白百', 'シツ', 'ソン', 'クワフ',
    'マム', 'ヌス', 'ー一'
  ];
  var shapeMap = null;

  function shapeIndex() {
    if (shapeMap) return shapeMap;
    shapeMap = Object.create(null);
    SHAPE_GROUPS.forEach(function (group) {
      var chars = Array.from(group);
      chars.forEach(function (ch) {
        var list = shapeMap[ch] || (shapeMap[ch] = []);
        chars.forEach(function (other) {
          if (other !== ch && list.indexOf(other) < 0) list.push(other);
        });
      });
    });
    return shapeMap;
  }

  /** 形近变体：对 2-8 字文本逐个字符替换为形近字，供索引精确比对。 */
  function shapeVariants(text, limit) {
    var chars = Array.from(String(text == null ? '' : text));
    var out = [];
    var max = typeof limit === 'number' ? limit : 24;
    if (chars.length < 2 || chars.length > 8) return out;
    var map = shapeIndex();
    for (var i = 0; i < chars.length && out.length < max; i++) {
      var group = map[chars[i]];
      if (!group) continue;
      for (var j = 0; j < group.length && out.length < max; j++) {
        var copy = chars.slice();
        copy[i] = group[j];
        out.push({ text: copy.join(''), from: chars[i], to: group[j] });
      }
    }
    return out;
  }

  D.cjk = {
    init: init,
    fold: fold,
    toSimp: toSimp,
    toTrad: toTrad,
    variantsOf: variantsOf,
    readingsOf: readingsOf,
    isHan: function (ch) { return D.text.RE_HAN.test(ch); },
    hiraToKata: hiraToKata,
    kataToHira: kataToHira,
    foldKana: foldKana,
    stripLong: stripLong,
    kanaToRomaji: kanaToRomaji,
    romajiVariants: romajiVariants,
    normalizeRomaji: normalizeRomaji,
    particleRomaji: particleRomaji,
    romajiToKana: romajiToKana,
    pinyinSplit: pinyinSplit,
    pinyinInitials: pinyinInitials,
    pinyinSound: pinyinSound,
    kanaSound: kanaSound,
    phoneticKey: phoneticKey,
    shapeVariants: shapeVariants,
    meta: function () { return RAW ? { version: RAW.version, generatedAt: RAW.generatedAt } : null; }
  };
})(typeof window !== 'undefined' ? window : global);
