/**
 * 站内知识索引：把词书之外的近义辨析知识合并进题目生成。
 *
 * 数据来源是站内已有的 KB_SYNONYMS（近义词辨析分组），不新建知识库、不改数据格式；
 * 这里只做只读索引，供 questions 引擎在选题、干扰项和例句上复用。
 */

export interface SynonymGroupWord {
  w?: string;
  core?: string;
  scene?: string;
  register?: string;
}

export interface SynonymGroupExample {
  text?: string;
  trans?: string;
  focus?: string;
}

export interface SynonymGroup {
  id?: string;
  lang?: string;
  head?: string;
  level?: string;
  words?: SynonymGroupWord[];
  contrasts?: { a?: string; b?: string }[];
  examples?: SynonymGroupExample[];
}

export interface QuestionKnowledgeExample {
  text: string;
  trans: string;
}

export interface QuestionKnowledge {
  /**
   * 容易混淆的词：同组辨析词与人工标注的对比组。
   * 同组成员是“需要辨析”的关系，不直接当作同义词，避免生成语义错误的近义题。
   */
  confusables(lang: string, spelling: string): string[];
  /** 知识库中为该词准备的例句（带译文，可直接用于语境/填空）。 */
  examples(lang: string, spelling: string, limit?: number): QuestionKnowledgeExample[];
  /** 知识库标注的等级；没有时返回空串。 */
  levelOf(lang: string, spelling: string): string;
}

export const EMPTY_QUESTION_KNOWLEDGE: QuestionKnowledge = {
  confusables: () => [],
  examples: () => [],
  levelOf: () => ''
};

function clean(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim() : '';
}

function keyOf(lang: string, spelling: string): string {
  return `${clean(lang).toLowerCase()}|${clean(spelling).toLowerCase()}`;
}

function pushUnique(target: string[], value: string): void {
  const next = clean(value);
  if (!next) return;
  if (target.some((item) => keyOf('', item) === keyOf('', next))) return;
  target.push(next);
}

interface Entry {
  confusables: string[];
  examples: QuestionKnowledgeExample[];
  level: string;
}

/**
 * 从已有的近义词分组数据建立索引。
 * 输入结构异常时跳过该条，不影响其余数据。
 */
export function createQuestionKnowledge(
  groups: readonly SynonymGroup[] | null | undefined
): QuestionKnowledge {
  const index = new Map<string, Entry>();
  if (!Array.isArray(groups)) return emptyFromMap(index);

  const entryFor = (lang: string, spelling: string): Entry | null => {
    if (!clean(lang) || !clean(spelling)) return null;
    const key = keyOf(lang, spelling);
    let entry = index.get(key);
    if (!entry) {
      entry = { confusables: [], examples: [], level: '' };
      index.set(key, entry);
    }
    return entry;
  };

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const lang = clean(group.lang).toLowerCase();
    if (lang !== 'ja' && lang !== 'en') continue;
    const members = (Array.isArray(group.words) ? group.words : [])
      .map((word: SynonymGroupWord) => clean(word?.w))
      .filter((word: string, at: number, all: string[]) => !!word && all.indexOf(word) === at);
    if (members.length < 2) continue;

    const examples = (Array.isArray(group.examples) ? group.examples : [])
      .map((example: SynonymGroupExample) => ({
        text: clean(example?.text),
        trans: clean(example?.trans),
        focus: clean(example?.focus)
      }))
      .filter((example: { text: string; trans: string }) => !!example.text && !!example.trans);
    const level = clean(group.level);

    for (const word of members) {
      const entry = entryFor(lang, word);
      if (!entry) continue;
      if (level) entry.level = level;
      for (const other of members) {
        if (other === word) continue;
        pushUnique(entry.confusables, other);
      }
      /* contrasts 里成对标注的两个词，是最直接的易混关系。 */
      for (const contrast of Array.isArray(group.contrasts) ? group.contrasts : []) {
        const a = clean(contrast?.a);
        const b = clean(contrast?.b);
        if (a === word && b) pushUnique(entry.confusables, b);
        if (b === word && a) pushUnique(entry.confusables, a);
      }
      for (const example of examples) {
        const focused =
          (example.focus && (example.focus === word || example.focus.includes(word))) ||
          (!example.focus && example.text.includes(word));
        if (!focused) continue;
        if (entry.examples.some((item) => item.text === example.text)) continue;
        if (entry.examples.length >= 3) break;
        entry.examples.push({ text: example.text, trans: example.trans });
      }
    }
  }

  return emptyFromMap(index);
}

function emptyFromMap(index: Map<string, Entry>): QuestionKnowledge {
  const entryOf = (lang: string, spelling: string): Entry | undefined =>
    index.get(keyOf(lang, spelling));
  return {
    confusables(lang, spelling) {
      return entryOf(lang, spelling)?.confusables.slice() ?? [];
    },
    examples(lang, spelling, limit = 3) {
      const list = entryOf(lang, spelling)?.examples ?? [];
      const size = Math.max(1, Math.min(3, Math.floor(limit) || 3));
      return list.slice(0, size).map((item) => ({ ...item }));
    },
    levelOf(lang, spelling) {
      return entryOf(lang, spelling)?.level ?? '';
    }
  };
}
