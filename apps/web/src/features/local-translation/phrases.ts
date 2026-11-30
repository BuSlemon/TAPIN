/**
 * 内置离线短语表：覆盖最常见问候语，避免把短词丢进语料检索时命中的是整段对话。
 * 键为 normalizeSentence 之后的字符串。
 */
const PHRASES: Record<'ja' | 'en', Record<string, string>> = {
  ja: {
    ありがとう: '谢谢',
    ありがとうございます: '谢谢',
    ありがとうございました: '谢谢',
    こんにちは: '你好',
    こんばんは: '晚上好',
    おはよう: '早上好',
    おはようございます: '早上好',
    さようなら: '再见',
    すみません: '对不起',
    ごめんなさい: '对不起',
    おやすみなさい: '晚安',
    いただきます: '我开动了',
    ごちそうさま: '我吃好了',
    はじめまして: '初次见面',
    よろしくお願いします: '请多关照',
    お元気ですか: '你好吗',
    大丈夫です: '没关系',
    わかりました: '明白了',
    わかりません: '不明白',
    今日はいい天気ですね: '今天天气真好呢'
  },
  en: {
    thankyou: '谢谢',
    thanks: '谢谢',
    hello: '你好',
    hi: '你好',
    goodmorning: '早上好',
    goodevening: '晚上好',
    goodnight: '晚安',
    sorry: '对不起',
    excuseme: '打扰一下',
    howareyou: '你好吗',
    iloveyou: '我爱你',
    goodbye: '再见',
    seeyou: '回头见',
    please: '请'
  }
};

export function phraseTranslation(lang: 'ja' | 'en', normalized: string): string {
  return PHRASES[lang]?.[normalized] || '';
}

/** 中文短语反查：中文输入也能得到常见日语/英语说法（键为去掉标点后的中文）。 */
const REVERSE: Record<'ja' | 'en', Record<string, string>> = {
  ja: {
    谢谢: 'ありがとう',
    你好: 'こんにちは',
    晚上好: 'こんばんは',
    早上好: 'おはよう',
    再见: 'さようなら',
    对不起: 'すみません',
    晚安: 'おやすみなさい',
    我开动了: 'いただきます',
    我吃好了: 'ごちそうさま',
    初次见面: 'はじめまして',
    请多关照: 'よろしくお願いします',
    你好吗: 'お元気ですか',
    没关系: '大丈夫です',
    明白了: 'わかりました',
    不明白: 'わかりません',
    今天天气真好呢: '今日はいい天気ですね',
    我爱你: '愛してる',
    我是谁: '私は誰ですか'
  },
  en: {
    谢谢: 'Thank you',
    你好: 'Hello',
    早上好: 'Good morning',
    晚上好: 'Good evening',
    晚安: 'Good night',
    对不起: 'Sorry',
    打扰一下: 'Excuse me',
    你好吗: 'How are you?',
    我爱你: 'I love you',
    再见: 'Goodbye',
    回头见: 'See you',
    请: 'Please',
    我是谁: 'Who am I?'
  }
};

export function reversePhraseTranslation(target: 'ja' | 'en', normalizedZh: string): string {
  return REVERSE[target]?.[normalizedZh] || '';
}
