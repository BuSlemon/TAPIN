/* 日志本地实现：内存环形缓冲 + 危险级别同步到控制台。
 * 不写入 localStorage，避免与服务数据争用同一存储配额。
 */

import type { LogEntry, LogInput, LogLevel, LogService } from '../../application/contracts/logging';

const MAX_ENTRIES = 200;

export function createLocalLogService(): LogService {
  let seq = 0;
  const buffer: LogEntry[] = [];

  function push(level: LogLevel, input: LogInput): void {
    seq += 1;
    const entry: LogEntry = {
      id: seq,
      at: new Date().toISOString(),
      level,
      module: input.module,
      message: input.message
    };
    if (input.requestId) entry.requestId = input.requestId;
    if (input.context) entry.context = input.context;
    buffer.push(entry);
    if (buffer.length > MAX_ENTRIES) buffer.splice(0, buffer.length - MAX_ENTRIES);
    if (level === 'error') console.error(`[${entry.module}] ${entry.message}`, entry.context ?? '');
    else if (level === 'warn') console.warn(`[${entry.module}] ${entry.message}`, entry.context ?? '');
  }

  return {
    name: 'logging',
    debug(input: LogInput): void {
      push('debug', input);
    },
    info(input: LogInput): void {
      push('info', input);
    },
    warn(input: LogInput): void {
      push('warn', input);
    },
    error(input: LogInput): void {
      push('error', input);
    },
    list(limit = 50): LogEntry[] {
      const size = Math.max(1, Math.min(MAX_ENTRIES, Math.trunc(limit)));
      return buffer.slice(-size).reverse();
    },
    clear(): void {
      buffer.length = 0;
    }
  };
}
