/* 本地 Agent 接入端点：签发 agent token、查询在线状态、WebSocket 接管通道。 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { issueAgentToken, userFromRequest, type VerifiedUser } from '../auth.ts';
import { agentStatus, attachAgent, detachAgent, handleAgentFrame } from '../agent.ts';
import { aiConfigured } from '../config.ts';

function authOf(request: FastifyRequest): VerifiedUser | null {
  return userFromRequest(
    request.headers as Record<string, unknown>,
    (request.query || {}) as Record<string, unknown>
  );
}

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/agent/token', async (request, reply) => {
    const user = authOf(request);
    if (!user) {
      return reply.code(401).send({ error: { code: 'AUTH_REQUIRED', message: '请先以访客身份进入' } });
    }
    if (user.scope !== 'user') {
      return reply.code(403).send({
        error: { code: 'AGENT_TOKEN_NOT_ALLOWED', message: 'Agent token 不能签发新 token' }
      });
    }
    const issued = issueAgentToken(user);
    return { token: issued.token, expiresAt: issued.expiresAt, protocol: 1 };
  });

  app.get('/api/agent/status', async (request, reply) => {
    const user = authOf(request);
    if (!user) {
      return reply.code(401).send({ error: { code: 'AUTH_REQUIRED', message: '请先以访客身份进入' } });
    }
    const status = agentStatus(user.id);
    return {
      protocol: 1,
      online: status.online,
      agent: status.agent,
      aiConfigured: aiConfigured(),
      wsPath: '/ws/agent'
    };
  });

  // token 走查询参数（浏览器 WS 无法自定义 Header），降低该路由日志级别以避免 token 落入访问日志
  app.get('/ws/agent', { websocket: true, logLevel: 'warn' }, (socket, request) => {
    const user = authOf(request);
    if (!user || user.scope !== 'agent') {
      socket.close(4401, 'unauthorized');
      return;
    }
    attachAgent(user.id, user.displayName, socket);
    socket.on('message', (data: unknown) => handleAgentFrame(user.id, socket, data));
    socket.on('close', () => detachAgent(user.id, socket));
    socket.on('error', () => detachAgent(user.id, socket));
  });
}
