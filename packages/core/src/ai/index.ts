/* AI 输出领域校验：纯函数，不发起网络请求、不读写存储。
 * 目标是把模型返回的不确定结构挡在业务层之外：
 * 字段类型、文本覆盖、空段、语言/题型一致性、日语助词切分与长度上限。
 */

import type {
  AiExplainRequest,
  AiExplainResult,
  AiExplainSegment,
  AiTaskKind,
  AiValidationIssue,
  AiValidationMeta
} from './types';

export type {
  AiDistractorRequest,
  AiDistractorResult,
  AiExplainRequest,
  AiExplainResult,
  AiExplainSegment,
  AiTaskKind,
  AiValidationIssue,
  AiValidationMeta
} from './types';

export {
  AI_DISTRACTOR_LIMIT,
  AI_DISTRACTOR_MIN,
  buildDistractorPrompt,
  validateDistractorPayload,
  validateDistractorRequest
} from './questions';
export type { AiDistractorOutcome } from './questions';

export const AI_TEXT_LIMIT = 2000;
export const AI_SEGMENT_LIMIT = 120;
export const AI_SURFACE_LIMIT = 80;
export const AI_SUMMARY_LIMIT = 4000;

export const AI_TASK_KINDS: readonly AiTaskKind[] = ['word', 'sentence', 'grammar', 'scenario'];

export type AiValidationOutcome =
  | { ok: true; value: AiExplainResult }
  | { ok: false; issues: AiValidationIssue[] };

/** 仅用于拼接覆盖比对：去掉空白（含全角空格）后再比较。 */
export function normalizeAiText(text: string): string {
  return text.replace(/[\s\u3000]+/g, '');
}

/** 只接受同源相对代理路径，且必须以 /api/ 开头。 */
export function normalizeAiEndpoint(endpoint: string): string | null {
  const value = endpoint.trim();
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (/[\s\\]/.test(value)) return null;
  const path = value.split(/[?#]/)[0];
  if (!path.startsWith('/api/')) return null;
  return value;
}

export function validateExplainRequest(
  request: AiExplainRequest
): AiValidationIssue[] {
  const issues: AiValidationIssue[] = [];
  const text = typeof request.text === 'string' ? request.text.trim() : '';
  if (!text) {
    issues.push({ code: 'AI_EMPTY_TEXT', message: '缺少需要解析的文本', field: 'text' });
  } else if (text.length > AI_TEXT_LIMIT) {
    issues.push({
      code: 'AI_TEXT_TOO_LONG',
      message: `文本超过 ${AI_TEXT_LIMIT} 字上限`,
      field: 'text'
    });
  }
  if (request.lang !== 'ja' && request.lang !== 'en') {
    issues.push({
      code: 'AI_LANG_UNSUPPORTED',
      message: '目前只支持日语与英语解析',
      field: 'lang'
    });
  }
  if (!AI_TASK_KINDS.includes(request.kind)) {
    issues.push({
      code: 'AI_KIND_UNSUPPORTED',
      message: '未知的解析类型',
      field: 'kind'
    });
  }
  return issues;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(
  record: Record<string, unknown>,
  key: string,
  issues: AiValidationIssue[],
  options: { required?: boolean; limit: number; field: string }
): string {
  const value = record[key];
  if (value === undefined || value === null) {
    if (options.required) {
      issues.push({
        code: 'AI_FIELD_MISSING',
        message: `缺少字段 ${options.field}`,
        field: options.field
      });
    }
    return '';
  }
  if (typeof value !== 'string') {
    issues.push({
      code: 'AI_FIELD_TYPE',
      message: `${options.field} 必须是字符串`,
      field: options.field
    });
    return '';
  }
  const text = value.trim();
  if (options.required && !text) {
    issues.push({
      code: 'AI_FIELD_EMPTY',
      message: `${options.field} 不能为空`,
      field: options.field
    });
  }
  if (text.length > options.limit) {
    issues.push({
      code: 'AI_FIELD_TOO_LONG',
      message: `${options.field} 超过 ${options.limit} 字上限`,
      field: options.field
    });
  }
  return text;
}

const KANA_RE = /^[\u3040-\u309F\u30A0-\u30FFー]+$/;
const PARTICLE_RE = /助詞|助词|particle|格助詞|副助詞|終助詞|接続助詞|係助詞/i;

/** 日语连续单假名且非助词视为错误切分；单个助词字符允许。 */
function findParticleSplit(segments: AiExplainSegment[]): AiValidationIssue | null {
  let run: AiExplainSegment[] = [];
  const flush = (): AiValidationIssue | null => {
    if (run.length >= 2) {
      return {
        code: 'AI_PARTICLE_SPLIT',
        message: `日语被拆成连续单假名：${run.map((item) => item.surface).join(' / ')}`,
        field: 'segments'
      };
    }
    run = [];
    return null;
  };

  for (const segment of segments) {
    const singleKana =
      Array.from(segment.surface).length === 1 &&
      KANA_RE.test(segment.surface) &&
      !PARTICLE_RE.test(segment.role);
    if (singleKana) {
      run.push(segment);
      continue;
    }
    const issue = flush();
    if (issue) return issue;
  }
  return flush();
}

/**
 * 校验模型返回的原始结构。成功时返回可直接交给页面的结果；
 * 失败时返回全部问题，调用方不得降级为“看起来成功”的假结果。
 */
export function validateExplainPayload(
  raw: unknown,
  request: AiExplainRequest,
  meta: AiValidationMeta
): AiValidationOutcome {
  const issues: AiValidationIssue[] = validateExplainRequest(request);
  const record = asRecord(raw);
  if (!record) {
    issues.push({ code: 'AI_BAD_RESPONSE', message: '模型返回的不是 JSON 对象', field: 'root' });
    return { ok: false, issues };
  }

  if (record.kind !== undefined && record.kind !== request.kind) {
    issues.push({
      code: 'AI_KIND_MISMATCH',
      message: '返回的题型与请求不一致',
      field: 'kind'
    });
  }
  if (record.lang !== undefined && record.lang !== request.lang) {
    issues.push({
      code: 'AI_LANG_MISMATCH',
      message: '返回的语言与请求不一致',
      field: 'lang'
    });
  }

  const rawSegments = record.segments;
  if (!Array.isArray(rawSegments)) {
    issues.push({
      code: 'AI_FIELD_TYPE',
      message: 'segments 必须是数组',
      field: 'segments'
    });
    return { ok: false, issues };
  }
  if (rawSegments.length === 0) {
    issues.push({
      code: 'AI_EMPTY_SEGMENTS',
      message: 'segments 不能为空',
      field: 'segments'
    });
  }
  if (rawSegments.length > AI_SEGMENT_LIMIT) {
    issues.push({
      code: 'AI_TOO_MANY_SEGMENTS',
      message: `segments 超过 ${AI_SEGMENT_LIMIT} 段上限`,
      field: 'segments'
    });
  }

  const segments: AiExplainSegment[] = [];
  rawSegments.forEach((item, index) => {
    const segmentRecord = asRecord(item);
    if (!segmentRecord) {
      issues.push({
        code: 'AI_SEGMENT_TYPE',
        message: `第 ${index + 1} 段不是对象`,
        field: `segments[${index}]`
      });
      return;
    }
    const surface = readString(segmentRecord, 'surface', issues, {
      required: true,
      limit: AI_SURFACE_LIMIT,
      field: `segments[${index}].surface`
    });
    const role = readString(segmentRecord, 'role', issues, {
      required: true,
      limit: 60,
      field: `segments[${index}].role`
    });
    const reading = readString(segmentRecord, 'reading', issues, {
      limit: AI_SURFACE_LIMIT,
      field: `segments[${index}].reading`
    });
    const gloss = readString(segmentRecord, 'gloss', issues, {
      required: true,
      limit: 400,
      field: `segments[${index}].gloss`
    });
    segments.push({ surface, role, reading, gloss });
  });

  const summary = readString(record, 'summary', issues, {
    limit: AI_SUMMARY_LIMIT,
    field: 'summary'
  });

  if (segments.length > 0 && issues.every((issue) => !issue.field?.startsWith('segments'))) {
    const joined = normalizeAiText(segments.map((segment) => segment.surface).join(''));
    const expected = normalizeAiText(request.text);
    if (joined !== expected) {
      issues.push({
        code: 'AI_TEXT_MISMATCH',
        message: '分段拼接结果与原文不一致（忽略空白后比较）',
        field: 'segments'
      });
    }
    const split = findParticleSplit(segments);
    if (split) issues.push(split);
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      kind: request.kind,
      lang: request.lang,
      provider: meta.provider,
      model: meta.model,
      segments,
      summary,
      cached: meta.cached === true
    }
  };
}
