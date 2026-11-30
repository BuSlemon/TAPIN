/* 英语音标音节估算（T3）。
 * 词库只提供单一 IPA、不含音节字段，这里按 IPA 的元音核切分音节，
 * 用于辅助跟读；结果明确标注为「按音标估算」，不写入词库，也不冒充词典数据。
 */

export interface IpaSyllables {
  /** 各音节音标，不含重音符号。 */
  parts: string[];
  /** 主重读音节下标；-1 表示音标中没有重音标记。 */
  stressIndex: number;
}

const VOWEL_UNITS = [
  'iː',
  'ɪ',
  'e',
  'æ',
  'ɑː',
  'ɒ',
  'ɔː',
  'ʊ',
  'uː',
  'ʌ',
  'ɜː',
  'ə',
  'eɪ',
  'aɪ',
  'ɔɪ',
  'aʊ',
  'əʊ',
  'oʊ',
  'ɪə',
  'eə',
  'ʊə',
  'i',
  'u',
  'ɑ',
  'ɔ',
  'ɛ',
  'ɐ',
  'ɚ',
  'ɝ'
].sort((a, b) => b.length - a.length);

const VOWELS = new Set(VOWEL_UNITS);

const CONSONANT_UNITS = ['tʃ', 'dʒ', 'ŋ', 'ʃ', 'ʒ', 'θ', 'ð', 'ɹ', 'ɾ', 'ʔ'].sort(
  (a, b) => b.length - a.length
);

/** 英语允许作音节首的常见辅音串（近似最大节首原则用）。 */
const ONSET_CLUSTERS = new Set([
  'pl', 'pr', 'bl', 'br', 'tr', 'dr', 'kl', 'kr', 'gl', 'gr', 'fl', 'fr',
  'θr', 'ʃr', 'pj', 'bj', 'kj', 'fj', 'vj', 'mj', 'nj', 'lj', 'hj',
  'sp', 'st', 'sk', 'sm', 'sn', 'sw', 'sl', 'tw', 'dw', 'kw', 'gw',
  'spl', 'spr', 'str', 'skr', 'skw', 'spj', 'stj', 'skj'
]);

/** 返回元音间辅音串中可归入下一音节（节首）的单位数。 */
function onsetLength(run: string[]): number {
  for (let size = Math.min(3, run.length); size > 1; size -= 1) {
    if (ONSET_CLUSTERS.has(run.slice(run.length - size).join(''))) return size;
  }
  /* 单个辅音一般可作节首；ŋ 在英语中不作节首，留在前音节韵尾。 */
  return run[run.length - 1] === 'ŋ' ? 0 : 1;
}

function unitize(ipa: string): string[] {
  const units: string[] = [];
  let index = 0;
  while (index < ipa.length) {
    const rest = ipa.slice(index);
    const mark = rest[0];
    if (mark === 'ˈ' || mark === 'ˌ' || mark === '.' || mark === '-') {
      units.push(mark);
      index += 1;
      continue;
    }
    const vowel = VOWEL_UNITS.find((item) => rest.startsWith(item));
    if (vowel) {
      units.push(vowel);
      index += vowel.length;
      continue;
    }
    const consonant = CONSONANT_UNITS.find((item) => rest.startsWith(item));
    if (consonant) {
      units.push(consonant);
      index += consonant.length;
      continue;
    }
    units.push(mark);
    index += 1;
  }
  return units;
}

export function syllabifyIpa(raw: string | null | undefined): IpaSyllables | null {
  if (!raw) return null;
  /* 多读音以逗号 / 分号分隔时只取第一读音。 */
  const primary = String(raw)
    .replace(/^[/[]|[/\]]$/g, '')
    .split(/[,;]/)[0]
    .trim();
  if (!primary) return null;

  const units = unitize(primary);
  const parts: string[] = [];
  let buffer: string[] = [];
  let pendingStress = false;
  let stressIndex = -1;
  let afterVowel = false;

  const flush = () => {
    if (buffer.length > 0) {
      parts.push(buffer.join(''));
      buffer = [];
    }
  };

  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (unit === '.' || unit === '-') {
      flush();
      afterVowel = false;
      continue;
    }
    if (unit === 'ˈ' || unit === 'ˌ') {
      pendingStress = unit === 'ˈ';
      continue;
    }
    if (VOWELS.has(unit)) {
      /* 相邻元音属于不同音节（如 idea /aɪˈdɪə/ 之外的 hiatus 情况）。 */
      if (afterVowel) {
        flush();
        afterVowel = false;
      }
      buffer.push(unit);
      if (pendingStress && stressIndex === -1) stressIndex = parts.length;
      pendingStress = false;
      afterVowel = true;
      continue;
    }

    if (!afterVowel) {
      buffer.push(unit);
      continue;
    }

    /* 元音后的辅音串：先探测到下一个元音，再按近似最大节首原则分配。 */
    const run: string[] = [unit];
    let next = index + 1;
    while (
      next < units.length &&
      !VOWELS.has(units[next]) &&
      units[next] !== 'ˈ' &&
      units[next] !== 'ˌ' &&
      units[next] !== '.' &&
      units[next] !== '-'
    ) {
      run.push(units[next]);
      next += 1;
    }
    const nextIsVowel = next < units.length && VOWELS.has(units[next]);
    if (!nextIsVowel) {
      /* 词尾辅音归入当前音节。 */
      buffer.push(...run);
      afterVowel = false;
      index = next - 1;
      continue;
    }
    const onsetSize = onsetLength(run);
    buffer.push(...run.slice(0, run.length - onsetSize));
    flush();
    buffer.push(...run.slice(run.length - onsetSize));
    afterVowel = false;
    index = next - 1;
  }

  flush();
  if (parts.length === 0) return null;
  return { parts, stressIndex };
}

/** 展示用音节串，如 tiː·tʃə。 */
export function ipaSyllableText(raw: string | null | undefined): string {
  const result = syllabifyIpa(raw);
  return result ? result.parts.join('·') : '';
}
