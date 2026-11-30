window.WF = window.WF || {};
/* 纯数字检索别名表（只读）
 * 只为真实存在的词条补充阿拉伯数字写法，不新增词条，也不改变词书归属与计划词池。
 * 词条 id 均已按 data/corpus-ja.js / data/corpus-en.js 中的 headword 核对：
 *   一 いち ja-jmdict-1160790 … 十二 じゅうに ja-jmdict-1334890
 *   百 ひゃく ja-jmdict-1488000 / 千 せん ja-jmdict-1388740 / 万 まん ja-jmdict-1584460
 *   ０ ゼロ ja-jmdict-2839962 / １ ワン ja-jmdict-1149130 / ２０ にじゅう ja-jmdict-1462000
 *   en-one … en-twelve / en-hundred / en-thousand / en-million
 * 全角与半角由引擎 NFKC 归一，无需重复登记。 */
window.WF.DICT_NUMERIC_ALIASES = Object.freeze({
  ja: Object.freeze({
    'ja-jmdict-2839962': Object.freeze(['0']),
    'ja-jmdict-1160790': Object.freeze(['1']),
    'ja-jmdict-1461140': Object.freeze(['2']),
    'ja-jmdict-1579350': Object.freeze(['3']),
    'ja-jmdict-1579470': Object.freeze(['4']),
    'ja-jmdict-1268060': Object.freeze(['5']),
    'ja-jmdict-1585310': Object.freeze(['6']),
    'ja-jmdict-1319210': Object.freeze(['7']),
    'ja-jmdict-1583090': Object.freeze(['8']),
    'ja-jmdict-1578150': Object.freeze(['9']),
    'ja-jmdict-1579840': Object.freeze(['10']),
    'ja-jmdict-1334470': Object.freeze(['11']),
    'ja-jmdict-1334890': Object.freeze(['12']),
    'ja-jmdict-1462000': Object.freeze(['20']),
    'ja-jmdict-1488000': Object.freeze(['100']),
    'ja-jmdict-1388740': Object.freeze(['1000']),
    'ja-jmdict-1584460': Object.freeze(['10000'])
  }),
  en: Object.freeze({
    'en-one': Object.freeze(['1']),
    'en-two': Object.freeze(['2']),
    'en-three': Object.freeze(['3']),
    'en-four': Object.freeze(['4']),
    'en-five': Object.freeze(['5']),
    'en-six': Object.freeze(['6']),
    'en-seven': Object.freeze(['7']),
    'en-eight': Object.freeze(['8']),
    'en-nine': Object.freeze(['9']),
    'en-ten': Object.freeze(['10']),
    'en-eleven': Object.freeze(['11']),
    'en-twelve': Object.freeze(['12']),
    'en-hundred': Object.freeze(['100']),
    'en-thousand': Object.freeze(['1000']),
    'en-million': Object.freeze(['1000000'])
  })
});
