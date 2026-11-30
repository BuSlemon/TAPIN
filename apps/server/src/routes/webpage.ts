/* 站内详情页来源网页正文：GET /api/web/page?url= 真实抓取并返回可读块。 */

import type { FastifyInstance } from 'fastify';
import { fetchWebPage, WebPageError, type WebPageDoc, type WebPageErrorCode } from '../webpage.ts';

export interface WebPageRouteOptions {
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<Array<{ address: string; family: number }>>;
}

/** 错误码 → HTTP 状态：参数错误 400、内网拦截 403、超时 504，其余按上游失败 502。 */
function statusOf(code: WebPageErrorCode): number {
  if (code === 'INVALID_URL') return 400;
  if (code === 'BLOCKED_HOST') return 403;
  if (code === 'TIMEOUT') return 504;
  return 502;
}

export async function webPageRoutes(app: FastifyInstance, options: WebPageRouteOptions = {}): Promise<void> {
  app.get('/api/web/page', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const url = typeof query.url === 'string' ? query.url.trim() : '';
    if (!url) {
      return reply.code(400).send({ ok: false, code: 'INVALID_URL', message: '缺少网页地址 url' });
    }

    let page: WebPageDoc;
    try {
      page = await fetchWebPage(url, { fetchImpl: options.fetchImpl, lookup: options.lookup });
    } catch (err) {
      if (err instanceof WebPageError) {
        return reply.code(statusOf(err.code)).send({ ok: false, code: err.code, message: err.message });
      }
      request.log.warn({ err, url }, 'webpage fetch failed');
      return reply.code(502).send({ ok: false, code: 'FETCH_FAILED', message: '网页抓取失败' });
    }
    return { ok: true, page };
  });
}
