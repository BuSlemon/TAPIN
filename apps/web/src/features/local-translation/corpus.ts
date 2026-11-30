/**
 * 本地语料检索：整句命中优先，其次按「包含 / 被包含 / 二元组相似度」找回最接近的语料句。
 * 只做字符串计算，不访问网络，也不依赖应用运行时。
 */

const PUNCT = /[\s。、！？!?.,，；;：:「」『』（）()［］\[\]【】…—\-~〜·]/g;

export function normalizeSentence(value: string): string {
  return value.replace(PUNCT, '').toLowerCase();
}

function bigrams(value: string): Set<string> {
  const set = new Set<string>();
  for (let index = 0; index < value.length - 1; index += 1) {
    set.add(value.slice(index, index + 2));
  }
  return set;
}

function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const left = bigrams(a);
  const right = bigrams(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const gram of left) {
    if (right.has(gram)) shared += 1;
  }
  return (shared * 2) / (left.size + right.size);
}

/**
 * 在语料句子中找回最接近的一句。
 * - 输入被完整包含：最可信；
 * - 输入包含语料句：按句长加权；
 * - 其余按字符二元组相似度，低于阈值直接放弃。
 */
export function findClosestSentence(input: string, keys: string[]): string {
  const needle = input.trim();
  if (needle.length < 2) return '';
  const head = needle[0];
  let best = '';
  let bestScore = 0;

  for (const key of keys) {
    if (!key || key === needle) continue;
    if (key[0] !== head && !key.includes(needle)) continue;

    let score = 0;
    /* 短词不能被「包含它的长句」扩写成整句（我喜欢你 ≠ 我喜欢你沙龙风的裙子）。 */
    if (key.includes(needle) && needle.length >= 6 && needle.length / key.length >= 0.5) {
      score = 100 + needle.length;
    } else if (needle.includes(key) && key.length >= 6 && key.length / needle.length >= 0.5) {
      score = 60 + key.length;
    } else if (needle.length >= 8) {
      const ratio = dice(needle, key);
      if (ratio >= 0.62) score = ratio * 50;
    }
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }

  return best;
}
