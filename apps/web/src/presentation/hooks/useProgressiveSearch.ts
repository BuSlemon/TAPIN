/* 五阶段异步检索：输入过程中依次推进
 * 1 本地补全 → 2 本地完整命中 → 3 本地相关/纠错 → 4 联网缓存候选 → 5 实时联网候选。
 * 每个阶段独立维护状态；查询变化时中止在途联网请求并丢弃过期响应。
 */

import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type {
  DictionaryCandidate,
  DictionaryCandidateResult,
  DictionaryHit,
  DictionarySearchResult,
  DictionarySuggestion
} from '../../application/contracts/dictionary';

export type PreviewStageId = 'lexical' | 'local' | 'related' | 'cache' | 'online';

export type PreviewStageStatus = 'idle' | 'loading' | 'ready' | 'error' | 'skipped';

export interface PreviewStage {
  id: PreviewStageId;
  label: string;
  status: PreviewStageStatus;
  count: number;
  detail: string;
}

export interface ProgressivePreview {
  active: boolean;
  query: string;
  lexical: DictionarySuggestion[];
  local: DictionaryHit[];
  related: DictionaryHit[];
  cacheCandidates: DictionaryCandidate[];
  onlineCandidates: DictionaryCandidate[];
  stages: PreviewStage[];
  hasFullMatch: boolean;
  /** 候选来源：缓存阶段命中则不再自动实时联网。 */
  candidateSource: 'cache' | 'online' | '';
  error: string;
}

const STAGE_META: Array<{ id: PreviewStageId; label: string }> = [
  { id: 'lexical', label: '补全' },
  { id: 'local', label: '完整' },
  { id: 'related', label: '相关' },
  { id: 'cache', label: '缓存' },
  { id: 'online', label: '联网' }
];

/** 停止输入后各阶段的推进节奏：补全最快，联网最慢且只在无完整命中时触发。 */
const LEXICAL_DEBOUNCE_MS = 250;
const LOCAL_DEBOUNCE_MS = 160;
const ONLINE_IDLE_MS = 500;
const LEXICAL_LIMIT = 24;
const LOCAL_LIMIT = 30;
const CANDIDATE_LIMIT = 8;

function idleStages(): PreviewStage[] {
  return STAGE_META.map((item) => ({ ...item, status: 'idle', count: 0, detail: '' }));
}

function emptyPreview(): ProgressivePreview {
  return {
    active: false,
    query: '',
    lexical: [],
    local: [],
    related: [],
    cacheCandidates: [],
    onlineCandidates: [],
    stages: idleStages(),
    hasFullMatch: false,
    candidateSource: '',
    error: ''
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('canceled'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('canceled'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function useProgressiveSearch(query: string, lang: string): ProgressivePreview {
  const { services } = useServices();
  const [preview, setPreview] = useState<ProgressivePreview>(emptyPreview);
  const seqRef = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    const controller = new AbortController();
    if (!q) {
      setPreview(emptyPreview());
      return () => controller.abort();
    }

    let disposed = false;
    const alive = () => !disposed && seqRef.current === seq;
    const patchStage = (id: PreviewStageId, patch: Partial<PreviewStage>) => {
      setPreview((prev) =>
        prev.active
          ? { ...prev, stages: prev.stages.map((item) => (item.id === id ? { ...item, ...patch } : item)) }
          : prev
      );
    };

    setPreview({
      ...emptyPreview(),
      active: true,
      query: q,
      stages: idleStages().map((item) =>
        item.id === 'lexical' ? { ...item, status: 'loading' } : item
      )
    });

    /* 阶段 1：本地补全，一次返回按语言偏好与词形排序。 */
    const lexicalTimer = setTimeout(() => {
      services.dictionary
        .suggest(q, LEXICAL_LIMIT)
        .then(unwrap)
        .then((items) => {
          if (!alive()) return;
          const seen = new Set<string>();
          const scoped = items
            .filter((item) => {
              if (seen.has(item.entry.entryId)) return false;
              seen.add(item.entry.entryId);
              return true;
            })
            .sort((a, b) => {
              const langDiff = (a.entry.lang === lang ? 0 : 1) - (b.entry.lang === lang ? 0 : 1);
              if (langDiff !== 0) return langDiff;
              return a.entry.headword.localeCompare(b.entry.headword);
            })
            .slice(0, 16);
          setPreview((prev) =>
            prev.active
              ? {
                  ...prev,
                  lexical: scoped,
                  stages: prev.stages.map((item) =>
                    item.id === 'lexical'
                      ? {
                          ...item,
                          status: 'ready',
                          count: scoped.length,
                          detail: scoped.length ? '本地词形补全' : '本地无补全'
                        }
                      : item
                  )
                }
              : prev
          );
        })
        .catch((error) => {
          if (alive()) patchStage('lexical', { status: 'error', detail: messageOf(error) });
        });
    }, LEXICAL_DEBOUNCE_MS);

    /* 阶段 2-5：本地检索 → 缓存候选 → 实时联网，逐段推进。 */
    const localTimer = setTimeout(async () => {
      if (!alive()) return;
      patchStage('local', { status: 'loading' });

      let result: DictionarySearchResult | null = null;
      try {
        result = await services.dictionary.search(q, { limit: LOCAL_LIMIT, lang }).then(unwrap);
      } catch (error) {
        if (alive()) patchStage('local', { status: 'error', detail: messageOf(error) });
      }
      if (!result || !alive()) return;

      const full = result.results.filter((hit) => hit.tier === 'full');
      const related = result.results.filter((hit) => hit.tier !== 'full');
      const hasFullMatch = full.length > 0 || result.hasFullMatch === true;
      setPreview((prev) =>
        prev.active
          ? {
              ...prev,
              local: full,
              related,
              hasFullMatch,
              stages: prev.stages.map((item) => {
                if (item.id === 'local') {
                  return {
                    ...item,
                    status: 'ready',
                    count: full.length,
                    detail: full.length ? '本地完整命中' : '本地无完整命中'
                  };
                }
                if (item.id === 'related') {
                  return {
                    ...item,
                    status: 'ready',
                    count: related.length,
                    detail: related.length ? '相关与纠错候选' : '无相关候选'
                  };
                }
                return item;
              })
            }
          : prev
      );

      if (hasFullMatch) {
        patchStage('cache', { status: 'skipped', detail: '本地已完整命中，跳过联网' });
        patchStage('online', { status: 'skipped', detail: '本地已完整命中，跳过联网' });
        return;
      }
      if (typeof services.dictionary.searchOnline !== 'function') {
        patchStage('cache', { status: 'skipped', detail: '当前环境不支持联网检索' });
        patchStage('online', { status: 'skipped', detail: '当前环境不支持联网检索' });
        return;
      }

      /* 阶段 4：仅读缓存，不发网络请求。 */
      patchStage('cache', { status: 'loading' });
      let cached: DictionaryCandidateResult | null = null;
      try {
        cached = await services.dictionary
          .searchOnline(q, { lang, limit: CANDIDATE_LIMIT, cacheOnly: true })
          .then(unwrap);
      } catch (error) {
        if (alive()) patchStage('cache', { status: 'error', detail: messageOf(error) });
      }
      if (!alive()) return;
      if (cached) {
        const cachedCandidates = cached.candidates;
        setPreview((prev) =>
          prev.active
            ? {
                ...prev,
                cacheCandidates: cachedCandidates,
                candidateSource: cachedCandidates.length ? 'cache' : prev.candidateSource,
                stages: prev.stages.map((item) =>
                  item.id === 'cache'
                    ? {
                        ...item,
                        status: 'ready',
                        count: cachedCandidates.length,
                        detail: cachedCandidates.length
                          ? cached.stale
                            ? '缓存已过期，仍可参考'
                            : '命中本地缓存'
                          : '暂无缓存候选'
                      }
                    : item
                )
              }
            : prev
        );
        if (cachedCandidates.length) {
          patchStage('online', { status: 'skipped', detail: '已有缓存候选，可手动刷新' });
          return;
        }
      }

      /* 阶段 5：无完整命中且无缓存时，安静等待后实时联网。 */
      try {
        await wait(ONLINE_IDLE_MS, controller.signal);
      } catch {
        return;
      }
      if (!alive()) return;
      patchStage('online', { status: 'loading' });
      try {
        const live = await services.dictionary
          .searchOnline(q, { lang, limit: CANDIDATE_LIMIT, signal: controller.signal })
          .then(unwrap);
        if (!live || !alive()) return;
        setPreview((prev) =>
          prev.active
            ? {
                ...prev,
                onlineCandidates: live.candidates,
                candidateSource: live.candidates.length ? 'online' : prev.candidateSource,
                stages: prev.stages.map((item) =>
                  item.id === 'online'
                    ? {
                        ...item,
                        status: 'ready',
                        count: live.candidates.length,
                        detail: live.degraded
                          ? '部分来源不可用'
                          : live.candidates.length
                            ? '实时联网候选'
                            : '联网无候选'
                      }
                    : item
                ),
                error: live.candidates.length ? '' : prev.error
              }
            : prev
        );
      } catch (error) {
        if (alive()) patchStage('online', { status: 'error', detail: messageOf(error) });
      }
    }, LOCAL_DEBOUNCE_MS);

    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(lexicalTimer);
      clearTimeout(localTimer);
    };
  }, [query, lang, services]);

  return preview;
}
