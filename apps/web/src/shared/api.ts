/* 统一响应契约
 * 与既有 WF.Dict 响应结构对齐，未来映射 REST /api/v1：
 * { success, data, error, meta }
 */

export type ServiceSource = 'local' | 'remote';

export interface ApiMeta {
  requestId: string;
  at: string;
  source: ServiceSource;
  module: string;
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export type ApiResponse<T> =
  | { success: true; data: T; error: null; meta: ApiMeta }
  | { success: false; data: null; error: ApiError; meta: ApiMeta };

let counter = 0;

export function createRequestId(module: string): string {
  counter = (counter + 1) % 1_000_000;
  const time = Date.now().toString(36);
  const seq = counter.toString(36);
  return `${module}-${time}-${seq}`;
}

export function ok<T>(module: string, data: T, requestId?: string, source: ServiceSource = 'local'): ApiResponse<T> {
  return {
    success: true,
    data,
    error: null,
    meta: {
      requestId: requestId || createRequestId(module),
      at: new Date().toISOString(),
      source,
      module
    }
  };
}

export function fail<T = never>(
  module: string,
  code: string,
  message: string,
  details?: unknown,
  requestId?: string,
  source: ServiceSource = 'local'
): ApiResponse<T> {
  const error: ApiError = { code, message };
  if (details !== undefined) error.details = details;
  return {
    success: false,
    data: null,
    error,
    meta: {
      requestId: requestId || createRequestId(module),
      at: new Date().toISOString(),
      source,
      module
    }
  };
}

/** 页面层把失败响应转为异常，交给统一的异步状态组件处理。 */
export function unwrap<T>(response: ApiResponse<T>): T {
  if (!response.success) {
    throw new Error(`${response.error.code}：${response.error.message}`);
  }
  return response.data;
}
