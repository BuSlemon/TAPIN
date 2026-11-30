/* 服务端配置：只从环境变量读取，密钥不写入仓库。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..', '..');

try {
  process.loadEnvFile(path.join(SERVER_ROOT, '.env'));
} catch {
  /* 没有 .env 时使用进程环境变量；不自动创建，避免误提交密钥。 */
}

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(SERVER_ROOT, 'data');

fs.mkdirSync(dataDir, { recursive: true });

export const config = {
  host: process.env.HOST || '0.0.0.0',
  port: num(process.env.PORT, 8787),
  dataDir,
  dbFile: path.join(dataDir, 'tapin.db'),
  ai: {
    baseUrl: (process.env.AI_BASE_URL || '').trim().replace(/\/+$/, ''),
    apiKey: (process.env.AI_API_KEY || '').trim(),
    model: (process.env.AI_MODEL || '').trim(),
    timeoutMs: num(process.env.AI_TIMEOUT_MS, 75_000)
  },
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  limits: {
    messageChars: 2_000,
    promptChars: 4_000,
    historyMessages: 20,
    aiPerMinute: 5,
    concurrentAiPerUser: 1
  }
} as const;

export function aiConfigured(): boolean {
  return Boolean(config.ai.baseUrl && config.ai.apiKey && config.ai.model);
}

export function aiChatEndpoint(): string {
  const base = config.ai.baseUrl;
  if (!base) return '';
  if (/\/chat\/completions$/.test(base)) return base;
  return `${base}/chat/completions`;
}
