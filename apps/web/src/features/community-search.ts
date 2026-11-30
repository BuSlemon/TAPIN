/* 社区动态搜索：字、词直配，空格与标点容错，错位补字，并支持拼音、
 * 假名（平假名 / 片假名）与罗马音之间的互通检索。帖子数量不大，
 * 这里用轻量的本地索引同步计算，不引入网络请求。 */

import { pinyin } from 'pinyin-pro';
import {
  COMMUNITY_TOPIC_LABELS
} from '../infrastructure/local/community';
import type { CommunityPost } from '../infrastructure/local/community';

export interface CommunitySearchHit {
  post: CommunityPost;
  score: number;
}

export interface CommunityHighlightPart {
  text: string;
  hit: boolean;
}

interface PostIndex {
  /** 正文 + 话题名的紧凑文本。 */
  raw: string;
  /** 只含正文的紧凑文本，用于错位（隔字）匹配。 */
  bodyRaw: string;
  pinyin: string;
  pinyinLoose: string;
  initials: string;
  kanaFolded: string;
  romaji: string;
  romajiLoose: string;
}

interface QueryIndex {
  raw: string;
  kanaFolded: string;
  latin: string;
  latinLoose: string;
  romaji: string;
  romajiLoose: string;
  hasHan: boolean;
  hasKana: boolean;
}

const HAN_RE = /\p{Script=Han}/u;
const KANA_RE = /[\u3040-\u30ff\u31f0-\u31ff]/;
const LATIN_RE = /[a-z]/i;
const NOISE_RE = /[\s\u3000\p{P}\p{S}]+/gu;

const KANA_ROMAJI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  ゔ: 'vu', ゐ: 'i', ゑ: 'e', ゕ: 'ka', ゖ: 'ke',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゎ: 'wa',
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  しぇ: 'she', じぇ: 'je', ちぇ: 'che',
  てぃ: 'ti', でぃ: 'di',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo',
  つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
  いぇ: 'ye'
};

/** 去掉拉丁字母上的声调符号，但保留日文浊音等组合符号。 */
function stripLatinMarks(value: string): string {
  return value
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/([a-zA-Z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC');
}

/** 片假名折叠为平假名，便于两种假名互搜。 */
function foldKatakana(value: string): string {
  return value
    .replace(/[\u30a1-\u30f6]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0x60)
    )
    .replace(/[\u30f7-\u30fa]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0x30f7 + 0x308f)
    )
    .replace(/\u30fd/g, '\u309d')
    .replace(/\u30fe/g, '\u309e');
}

export function compactCommunityText(value: string): string {
  return stripLatinMarks(value).toLowerCase().replace(NOISE_RE, '');
}

/** 假名逐字转写为罗马音（Hepburn），非假名字符原样保留。 */
export function kanaToRomaji(value: string): string {
  const kana = foldKatakana(stripLatinMarks(value)).toLowerCase();
  let result = '';

  for (let index = 0; index < kana.length; index += 1) {
    const char = kana[index];

    if (char === 'っ') {
      const pair = kana.slice(index + 1, index + 3);
      const next = KANA_ROMAJI[pair] ?? KANA_ROMAJI[kana[index + 1]] ?? '';
      if (next) result += next[0];
      continue;
    }

    if (char === 'ー') {
      const vowel = result.match(/[aeiou]$/);
      if (vowel) result += vowel[0];
      continue;
    }

    const pair = kana.slice(index, index + 2);
    if (KANA_ROMAJI[pair]) {
      result += KANA_ROMAJI[pair];
      index += 1;
      continue;
    }

    result += KANA_ROMAJI[char] ?? char;
  }

  return result;
}

/** 罗马音的宽松形态：训令式转赫本式，长音合并，方便模糊命中。 */
function looseRomaji(value: string): string {
  return value
    .replace(/sya/g, 'sha')
    .replace(/syu/g, 'shu')
    .replace(/syo/g, 'sho')
    .replace(/tya/g, 'cha')
    .replace(/tyu/g, 'chu')
    .replace(/tyo/g, 'cho')
    .replace(/zya/g, 'ja')
    .replace(/zyu/g, 'ju')
    .replace(/zyo/g, 'jo')
    .replace(/si/g, 'shi')
    .replace(/ti/g, 'chi')
    .replace(/tu/g, 'tsu')
    .replace(/hu/g, 'fu')
    .replace(/zi/g, 'ji')
    .replace(/du/g, 'zu')
    .replace(/aa/g, 'a')
    .replace(/ii/g, 'i')
    .replace(/uu/g, 'u')
    .replace(/ee/g, 'e')
    .replace(/oo/g, 'o')
    .replace(/ou/g, 'o');
}

const postIndexCache = new WeakMap<CommunityPost, PostIndex>();

function buildPostIndex(post: CommunityPost): PostIndex {
  const cached = postIndexCache.get(post);
  if (cached) return cached;

  const body = post.body;
  const syllables = pinyin(body, {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive',
    v: true
  });
  const initials = pinyin(body, {
    toneType: 'none',
    type: 'array',
    pattern: 'first',
    nonZh: 'consecutive',
    v: true
  });
  const pinyinFull = compactCommunityText(syllables.join(''));
  const romaji = compactCommunityText(kanaToRomaji(body));

  const index: PostIndex = {
    raw: compactCommunityText(
      `${body}\n${COMMUNITY_TOPIC_LABELS[post.topic]}`
    ),
    bodyRaw: compactCommunityText(body),
    pinyin: pinyinFull,
    pinyinLoose: pinyinFull.replace(/v/g, 'u'),
    initials: compactCommunityText(initials.join('')),
    kanaFolded: compactCommunityText(foldKatakana(body)),
    romaji,
    romajiLoose: looseRomaji(romaji)
  };
  postIndexCache.set(post, index);
  return index;
}

function buildQuery(query: string): QueryIndex {
  const raw = compactCommunityText(query);
  const hasKana = KANA_RE.test(query);
  const hasHan = HAN_RE.test(query);
  const romaji = hasKana ? compactCommunityText(kanaToRomaji(query)) : '';
  const latin = LATIN_RE.test(query)
    ? raw.replace(/[0-9]/g, '')
    : '';

  return {
    raw,
    kanaFolded: compactCommunityText(foldKatakana(query)),
    latin,
    latinLoose: looseRomaji(latin),
    romaji,
    romajiLoose: looseRomaji(romaji),
    hasHan,
    hasKana
  };
}

/** 顺序错位匹配：查询字符按顺序出现在正文中，中间允许隔字。 */
function orderedSubsequenceRatio(haystack: string, needle: string): number {
  if (!haystack || !needle || needle.length > haystack.length) return 0;
  let cursor = 0;
  let gaps = 0;
  let previous = -1;

  for (const char of needle) {
    const found = haystack.indexOf(char, cursor);
    if (found < 0) return 0;
    if (previous >= 0) gaps += found - previous - 1;
    previous = found;
    cursor = found + 1;
  }

  return 1 / (1 + gaps * 0.4);
}

/** 乱序错位匹配：查询字符在正文中都存在（允许顺序颠倒）。 */
function unorderedMatch(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const pool = new Map<string, number>();
  for (const char of haystack) {
    pool.set(char, (pool.get(char) ?? 0) + 1);
  }
  for (const char of needle) {
    const left = pool.get(char) ?? 0;
    if (!left) return false;
    pool.set(char, left - 1);
  }
  return true;
}

function scorePost(index: PostIndex, query: QueryIndex): number {
  if (!query.raw) return 1;
  let best = 0;
  const consider = (score: number) => {
    if (score > best) best = score;
  };

  if (index.raw.includes(query.raw)) consider(120);
  if (query.hasKana && query.kanaFolded && index.kanaFolded.includes(query.kanaFolded)) {
    consider(112);
  }

  if (query.latin.length >= 2) {
    if (index.pinyin.includes(query.latin)) consider(96);
    if (index.pinyinLoose.includes(query.latin)) consider(92);
    if (index.initials.includes(query.latin)) consider(84);
    if (index.romaji.includes(query.latin)) consider(90);
    if (index.romajiLoose.includes(query.latin)) consider(86);
    if (query.latinLoose && index.romaji.includes(query.latinLoose)) consider(88);
    if (query.latinLoose && index.romajiLoose.includes(query.latinLoose)) consider(85);
  }

  if (query.romaji.length >= 2) {
    if (index.romaji.includes(query.romaji)) consider(108);
    if (index.romajiLoose.includes(query.romaji)) consider(104);
    if (query.romajiLoose && index.romajiLoose.includes(query.romajiLoose)) {
      consider(100);
    }
    if (query.romajiLoose && index.romaji.includes(query.romajiLoose)) {
      consider(98);
    }
  }

  if (best < 120 && (query.hasHan || query.hasKana) && query.raw.length >= 2) {
    const ratio = orderedSubsequenceRatio(index.bodyRaw, query.raw);
    if (ratio > 0) {
      consider(50 + Math.round(12 * ratio));
    } else if (query.raw.length <= 6 && unorderedMatch(index.bodyRaw, query.raw)) {
      consider(32);
    }
  }

  return best;
}

/** 在全部帖子中搜索，返回按匹配度降序排列的命中项。 */
export function searchCommunityPosts(
  posts: CommunityPost[],
  query: string
): CommunitySearchHit[] {
  const parsed = buildQuery(query);
  if (!parsed.raw) {
    return posts.map((post) => ({ post, score: 0 }));
  }

  const hits: CommunitySearchHit[] = [];
  for (const post of posts) {
    const score = scorePost(buildPostIndex(post), parsed);
    if (score > 0) hits.push({ post, score });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits;
}

/** 为正文切出可直接高亮的片段；拼音、假名转写等间接命中不高亮。 */
export function splitCommunityHighlight(
  text: string,
  query: string
): CommunityHighlightPart[] {
  const raw = compactCommunityText(query).slice(0, 40);
  const plain: CommunityHighlightPart[] = [{ text, hit: false }];
  if (!raw) return plain;

  const chars = Array.from(raw).map((char) =>
    char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const pattern = new RegExp(
    chars.join('[\\s\\u3000\\p{P}\\p{S}]{0,3}'),
    'giu'
  );

  const parts: CommunityHighlightPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      parts.push({ text: text.slice(cursor, start), hit: false });
    }
    parts.push({ text: match[0], hit: true });
    cursor = start + match[0].length;
  }

  if (!parts.length) return plain;
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), hit: false });
  }
  return parts;
}
