/* 知识检索联网实现：真实调用 apps/server 的 /api/knowledge/*。
 * 不内置任何离线假数据；网络或 HTTP 失败如实返回 fail。
 */

import type {
  KnowledgeGrammarInput,
  KnowledgeGrammarItem,
  KnowledgeGrammarResult,
  KnowledgeHit,
  KnowledgeSearchInput,
  KnowledgeSearchResult,
  KnowledgeSearchService,
  KnowledgeSense,
  KnowledgeStats
} from '../../application/contracts/ai-chat';
import type { ServiceHealth } from '../../application/contracts/health';
import { fail, ok, type ApiResponse } from '../../shared/api';

const MODULE = 'knowledgeSearch';
const BASE = '/api/knowledge';

export interface KnowledgeServiceOptions {
  fetchImpl?: typeof fetch;
  /** 便于单测注入；默认 crypto.randomUUID。 */
  requestId?: () => string;
}

function resolveFetch(options: KnowledgeServiceOptions): typeof fetch {
  if (options.fetchImpl) return options.fetchImpl;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  return (() => Promise.reject(new Error('当前环境不支持 fetch'))) as typeof fetch;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function normalizeSense(value: unknown): KnowledgeSense {
  const row = asRecord(value);
  return { pos: str(row.pos), zh: str(row.zh), en: str(row.en) };
}

function normalizeHit(value: unknown): KnowledgeHit {
  const row = asRecord(value);
  const example = asRecord(row.example);
  const extra = asRecord(row.extra);
  return {
    entryId: str(row.entryId),
    lang: str(row.lang),
    spelling: str(row.spelling),
    kana: str(row.kana),
    romaji: str(row.romaji),
    ipa: str(row.ipa),
    level: str(row.level),
    pos: str(row.pos),
    primaryZh: str(row.primaryZh),
    senses: Array.isArray(row.senses) ? row.senses.map(normalizeSense) : [],
    example:
      row.example && typeof row.example === 'object'
        ? { text: str(example.text), trans: str(example.trans), source: str(example.source) }
        : null,
    dicts: strList(row.dicts),
    source: str(row.source),
    score: num(row.score),
    reasons: strList(row.reasons),
    ...(Object.keys(extra).length ? { extra } : {})
  };
}

function normalizeGrammar(value: unknown): KnowledgeGrammarItem {
  const row = asRecord(value);
  return {
    id: str(row.id),
    name: str(row.name),
    level: str(row.level),
    meaning: str(row.meaning),
    formation: str(row.formation),
    explanation: str(row.explanation),
    usage: str(row.usage),
    example: str(row.example),
    exampleTranslation: str(row.exampleTranslation),
    patterns: strList(row.patterns)
  };
}

function errorFromBody(body: unknown): { code: string; message: string } {
  const row = asRecord(body);
  const error = asRecord(row.error);
  return {
    code: str(error.code) || str(row.code) || 'KNOWLEDGE_ERROR',
    message: str(error.message) || str(row.message) || '知识检索请求失败'
  };
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function createKnowledgeSearchService(
  options: KnowledgeServiceOptions = {}
): KnowledgeSearchService {
  const fetchImpl = resolveFetch(options);
  const nextRequestId =
    options.requestId ||
    (() =>
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `knowledge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  async function getJson<T>(path: string, signal?: AbortSignal): Promise<ApiResponse<T>> {
    const requestId = nextRequestId();
    try {
      const response = await fetchImpl(`${BASE}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = errorFromBody(body);
        return fail(
          MODULE,
          error.code || `HTTP_${response.status}`,
          error.message || `知识检索请求失败（HTTP ${response.status}）`,
          undefined,
          requestId,
          'remote'
        );
      }
      return ok(MODULE, body as T, requestId, 'remote');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return fail(MODULE, 'KNOWLEDGE_UNREACHABLE', `知识检索服务不可达：${message}`, undefined, requestId, 'remote');
    }
  }

  return {
    name: 'knowledgeSearch',
    async search(input: KnowledgeSearchInput) {
      const path = `/search${buildQuery({
        q: input.q,
        lang: input.lang,
        level: input.level,
        pos: input.pos,
        limit: input.limit
      })}`;
      const response = await getJson<KnowledgeSearchResult>(path);
      if (!response.success) return response;
      const body = asRecord(response.data);
      return ok(
        MODULE,
        {
          query: str(body.query) || input.q,
          count: num(body.count),
          hits: Array.isArray(body.hits) ? body.hits.map(normalizeHit) : []
        },
        response.meta.requestId,
        'remote'
      );
    },
    async entry(entryId: string) {
      const response = await getJson<{ entry: KnowledgeHit }>(
        `/entry/${encodeURIComponent(entryId)}`
      );
      if (!response.success) return response;
      const body = asRecord(response.data);
      return ok(
        MODULE,
        { entry: normalizeHit(body.entry) },
        response.meta.requestId,
        'remote'
      );
    },
    async grammar(input: KnowledgeGrammarInput) {
      const path = `/grammar${buildQuery({ q: input.q, limit: input.limit })}`;
      const response = await getJson<KnowledgeGrammarResult>(path);
      if (!response.success) return response;
      const body = asRecord(response.data);
      return ok(
        MODULE,
        {
          query: str(body.query) || input.q,
          items: Array.isArray(body.items) ? body.items.map(normalizeGrammar) : []
        },
        response.meta.requestId,
        'remote'
      );
    },
    async stats() {
      const response = await getJson<KnowledgeStats>('/stats');
      if (!response.success) return response;
      const body = asRecord(response.data);
      return ok(
        MODULE,
        {
          entries: num(body.entries),
          ja: num(body.ja),
          en: num(body.en),
          grammar: num(body.grammar),
          glossTokens: num(body.glossTokens),
          sentences: num(body.sentences),
          builtAt: str(body.builtAt),
          buildMs: num(body.buildMs),
          errors: strList(body.errors)
        },
        response.meta.requestId,
        'remote'
      );
    },
    async health(): Promise<ApiResponse<ServiceHealth>> {
      const response = await this.stats();
      const checkedAt = new Date().toISOString();
      if (!response.success) {
        return ok(MODULE, {
          service: 'knowledgeSearch',
          state: 'unavailable',
          mode: 'remote',
          detail: `${response.error.code}：${response.error.message}`,
          checkedAt
        });
      }
      return ok(MODULE, {
        service: 'knowledgeSearch',
        state: response.data.errors.length ? 'degraded' : 'ok',
        mode: 'remote',
        detail: `词条 ${response.data.entries} · 语法 ${response.data.grammar}`,
        checkedAt,
        metrics: {
          entries: response.data.entries,
          grammar: response.data.grammar,
          sentences: response.data.sentences,
          buildMs: response.data.buildMs
        }
      });
    }
  };
}
