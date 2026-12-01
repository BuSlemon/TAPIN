/* 本地适配器公共守卫：把同步异常统一转换为失败响应，避免每个方法重复 try/catch。 */

import { fail, type ApiResponse } from '../../shared/api';

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function guard<T>(module: string, run: () => ApiResponse<T>): Promise<ApiResponse<T>> {
  try {
    return Promise.resolve(run());
  } catch (err) {
    return Promise.resolve(fail<T>(module, codeOf(err), errorMessage(err)));
  }
}

/** 异步守卫：Dexie 操作与迁移使用，错误码透传 LocalDataError.code。 */
export async function guardAsync<T>(
  module: string,
  run: () => Promise<ApiResponse<T>>
): Promise<ApiResponse<T>> {
  try {
    return await run();
  } catch (err) {
    return fail<T>(module, codeOf(err), errorMessage(err));
  }
}

function codeOf(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return 'LOCAL_ADAPTER_ERROR';
}

export function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function numberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'number' && Number.isFinite(item)) out[key] = item;
  }
  return out;
}
