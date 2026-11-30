/* 题型引擎测试（阶段 3 从 js/questions.js 迁入后的契约）。 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  TYPES,
  availability,
  blankRegion,
  build,
  checkInput,
  createQuestionKnowledge,
  make,
  normalizeAnswer,
  normalizeText,
  questionSignature,
  resetNearCache,
  validateQuestion,
  validateQuestionSet,
  type QuestionWord,
  type QuestionsEnv
} from './index';

const ENV: QuestionsEnv = {
  levelOrder: {
    ja: ['N5', 'N4', 'N3', 'N2', 'N1'],
    en: ['A1', 'A2', 'B1', 'B2', 'C1']
  },
  ttsAvailable: () => false,
  random: () => 0.5
};

const POOL: QuestionWord[] = [
  {
    id: 'ja-1',
    lang: 'ja',
    spelling: '学校',
    kana: 'がっこう',
    romaji: 'gakkou',
    level: 'N5',
    pos: '名词',
    senses: [{ defZh: '学校' }],
    example: { text: '毎日学校へ行きます。', trans: '每天去学校。' }
  },
  {
    id: 'ja-2',
    lang: 'ja',
    spelling: '先生',
    kana: 'せんせい',
    romaji: 'sensei',
    level: 'N5',
    pos: '名词',
    senses: [{ defZh: '老师' }],
    example: { text: '先生は優しいです。', trans: '老师很温柔。' }
  },
  {
    id: 'ja-3',
    lang: 'ja',
    spelling: '学生',
    kana: 'がくせい',
    romaji: 'gakusei',
    level: 'N5',
    pos: '名词',
    senses: [{ defZh: '学生' }],
    example: { text: '学生は本を読みます。', trans: '学生读书。' }
  },
  {
    id: 'ja-4',
    lang: 'ja',
    spelling: '友達',
    kana: 'ともだち',
    romaji: 'tomodachi',
    level: 'N5',
    pos: '名词',
    senses: [{ defZh: '朋友' }],
    example: { text: '友達と遊びます。', trans: '和朋友玩。' }
  }
];

const CONTEXT = { index: 0, sessionId: 'test' };

function answerTextOf(question: ReturnType<typeof make>): string {
  const option = question?.options?.find((item) => item.id === question.answerId);
  return option ? option.text : '';
}

beforeEach(() => {
  resetNearCache();
});

describe('normalizeText / blankRegion', () => {
  it('归一化去空白、小写、压缩空格', () => {
    expect(normalizeText('  Hello   World ')).toBe('hello world');
    expect(normalizeText(null)).toBe('');
  });

  it('日语按词首匹配，英语按词边界匹配并优先最长词形', () => {
    expect(blankRegion(POOL[0], POOL[0].example?.text)?.matched).toBe('学校');
    const go: QuestionWord = {
      id: 'en-go',
      lang: 'en',
      spelling: 'go',
      forms: ['went', 'gone', 'goes'],
      senses: [{ defZh: '去' }]
    };
    expect(blankRegion(go, 'I want to go home.')?.matched).toBe('go');
    expect(blankRegion(go, 'She goes home.')?.matched).toBe('goes');
  });
});

describe('availability', () => {
  it('数据充足时开放释义 / 例句 / 拼写，关闭听力与无关题型', () => {
    const result = availability(POOL[0], POOL, ENV);
    expect(result.meaning).toBe(true);
    expect(result.reverse).toBe(true);
    expect(result.cloze).toBe(true);
    expect(result.context).toBe(true);
    expect(result.spelling).toBe(true);
    expect(result['listen-word']).toBe(false);
    expect(result.synonym).toBe(false);
    expect(result.confusable).toBe(false);
    expect(result.form).toBe(false);
  });

  it('词池不足时不开放释义题，且不产生音频题', () => {
    const result = availability(POOL[0], [POOL[0]], ENV);
    expect(result.meaning).toBe(false);
    expect(result.reverse).toBe(false);
    const question = build(POOL[0], [POOL[0]], CONTEXT, ENV);
    expect(question).not.toBeNull();
    expect(question?.audio).toBe(false);
  });
});

describe('make', () => {
  it('释义题：4 个选项且答案与首义一致', () => {
    const question = make('meaning', POOL[0], POOL, CONTEXT, ENV);
    expect(question).not.toBeNull();
    expect(question?.options).toHaveLength(4);
    expect(answerTextOf(question)).toBe('学校');
    expect(question?.hint).toBe('读音：がっこう');
  });

  it('释义题干扰项优先同词性同等级，不跨情景乱抽', () => {
    const wild: QuestionWord = {
      id: 'ja-9',
      lang: 'ja',
      spelling: '猫',
      kana: 'ねこ',
      level: 'N1',
      pos: '名词',
      senses: [{ defZh: '猫' }]
    };
    const pool = POOL.concat([wild]);
    const question = make('meaning', POOL[2], pool, CONTEXT, { ...ENV, random: () => 0.999 });
    expect(question?.options).toHaveLength(4);
    expect(question?.options?.some((option) => option.text === '猫')).toBe(false);
  });

  it('名词被误标为形容词时不会混入形容词选项', () => {
    const target: QuestionWord = {
      id: 'ja-11',
      lang: 'ja',
      spelling: '大きい',
      kana: 'おおきい',
      level: 'N5',
      pos: '形容词（い）',
      senses: [{ defZh: '大的' }]
    };
    const proper = (id: string, spelling: string, level: string): QuestionWord => ({
      id,
      lang: 'ja',
      spelling,
      kana: spelling,
      level,
      pos: '形容词（い）',
      senses: [{ defZh: `${spelling}的释义` }]
    });
    const pool = [
      target,
      proper('ja-12', '小さい', 'N5'),
      proper('ja-13', '古い', 'N5'),
      proper('ja-14', '忙しい', 'N4'),
      {
        id: 'ja-15',
        lang: 'ja',
        spelling: '質問',
        kana: 'しつもん',
        level: 'N5',
        pos: '形容词',
        senses: [{ defZh: '问题；询问' }]
      }
    ];
    const question = make('meaning', target, pool, CONTEXT, ENV);
    expect(question?.options).toHaveLength(4);
    expect(question?.options?.some((option) => option.text === '问题；询问')).toBe(false);
  });

  it('同词性不足时按等级回退，仍保证四个选项', () => {
    const verb: QuestionWord = {
      id: 'ja-10',
      lang: 'ja',
      spelling: '食べる',
      kana: 'たべる',
      level: 'N5',
      pos: '动词（一段）',
      senses: [{ defZh: '吃' }]
    };
    const question = make('meaning', verb, POOL.concat([verb]), CONTEXT, { ...ENV, random: () => 0.5 });
    expect(question?.options).toHaveLength(4);
    expect(answerTextOf(question)).toBe('吃');
  });

  it('例句填空：挖空题干且答案可判定', () => {
    const question = make('cloze', POOL[0], POOL, CONTEXT, ENV);
    expect(question?.prompt).toBe('毎日＿＿＿＿へ行きます。');
    expect(question?.options).toHaveLength(4);
    expect(answerTextOf(question)).toBe('学校');
    expect(question?.hint).toBe('句意：每天去学校。');
  });

  it('日语拼写：接受假名与罗马音', () => {
    const question = make('spelling', POOL[0], POOL, CONTEXT, ENV);
    expect(question?.inputMode).toBe('text');
    expect(question?.answerText).toBe('がっこう');
    expect(checkInput(question!, 'がっこう')).toBe(true);
    expect(checkInput(question!, ' Gakkou ')).toBe(true);
    expect(checkInput(question!, 'がこう')).toBe(false);
    expect(checkInput(question!, '')).toBe(false);
  });

  it('英语动词过去式：真实词形做选项', () => {
    const verb: QuestionWord = {
      id: 'en-go',
      lang: 'en',
      spelling: 'go',
      pos: 'verb',
      ipa: 'ɡoʊ',
      senses: [{ defZh: '去' }],
      forms: ['went', 'gone', 'goes', 'going']
    };
    const question = make('form', verb, [verb], CONTEXT, ENV);
    expect(question?.question).toBe('它的过去式是？');
    expect(answerTextOf(question)).toBe('went');
    expect(question?.options).toHaveLength(4);
  });

  it('数据不足返回 null，不生成伪题', () => {
    const bare: QuestionWord = { id: 'x', lang: 'ja', spelling: 'あ', senses: [] };
    expect(make('meaning', bare, [bare], CONTEXT, ENV)).toBeNull();
    expect(make('cloze', bare, [bare], CONTEXT, ENV)).toBeNull();
    expect(make('form', bare, [bare], CONTEXT, ENV)).toBeNull();
  });
});

const VERBS: QuestionWord[] = [
  {
    id: 'ja-20',
    lang: 'ja',
    spelling: '食べる',
    kana: 'たべる',
    level: 'N5',
    pos: '动词（一段）',
    senses: [{ defZh: '吃' }],
    forms: ['食べます', '食べた', '食べて', '食べよう'],
    synonyms: ['食う'],
    confusables: ['飲む'],
    example: { text: '毎日ご飯を食べてから学校へ行きます。', trans: '每天吃完饭后再去学校。' }
  },
  {
    id: 'ja-21',
    lang: 'ja',
    spelling: '飲む',
    kana: 'のむ',
    level: 'N5',
    pos: '动词（五段）',
    senses: [{ defZh: '喝' }],
    forms: ['飲みます', '飲んだ', '飲んで', '飲もう'],
    example: { text: '水を飲みます。', trans: '喝水。' }
  },
  {
    id: 'ja-22',
    lang: 'ja',
    spelling: '見る',
    kana: 'みる',
    level: 'N5',
    pos: '动词（一段）',
    senses: [{ defZh: '看' }],
    forms: ['見ます', '見た', '見て', '見よう'],
    example: { text: 'テレビを見ます。', trans: '看电视。' }
  },
  {
    id: 'ja-23',
    lang: 'ja',
    spelling: '書く',
    kana: 'かく',
    level: 'N5',
    pos: '动词（五段）',
    senses: [{ defZh: '写' }],
    forms: ['書きます', '書いた', '書いて', '書こう'],
    example: { text: '名前を書きます。', trans: '写名字。' }
  }
];

describe('答案归一化与判定', () => {
  it('全角半角、片假名、标点与罗马音按同一答案判定', () => {
    const question = make('spelling', POOL[0], POOL, CONTEXT, ENV);
    expect(question).not.toBeNull();
    expect(checkInput(question!, 'がっこう')).toBe(true);
    expect(checkInput(question!, 'ガッコウ')).toBe(true);
    expect(checkInput(question!, 'ｶﾞｯｺｳ')).toBe(true);
    expect(checkInput(question!, 'がっこう。')).toBe(true);
    expect(checkInput(question!, ' Gakkou! ')).toBe(true);
    expect(checkInput(question!, 'がこう')).toBe(false);
    expect(normalizeAnswer('ガッコウ')).toBe(normalizeAnswer('がっこう'));
    expect(normalizeAnswer('学校')).not.toBe(normalizeAnswer('がっこう'));
  });

  it('翻译题接受任一义项，拒绝无关答案', () => {
    const word: QuestionWord = {
      id: 'ja-30',
      lang: 'ja',
      spelling: '質問',
      kana: 'しつもん',
      level: 'N5',
      pos: '名词',
      senses: [{ defZh: '问题；询问' }]
    };
    const question = make('translate', word, [word], CONTEXT, ENV);
    expect(question).not.toBeNull();
    expect(checkInput(question!, '问题')).toBe(true);
    expect(checkInput(question!, '询问')).toBe(true);
    expect(checkInput(question!, '回答')).toBe(false);
    expect(checkInput(question!, '')).toBe(false);
  });

  it('中文释义接受繁简与常用近义表达', () => {
    const word: QuestionWord = {
      id: 'ja-31',
      lang: 'ja',
      spelling: '正門',
      kana: 'せいもん',
      level: 'N4',
      pos: '名词',
      senses: [{ defZh: '正門；主入口' }]
    };
    const question = make('translate', word, [word], CONTEXT, ENV);
    expect(question).not.toBeNull();
    /* 简体写法、近义表述、部分表述与多义并列都应判定正确。 */
    expect(checkInput(question!, '正门')).toBe(true);
    expect(checkInput(question!, '入口')).toBe(true);
    expect(checkInput(question!, '大门')).toBe(true);
    expect(checkInput(question!, '正门，主入口')).toBe(true);
    /* 无关答案仍应拒绝，避免等价扩展放大误判。 */
    expect(checkInput(question!, '窗户')).toBe(false);
  });
});

describe('例句填空与易混题的完整词形', () => {
  it('挖空覆盖完整活用形，干扰项保持同一词形', () => {
    const question = make('cloze', VERBS[0], VERBS, CONTEXT, ENV);
    expect(question?.prompt).toBe('毎日ご飯を＿＿＿＿から学校へ行きます。');
    expect(question?.promptSub).toBe('填入正确的词形');
    expect(answerTextOf(question)).toBe('食べて');
    const texts = question!.options!.map((option) => option.text);
    expect(texts).toContain('食べて');
    expect(texts).toContain('飲んで');
    expect(texts).not.toContain('食べる');
    expect(texts).not.toContain('飲む');
  });

  it('例句里没有完整词形时不生成填空与易混题，仍可生成语境题', () => {
    const partial: QuestionWord = {
      ...VERBS[0],
      example: { text: '食べさせてください。', trans: '请让我吃。' }
    };
    expect(make('cloze', partial, VERBS, CONTEXT, ENV)).toBeNull();
    expect(make('confusable', partial, VERBS, CONTEXT, ENV)).toBeNull();
    expect(make('context', partial, VERBS, CONTEXT, ENV)).not.toBeNull();
  });

  it('易混题不泄露答案，提示只列易混词', () => {
    const question = make('confusable', VERBS[0], VERBS, CONTEXT, ENV);
    expect(question).not.toBeNull();
    expect(question?.prompt).not.toContain('食べて');
    expect(question?.hint).not.toContain('食べて');
    expect(question?.hint).toContain('飲んで');
    expect(answerTextOf(question)).toBe('食べて');
  });

  it('语境题提示不泄露整句译文', () => {
    const question = make('context', POOL[0], POOL, CONTEXT, ENV);
    expect(question?.highlight).toBe('学校');
    expect(question?.hint).toBe('词性：名词');
    expect(question?.hint).not.toContain('每天');
  });
});

describe('干扰项与多解防护', () => {
  it('释义重叠或近义的干扰项会被排除', () => {
    const near: QuestionWord = {
      id: 'ja-40',
      lang: 'ja',
      spelling: '学園',
      kana: 'がくえん',
      level: 'N5',
      pos: '名词',
      senses: [{ defZh: '学校；校园' }]
    };
    const pool = POOL.concat([near]);
    const meaning = make('meaning', POOL[0], pool, CONTEXT, { ...ENV, random: () => 0.999 });
    expect(meaning?.options?.some((option) => option.text === '学校；校园')).toBe(false);
    expect(meaning?.options).toHaveLength(4);
    const reverse = make('reverse', POOL[0], pool, CONTEXT, { ...ENV, random: () => 0.999 });
    expect(reverse?.options?.some((option) => option.text === '学園')).toBe(false);
    expect(reverse?.options).toHaveLength(4);
  });

  it('候选词反向标注近义词时也会被排除', () => {
    const reverseSynonym: QuestionWord = {
      id: 'ja-41',
      lang: 'ja',
      spelling: '喰う',
      kana: 'くう',
      level: 'N5',
      pos: '动词（五段）',
      senses: [{ defZh: '食用' }],
      synonyms: ['食べる'],
      forms: ['喰います', '喰った', '喰って', '喰おう']
    };
    const pool = VERBS.concat([reverseSynonym]);
    const meaning = make('meaning', VERBS[0], pool, CONTEXT, { ...ENV, random: () => 0.999 });
    expect(meaning?.options?.some((option) => option.text === '食用')).toBe(false);
    expect(meaning?.options).toHaveLength(4);
    const reverse = make('reverse', VERBS[0], pool, CONTEXT, { ...ENV, random: () => 0.999 });
    expect(reverse?.options?.some((option) => option.text === '喰う')).toBe(false);
    expect(reverse?.options).toHaveLength(4);
  });

  it('单个汉字的词也能考假名拼写', () => {
    const water: QuestionWord = { ...POOL[0], id: 'ja-50', spelling: '水', kana: 'みず', senses: [{ defZh: '水' }] };
    expect(availability(water, POOL.concat([water]), ENV).spelling).toBe(true);
    const question = make('spelling', water, POOL, CONTEXT, ENV);
    expect(question?.answerText).toBe('みず');
    expect(checkInput(question!, 'ミズ')).toBe(true);
  });
});

describe('build', () => {
  it('同一次会话的题目 id 稳定，且从不返回音频题', () => {
    const question = build(POOL[0], POOL, { index: 3, sessionId: 'abc' }, ENV);
    expect(question?.id).toBe('q-abc-3');
    expect(question?.audio).toBe(false);
    expect(question?.hintUsedDefault).toBe(false);
    expect(TYPES[question!.type].label).toBe(question?.typeLabel);
  });

  it('强制题型按顺序取第一个可用项', () => {
    const question = build(
      POOL[0],
      POOL,
      { ...CONTEXT, forceTypes: ['form', 'meaning'] },
      ENV
    );
    expect(question?.type).toBe('meaning');
  });
});

describe('站内知识库整合', () => {
  const pool = POOL.slice();
  const knowledge = createQuestionKnowledge([
    {
      id: 'ja-student',
      lang: 'ja',
      level: 'N5',
      words: [{ w: '学生' }, { w: '先生' }],
      examples: [{ text: '学生は本を読みます。', trans: '学生正在读书。', focus: '学生' }]
    }
  ]);
  const env: QuestionsEnv = { ...ENV, knowledge };
  const word: QuestionWord = { ...POOL[2], example: undefined };

  it('用辨析组成员启用原本不可用的易混题，且不生成近义题', () => {
    const plain = availability(word, pool, ENV);
    const merged = availability(word, pool, env);
    expect(plain.confusable).toBe(false);
    expect(merged.confusable).toBe(true);
    expect(merged.synonym).toBe(false);

    const question = make('confusable', word, pool, CONTEXT, env);
    expect(question).not.toBeNull();
    expect(question?.answerText).toBe('学生');
    expect(question?.options).toHaveLength(4);
    expect(validateQuestion(question, word, env)).toEqual([]);
  });

  it('词条缺少例句时使用知识库中的例句生成填空题', () => {
    expect(make('cloze', word, pool, CONTEXT, ENV)).toBeNull();
    const question = make('cloze', word, pool, CONTEXT, env);
    expect(question).not.toBeNull();
    expect(question?.prompt).toBe('＿＿＿＿は本を読みます。');
    expect(question?.hint).toBe('句意：学生正在读书。');
    expect(validateQuestion(question, word, env)).toEqual([]);
  });
});

describe('AI 释义干扰项兜底', () => {
  it('只补充缺失的干扰项，并过滤与正确释义重叠的候选', () => {
    const word = POOL[0];
    const env: QuestionsEnv = {
      ...ENV,
      random: () => 0.999,
      glossSuggestions: () => ['老师', '朋友', '家人', '学校', '学校；校园']
    };
    const question = make('meaning', word, [word], CONTEXT, env);
    expect(question).not.toBeNull();
    expect(question?.options).toHaveLength(4);
    const texts = question!.options!.map((option) => option.text);
    expect(texts).toEqual(expect.arrayContaining(['老师', '朋友', '家人']));
    expect(texts).not.toContain('学校；校园');
    expect(validateQuestion(question, word, env)).toEqual([]);
  });

  it('AI 回调异常时静默回退本地题库', () => {
    const env: QuestionsEnv = {
      ...ENV,
      glossSuggestions: () => {
        throw new Error('ai down');
      }
    };
    const question = make('meaning', POOL[0], POOL, CONTEXT, env);
    expect(question).not.toBeNull();
    expect(question?.options).toHaveLength(4);
  });
});

describe('自动校验', () => {
  const valid = make('meaning', POOL[0], POOL, CONTEXT, ENV)!;

  it('合法题目没有校验问题', () => {
    expect(validateQuestion(valid, POOL[0], ENV)).toEqual([]);
  });

  it('拦截结构、答案与题干不一致的题目', () => {
    const codesOf = (question: Parameters<typeof validateQuestion>[0]) =>
      validateQuestion(question).map((issue) => issue.code);
    expect(codesOf(null)).toContain('empty');
    expect(codesOf({ ...valid, wordId: '', question: '' })).toEqual(
      expect.arrayContaining(['word', 'question'])
    );
    expect(codesOf({ ...valid, options: valid.options!.slice(0, 3) })).toContain('option-count');

    const duplicated = {
      ...valid,
      options: valid.options!.map((option, index) =>
        index === 1 ? { ...option, text: valid.options![0].text } : option
      )
    };
    expect(codesOf(duplicated)).toContain('option-duplicate');

    const mismatch = { ...valid, answerText: '不是一个选项' };
    expect(codesOf(mismatch)).toContain('answer-mismatch');
  });

  it('校验语境题划线区域与近义题来源', () => {
    const context = make('context', POOL[0], POOL, CONTEXT, ENV)!;
    expect(
      validateQuestion({ ...context, highlight: '不存在的片段' }, POOL[0], ENV).map(
        (issue) => issue.code
      )
    ).toContain('context-region');

    const synonymWord: QuestionWord = {
      ...POOL[2],
      synonyms: ['生徒']
    };
    const synonym = make('synonym', synonymWord, POOL, CONTEXT, ENV)!;
    expect(
      validateQuestion({ ...synonym, answerText: '学校' }, synonymWord, ENV).map(
        (issue) => issue.code
      )
    ).toContain('synonym-source');
  });

  it('题集签名归一化后识别重复题', () => {
    expect(questionSignature(valid)).toBe(
      questionSignature({ ...valid, prompt: ` ${valid.prompt} ` })
    );
    const issues = validateQuestionSet([valid, { ...valid, id: 'q-copy' }]);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('duplicate');
    expect(validateQuestionSet([valid])).toEqual([]);
  });
});
