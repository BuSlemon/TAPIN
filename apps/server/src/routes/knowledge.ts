import type { FastifyInstance } from 'fastify';
import { entryById, grammarSearch, knowledgeStats, search } from '../knowledge.ts';

export async function knowledgeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/knowledge/stats', async () => knowledgeStats());

  app.get('/api/knowledge/search', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const q = typeof query.q === 'string' ? query.q : '';
    if (!q.trim()) {
      return reply.code(400).send({ error: { code: 'QUERY_REQUIRED', message: '缺少检索内容 q' } });
    }
    const hits = search(q, {
      lang: typeof query.lang === 'string' ? query.lang : undefined,
      level: typeof query.level === 'string' ? query.level : undefined,
      pos: typeof query.pos === 'string' ? query.pos : undefined,
      limit: typeof query.limit === 'string' ? Number(query.limit) : 8
    });
    return { query: q, count: hits.length, hits };
  });

  app.get('/api/knowledge/entry/:entryId', async (request, reply) => {
    const { entryId } = request.params as { entryId: string };
    const entry = entryById(entryId);
    if (!entry) return reply.code(404).send({ error: { code: 'ENTRY_NOT_FOUND', message: '词条不存在' } });
    return { entry };
  });

  app.get('/api/knowledge/grammar', async (request) => {
    const query = request.query as Record<string, unknown>;
    const q = typeof query.q === 'string' ? query.q : '';
    const limit = typeof query.limit === 'string' ? Number(query.limit) : 5;
    return { query: q, items: q ? grammarSearch(q, limit) : [] };
  });
}
