/**
 * 专有名词 / 别名梗名词典。
 * 仅在规范化后与词条完全一致时命中，避免把普通单词误判成专有名词；
 * 命中后由翻译编排层优先于普通词条输出。
 */

export interface ProperNounEntry {
  id: string;
  zh: string;
  en: string;
  ja?: string;
  /** 日语读音（假名）；与 ja 相同可省略。 */
  reading?: string;
  romaji?: string;
  /** 一句话中文说明，用于词卡释义。 */
  description: string;
  /** 其他正式写法 / 拉丁缩写。 */
  aliases?: string[];
  /** 中文网络别称、梗名。 */
  nicknames?: string[];
}

export interface ProperNounMatch {
  entry: ProperNounEntry;
  matched: string;
}

const NOISE = /[\s!！?？.,，。、·・:：;；'"“”‘’()（）［］\[\]【】{}｛｝~〜\-—–_/\\|&+*#@]+/g;

export function normalizeProperNoun(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(NOISE, '');
}

export const PROPER_NOUNS: ProperNounEntry[] = [
  {
    id: 'sony',
    zh: '索尼',
    en: 'Sony',
    ja: 'ソニー',
    reading: 'ソニー',
    romaji: 'sonii',
    description: 'PlayStation 母公司',
    aliases: ['Sony Group', '索尼互动娱乐'],
    nicknames: ['索狗', '索尼大法']
  },
  {
    id: 'microsoft',
    zh: '微软',
    en: 'Microsoft',
    ja: 'マイクロソフト',
    romaji: 'maikurosofuto',
    description: 'Xbox 与 Windows 厂商',
    nicknames: ['巨硬']
  },
  {
    id: 'nintendo',
    zh: '任天堂',
    en: 'Nintendo',
    ja: '任天堂',
    reading: 'にんてんどう',
    romaji: 'nintendou',
    description: 'Switch 与马力欧厂商',
    nicknames: ['老任', '任地狱']
  },
  {
    id: 'sega',
    zh: '世嘉',
    en: 'SEGA',
    ja: 'セガ',
    reading: 'セガ',
    romaji: 'sega',
    description: 'Mega Drive 与索尼克厂商',
    aliases: ['SEGA Games', '世嘉游戏']
  },
  {
    id: 'ubisoft',
    zh: '育碧',
    en: 'Ubisoft',
    ja: 'ユービーアイソフト',
    romaji: 'yuubiiasofuto',
    description: '刺客信条发行商',
    aliases: ['育碧娱乐'],
    nicknames: ['土豆厂', '阿育']
  },
  {
    id: 'capcom',
    zh: '卡普空',
    en: 'Capcom',
    ja: 'カプコン',
    reading: 'カプコン',
    romaji: 'kapukon',
    description: '生化危机、怪物猎人厂商',
    nicknames: ['卡婊', '动作天尊']
  },
  {
    id: 'konami',
    zh: '科乐美',
    en: 'Konami',
    ja: 'コナミ',
    reading: 'コナミ',
    romaji: 'konami',
    description: '合金装备、实况足球厂商',
    nicknames: ['可乐妹', 'FYK']
  },
  {
    id: 'bandai-namco',
    zh: '万代南梦宫',
    en: 'Bandai Namco',
    ja: 'バンダイナムコ',
    reading: 'バンダイナムコ',
    romaji: 'bandainamuko',
    description: '高达、吃豆人厂商',
    aliases: ['Namco', '南梦宫'],
    nicknames: ['财团B', '万南']
  },
  {
    id: 'square-enix',
    zh: '史克威尔艾尼克斯',
    en: 'Square Enix',
    ja: 'スクウェア・エニックス',
    reading: 'スクウェアエニックス',
    romaji: 'sukueaenikkusu',
    description: '最终幻想、勇者斗恶龙',
    aliases: ['SQUARE ENIX', '史克威尔'],
    nicknames: ['史艾', '手游大厂']
  },
  {
    id: 'blizzard',
    zh: '暴雪娱乐',
    en: 'Blizzard Entertainment',
    ja: 'ブリザード・エンターテインメント',
    reading: 'ブリザード',
    romaji: 'burizaado',
    description: '魔兽世界、守望先锋',
    aliases: ['Blizzard', '暴雪']
  },
  {
    id: 'ea',
    zh: '美国艺电',
    en: 'Electronic Arts',
    ja: 'エレクトロニック・アーツ',
    reading: 'エレクトロニックアーツ',
    romaji: 'erekutoronikku aatsu',
    description: 'FIFA、战地发行商',
    aliases: ['EA', '艺电']
  },
  {
    id: 'activision-blizzard',
    zh: '动视暴雪',
    en: 'Activision Blizzard',
    ja: 'アクティビジョン・ブリザード',
    reading: 'アクティビジョンブリザード',
    romaji: 'akutibijon burizaado',
    description: '使命召唤、魔兽世界',
    nicknames: ['动暴']
  },
  {
    id: 'rockstar',
    zh: 'R星',
    en: 'Rockstar Games',
    ja: 'ロックスター・ゲームス',
    reading: 'ロックスターゲームス',
    romaji: 'rokkusutaa geemusu',
    description: 'GTA、荒野大镖客',
    aliases: ['Rockstar', 'R星游戏'],
    nicknames: ['摇滚星']
  },
  {
    id: 'cdpr',
    zh: 'CD Projekt Red',
    en: 'CD Projekt Red',
    ja: 'CD Projekt Red',
    reading: 'シーディープロジェクトレッド',
    romaji: 'shiidii purojekuto reddo',
    description: '巫师3、赛博朋克2077',
    aliases: ['CDPR', 'CD Projekt'],
    nicknames: ['波兰蠢驴']
  },
  {
    id: 'fromsoftware',
    zh: 'FromSoftware',
    en: 'FromSoftware',
    ja: 'フロム・ソフトウェア',
    reading: 'フロムソフトウェア',
    romaji: 'furomu sofutowea',
    description: '艾尔登法环、黑暗之魂',
    aliases: ['From Software', 'FS社'],
    nicknames: ['魂厂', '老贼厂']
  },
  {
    id: 'mihoyo',
    zh: '米哈游',
    en: 'miHoYo',
    ja: 'miHoYo',
    reading: 'ミホヨ',
    romaji: 'mihoyo',
    description: '原神、崩坏系列',
    aliases: ['HoYoverse', '米哈游网络科技'],
    nicknames: ['米忽悠']
  },
  {
    id: 'tencent-games',
    zh: '腾讯游戏',
    en: 'Tencent Games',
    ja: 'テンセント・ゲームス',
    reading: 'テンセントゲームス',
    romaji: 'tensento geemusu',
    description: '王者荣耀、和平精英',
    aliases: ['腾讯', 'Tencent'],
    nicknames: ['鹅厂']
  },
  {
    id: 'netease-games',
    zh: '网易游戏',
    en: 'NetEase Games',
    ja: 'ネットイース・ゲームス',
    reading: 'ネットイースゲームス',
    romaji: 'nettoiisu geemusu',
    description: '梦幻西游、蛋仔派对',
    aliases: ['网易', 'NetEase']
  },
  {
    id: 'valve',
    zh: '维尔福',
    en: 'Valve',
    ja: 'バルブ',
    reading: 'バルブ',
    romaji: 'barubu',
    description: 'Steam、半条命',
    aliases: ['Valve Corporation', 'V社']
  },
  {
    id: 'epic-games',
    zh: 'Epic Games',
    en: 'Epic Games',
    ja: 'エピックゲームズ',
    reading: 'エピックゲームズ',
    romaji: 'epikku geemuzu',
    description: '虚幻引擎、堡垒之夜',
    aliases: ['Epic'],
    nicknames: ['E宝']
  },
  {
    id: 'bang-dream',
    zh: '邦多利',
    en: 'BanG Dream!',
    ja: 'バンドリ！',
    reading: 'バンドリ',
    romaji: 'bandori',
    description: '少女乐队企划',
    aliases: ['BANG DREAM', 'BanG Dream', 'Bandori', '梦想协奏曲'],
    nicknames: ['邦邦']
  },
  {
    id: 'ave-mujica',
    zh: '母鸡卡',
    en: 'Ave Mujica',
    ja: 'アヴェ・ムジカ',
    reading: 'アヴェムジカ',
    romaji: 'ave mujika',
    description: '《BanG Dream!》乐队',
    aliases: ['AVE MUJICA', '阿贝母鸡卡']
  },
  {
    id: 'mygo',
    zh: 'MyGO!!!!!',
    en: 'MyGO!!!!!',
    ja: 'マイゴ!!!!!',
    reading: 'マイゴ',
    romaji: 'maigo',
    description: '《BanG Dream!》乐队',
    aliases: ['MyGO', 'MyGO!!!!']
  },
  {
    id: 'bocchi-the-rock',
    zh: '孤独摇滚',
    en: 'Bocchi the Rock!',
    ja: 'ぼっち・ざ・ろっく！',
    reading: 'ぼっちざろっく',
    romaji: 'bocchi za rokku',
    description: '后藤一里与结束乐队',
    aliases: ['Bocchi the Rock', 'ぼっちざろっく'],
    nicknames: ['孤摇']
  },
  {
    id: 'k-on',
    zh: '轻音少女',
    en: 'K-On!',
    ja: 'けいおん！',
    reading: 'けいおん',
    romaji: 'keion',
    description: '放学后茶会',
    aliases: ['K-ON', 'KOn', '轻音', '轻音部']
  },
  {
    id: 'love-live',
    zh: 'Love Live!',
    en: 'Love Live!',
    ja: 'ラブライブ！',
    reading: 'ラブライブ',
    romaji: 'rabu raibu',
    description: '学园偶像企划',
    aliases: ['LoveLive', 'ラブライブ', '爱与演唱会']
  },
  {
    id: 'idolmaster',
    zh: '偶像大师',
    en: 'THE iDOLM@STER',
    ja: 'アイドルマスター',
    reading: 'アイドルマスター',
    romaji: 'aidoru masutaa',
    description: '765PRO 偶像企划',
    aliases: ['iDOLM@STER', 'THE IDOLM@STER', 'アイマス', 'imas']
  },
  {
    id: 'hatsune-miku',
    zh: '初音未来',
    en: 'Hatsune Miku',
    ja: '初音ミク',
    reading: 'はつねみく',
    romaji: 'hatsune miku',
    description: 'VOCALOID 虚拟歌手',
    aliases: ['初音', 'Miku'],
    nicknames: ['葱娘']
  },
  {
    id: 'touhou',
    zh: '东方Project',
    en: 'Touhou Project',
    ja: '東方Project',
    reading: 'とうほうプロジェクト',
    romaji: 'touhou purojekuto',
    description: '上海爱丽丝幻乐团',
    aliases: ['Touhou', 'とうほうプロジェクト'],
    nicknames: ['车万']
  },
  {
    id: 'zelda',
    zh: '塞尔达传说',
    en: 'The Legend of Zelda',
    ja: 'ゼルダの伝説',
    reading: 'ゼルダのでんせつ',
    romaji: 'zeruda no densetsu',
    description: '任天堂冒险游戏',
    aliases: ['塞尔达', 'Zelda', 'ゼルダ']
  },
  {
    id: 'mario',
    zh: '超级马力欧',
    en: 'Super Mario',
    ja: 'スーパーマリオ',
    reading: 'スーパーマリオ',
    romaji: 'suupaa mario',
    description: '任天堂平台游戏',
    aliases: ['马力欧', '马里奥', '超级玛丽', 'Super Mario Bros']
  },
  {
    id: 'pokemon',
    zh: '宝可梦',
    en: 'Pokémon',
    ja: 'ポケモン',
    reading: 'ポケモン',
    romaji: 'pokemon',
    description: '皮卡丘与精灵宝可梦',
    aliases: ['Pokemon'],
    nicknames: ['口袋妖怪', '宠物小精灵', '神奇宝贝']
  },
  {
    id: 'genshin',
    zh: '原神',
    en: 'Genshin Impact',
    ja: '原神',
    reading: 'げんしん',
    romaji: 'genshin',
    description: '米哈游开放世界游戏',
    aliases: ['Genshin']
  },
  {
    id: 'honkai-star-rail',
    zh: '崩坏：星穹铁道',
    en: 'Honkai: Star Rail',
    ja: '崩壊：スターレイル',
    reading: 'ほうかいスターレイル',
    romaji: 'houkai sutareiru',
    description: '米哈游回合制 RPG',
    aliases: ['星穹铁道', '星铁', '崩铁', 'Star Rail']
  },
  {
    id: 'blue-archive',
    zh: '蔚蓝档案',
    en: 'Blue Archive',
    ja: 'ブルーアーカイブ',
    reading: 'ブルーアーカイブ',
    romaji: 'buruu aakaibu',
    description: '校园战术 RPG',
    aliases: ['碧蓝档案', '蓝档']
  },
  {
    id: 'arknights',
    zh: '明日方舟',
    en: 'Arknights',
    ja: 'アークナイツ',
    reading: 'アークナイツ',
    romaji: 'aakunaitsu',
    description: '鹰角网络塔防游戏',
    aliases: ['舟游'],
    nicknames: ['粥游']
  },
  {
    id: 'uma-musume',
    zh: '赛马娘',
    en: 'Uma Musume',
    ja: 'ウマ娘',
    reading: 'うまむすめ',
    romaji: 'uma musume',
    description: 'Cygames 育成企划',
    aliases: ['马娘', 'Uma Musume Pretty Derby']
  },
  {
    id: 'fgo',
    zh: 'Fate/Grand Order',
    en: 'Fate/Grand Order',
    ja: 'フェイト/グランドオーダー',
    reading: 'フェイトグランドオーダー',
    romaji: 'feito gurando oodaa',
    description: 'TYPE-MOON 手游',
    aliases: ['FGO', '命运冠位指定']
  },
  {
    id: 'demon-slayer',
    zh: '鬼灭之刃',
    en: 'Demon Slayer',
    ja: '鬼滅の刃',
    reading: 'きめつのやいば',
    romaji: 'kimetsu no yaiba',
    description: '吾峠呼世晴漫画',
    aliases: ['鬼灭', 'Kimetsu no Yaiba']
  },
  {
    id: 'jujutsu-kaisen',
    zh: '咒术回战',
    en: 'Jujutsu Kaisen',
    ja: '呪術廻戦',
    reading: 'じゅじゅつかいせん',
    romaji: 'jujutsu kaisen',
    description: '芥见下下漫画',
    aliases: ['咒回']
  },
  {
    id: 'attack-on-titan',
    zh: '进击的巨人',
    en: 'Attack on Titan',
    ja: '進撃の巨人',
    reading: 'しんげきのきょじん',
    romaji: 'shingeki no kyojin',
    description: '谏山创漫画',
    aliases: ['进巨', 'Shingeki no Kyojin']
  },
  {
    id: 'evangelion',
    zh: '新世纪福音战士',
    en: 'Neon Genesis Evangelion',
    ja: '新世紀エヴァンゲリオン',
    reading: 'しんせいきエヴァンゲリオン',
    romaji: 'shinseiki evangerion',
    description: '庵野秀明动画',
    aliases: ['EVANGELION', '福音战士']
  },
  {
    id: 'doraemon',
    zh: '哆啦A梦',
    en: 'Doraemon',
    ja: 'ドラえもん',
    reading: 'ドラえもん',
    romaji: 'doraemon',
    description: '藤子·F·不二雄漫画',
    nicknames: ['机器猫', '小叮当']
  },
  {
    id: 'detective-conan',
    zh: '名侦探柯南',
    en: 'Detective Conan',
    ja: '名探偵コナン',
    reading: 'めいたんていコナン',
    romaji: 'meitantei konan',
    description: '青山刚昌漫画',
    aliases: ['柯南', 'Case Closed']
  },
  {
    id: 'disney',
    zh: '迪士尼',
    en: 'Disney',
    ja: 'ディズニー',
    reading: 'ディズニー',
    romaji: 'dizunii',
    description: '米老鼠与迪士尼乐园',
    aliases: ['迪斯尼', 'Walt Disney']
  },
  {
    id: 'sanrio',
    zh: '三丽鸥',
    en: 'Sanrio',
    ja: 'サンリオ',
    reading: 'サンリオ',
    romaji: 'sanrio',
    description: 'Hello Kitty 与玉桂狗',
    aliases: ['三丽欧']
  },
  {
    id: 'studio-ghibli',
    zh: '吉卜力工作室',
    en: 'Studio Ghibli',
    ja: 'スタジオジブリ',
    reading: 'スタジオジブリ',
    romaji: 'sutajio jiburi',
    description: '宫崎骏动画',
    aliases: ['吉卜力', 'Ghibli']
  }
];

const PROPER_NOUN_INDEX = new Map<string, ProperNounMatch>();

for (const entry of PROPER_NOUNS) {
  const forms = [
    entry.zh,
    entry.en,
    entry.ja,
    entry.reading,
    entry.romaji,
    ...(entry.aliases ?? []),
    ...(entry.nicknames ?? [])
  ];
  for (const form of forms) {
    if (!form) continue;
    const key = normalizeProperNoun(form);
    if (!key || PROPER_NOUN_INDEX.has(key)) continue;
    PROPER_NOUN_INDEX.set(key, { entry, matched: form });
  }
}

/** 完整匹配专有名词、正式别名或网络梗名；不做模糊匹配。 */
export function lookupProperNoun(query: string): ProperNounMatch | null {
  const key = normalizeProperNoun(query);
  if (key.length < 2 || key.length > 80) return null;
  return PROPER_NOUN_INDEX.get(key) ?? null;
}
