/* TAPIN 服务端入口：身份、知识检索、AI 对话、来源网页正文；协作房间的 REST/WS 在 P3 接入。 */

import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { aiConfigured, config } from './config.ts';
import { closeDb, getDb } from './db.ts';
import { guestLogin, getUser, userFromRequest } from './auth.ts';
import { initKnowledge, knowledgeStats } from './knowledge.ts';
import { knowledgeRoutes } from './routes/knowledge.ts';
import { aiRoutes } from './routes/ai.ts';
import { agentRoutes } from './routes/agent.ts';
import { webPageRoutes } from './routes/webpage.ts';

async function main(): Promise<void> {
  initKnowledge();
  const stats = knowledgeStats();
  getDb();

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL || 'info' },
    bodyLimit: 512 * 1024,
    trustProxy: true
  });

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const allowed =
        config.corsOrigins.includes(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      callback(null, allowed);
    },
    credentials: false
  });

  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

  app.get('/api/health', async () => ({
    ok: true,
    service: 'tapin-server',
    version: '0.1.0',
    uptimeSec: Math.round(process.uptime()),
    ai: { configured: aiConfigured(), model: aiConfigured() ? config.ai.model : '' },
    knowledge: { entries: stats.entries, ja: stats.ja, en: stats.en, grammar: stats.grammar, builtAt: stats.builtAt }
  }));

  app.post('/api/auth/guest', async (request, reply) => {
    try {
      const body = (request.body || {}) as Record<string, unknown>;
      const user = guestLogin(getDb(), body);
      return { userId: user.id, token: user.token, displayName: user.displayName };
    } catch (err) {
      const error = err as Error & { code?: string };
      return reply.code(400).send({
        error: { code: error.code || 'AUTH_FAILED', message: error.message || '访客身份创建失败' }
      });
    }
  });

  app.get('/api/auth/me', async (request, reply) => {
    const user = userFromRequest(
      request.headers as Record<string, unknown>,
      (request.query || {}) as Record<string, unknown>
    );
    if (!user) return reply.code(401).send({ error: { code: 'AUTH_REQUIRED', message: '未登录' } });
    const stored = getUser(getDb(), user.id) || user;
    return { userId: stored.id, displayName: stored.displayName };
  });

  await app.register(knowledgeRoutes);
  await app.register(aiRoutes);
  await app.register(agentRoutes);
  await app.register(webPageRoutes);

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: `接口不存在：${request.method} ${request.url}` } });
  });

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    const status = typeof error.statusCode === 'number' && error.statusCode >= 400 ? error.statusCode : 500;
    reply.code(status).send({
      error: {
        code: status === 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST',
        message: status === 500 ? '服务端内部错误' : error.message
      }
    });
  });

  const shutdown = async (): Promise<void> => {
    await app.close();
    closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    `knowledge ready: ${stats.entries} entries (ja ${stats.ja} / en ${stats.en}), grammar ${stats.grammar}, ` +
      `${stats.glossTokens} gloss tokens, build ${stats.buildMs}ms`
  );
  if (stats.errors.length) app.log.warn({ errors: stats.errors }, 'knowledge load warnings');
  if (!aiConfigured()) {
    app.log.warn('AI 未配置：请在 apps/server/.env 设置 AI_BASE_URL / AI_API_KEY / AI_MODEL');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
