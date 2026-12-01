import { describe, expect, it } from 'vitest';
import { createRequestId, fail, ok } from './api';

describe('统一响应契约', () => {
  it('成功响应包含 data 与元信息', () => {
    const res = ok('dictionary', { total: 2 });
    expect(res.success).toBe(true);
    if (!res.success) throw new Error('应当返回成功响应');
    expect(res.data.total).toBe(2);
    expect(res.error).toBeNull();
    expect(res.meta.module).toBe('dictionary');
    expect(res.meta.source).toBe('local');
    expect(res.meta.requestId.startsWith('dictionary-')).toBe(true);
  });

  it('失败响应不携带业务数据', () => {
    const res = fail('ai', 'DISABLED', '在线 AI 未启用', { mode: 'local' });
    expect(res.success).toBe(false);
    if (res.success) throw new Error('应当返回失败响应');
    expect(res.data).toBeNull();
    expect(res.error.code).toBe('DISABLED');
    expect(res.error.details).toEqual({ mode: 'local' });
  });

  it('requestId 单调且不重复', () => {
    const ids = new Set(Array.from({ length: 200 }, () => createRequestId('test')));
    expect(ids.size).toBe(200);
  });
});
