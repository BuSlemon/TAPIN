/* 智能辅助出题：只让模型补充“中文释义干扰项”，正确答案与判题仍由本地引擎决定。
 * 模型输出必须通过确定性校验（中文字符、长度、重复、与正确释义重叠），
 * 任何不合规结果都按失败处理，由调用方回退到本地题库。
 */

import type {
  AiDistractorRequest,
  AiDistractorResult,
  AiValidationIssue,
  AiValidationMeta
} from './types';

export const AI_DISTRACTOR_MIN = 2;
export const AI_DISTRACTOR_LIMIT = 4;
export const AI_DISTRACTOR_TEXT_LIMIT = 24;
export const AI_DISTRACTOR_WORD_LIMIT = 40;

export type AiDistractorOutcome =
  | { ok: true; value: AiDistractorResult }
  | { ok: false; issues: AiValidationIssue[] };

const CJK_RE = /[\u3400-\u4DBF\u4E00-\u9FFF]/;
const KANA_RE = /[\u3040-\u30FF]/;
const GLOSS_NOISE_RE = /[\s\u3000、，,。.；;：:！!？?（）()【】[\]「」『』~～\-—_/]/g;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function trimTo(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function normalizeGloss(value: string): string {
  return value.replace(GLOSS_NOISE_RE, '');
}

/** 中文释义与正确释义相同、近义包含时不能作为干扰项。 */
function glossConflict(value: string, definition: string): boolean {
  const left = normalizeGloss(value);
  const right = normalizeGloss(definition);
  if (!left || !right) return true;
  return left === right || left.includes(right) || right.includes(left);
}

export function validateDistractorRequest(
  request: AiDistractorRequest
): AiValidationIssue[] {
  const issues: AiValidationIssue[] = [];
  if (!request || typeof request !== 'object') {
    return [{ code: 'AI_INVALID_REQUEST', message: '缺少干扰项请求', field: 'root' }];
  }
  if (request.lang !== 'ja' && request.lang !== 'en') {
    issues.push({
      code: 'AI_LANG_UNSUPPORTED',
      message: '目前只支持日语与英语词汇',
      field: 'lang'
    });
  }
  const spelling = trimTo(request.spelling, AI_DISTRACTOR_WORD_LIMIT + 1);
  if (!spelling) {
    issues.push({ code: 'AI_EMPTY_WORD', message: '缺少目标单词', field: 'spelling' });
  } else if (spelling.length > AI_DISTRACTOR_WORD_LIMIT) {
    issues.push({
      code: 'AI_WORD_TOO_LONG',
      message: `目标单词超过 ${AI_DISTRACTOR_WORD_LIMIT} 字上限`,
      field: 'spelling'
    });
  }
  const definition = trimTo(request.definition, 200);
  if (!definition) {
    issues.push({
      code: 'AI_EMPTY_DEFINITION',
      message: '缺少正确释义，无法生成干扰项',
      field: 'definition'
    });
  } else if (!CJK_RE.test(definition)) {
    issues.push({
      code: 'AI_DEFINITION_NOT_CHINESE',
      message: '正确释义需要包含中文，才能生成中文干扰项',
      field: 'definition'
    });
  }
  return issues;
}

const DISTRACTOR_SYSTEM_PROMPT = [
  '你是 TAPIN 的语言学习题目辅助器，只输出一个 JSON 对象，不要输出 Markdown 或解释文字。',
  '任务：根据给定单词的正确中文释义，写出 3 个“看起来像同类词、但含义不同”的中文释义干扰项。',
  '硬性要求：',
  '1. 干扰项必须是中文词语或短语，不得包含日文假名、英文句子或解释性文字；',
  '2. 不得与正确释义相同、近义或互相包含（例如正确释义为“水”时，不能写“水壶”）；',
  '3. 不得是与该单词真实含义相符的释义；',
  '4. 干扰项之间不得重复，每个不超过 12 个汉字；',
  '5. 只输出 {"distractors":["干扰项1","干扰项2","干扰项3"]}。'
].join('\n');

export function buildDistractorPrompt(request: AiDistractorRequest): {
  system: string;
  user: string;
} {
  return {
    system: DISTRACTOR_SYSTEM_PROMPT,
    user: JSON.stringify({
      lang: request.lang,
      spelling: trimTo(request.spelling, AI_DISTRACTOR_WORD_LIMIT),
      reading: trimTo(request.reading, AI_DISTRACTOR_WORD_LIMIT),
      pos: trimTo(request.pos, 40),
      level: trimTo(request.level, 20),
      definition: trimTo(request.definition, 200)
    })
  };
}

/** 校验模型返回的干扰项；非法条目直接丢弃，可用条目不足两个则整体失败。 */
export function validateDistractorPayload(
  raw: unknown,
  request: AiDistractorRequest,
  meta: AiValidationMeta
): AiDistractorOutcome {
  const issues: AiValidationIssue[] = validateDistractorRequest(request);
  const record = asRecord(raw);
  if (!record) {
    issues.push({ code: 'AI_BAD_RESPONSE', message: '模型返回的不是 JSON 对象', field: 'root' });
    return { ok: false, issues };
  }
  const source = record.distractors;
  if (!Array.isArray(source)) {
    issues.push({
      code: 'AI_FIELD_TYPE',
      message: 'distractors 必须是数组',
      field: 'distractors'
    });
    return { ok: false, issues };
  }

  const definition = trimTo(request.definition, 200);
  const distractors: string[] = [];
  const seen = new Set<string>();
  source.forEach((item) => {
    if (typeof item !== 'string') return;
    const value = item.trim();
    if (!value) return;
    if (Array.from(value).length > AI_DISTRACTOR_TEXT_LIMIT) return;
    if (!CJK_RE.test(value) || KANA_RE.test(value)) return;
    if (glossConflict(value, definition)) return;
    const key = normalizeGloss(value).toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    distractors.push(value);
  });

  if (distractors.length < AI_DISTRACTOR_MIN) {
    issues.push({
      code: 'AI_DISTRACTOR_FEW',
      message: `可用干扰项不足 ${AI_DISTRACTOR_MIN} 个，已回退本地题目`,
      field: 'distractors'
    });
  }
  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      lang: request.lang,
      spelling: trimTo(request.spelling, AI_DISTRACTOR_WORD_LIMIT),
      provider: meta.provider,
      model: meta.model,
      distractors: distractors.slice(0, AI_DISTRACTOR_LIMIT),
      cached: meta.cached === true
    }
  };
}
