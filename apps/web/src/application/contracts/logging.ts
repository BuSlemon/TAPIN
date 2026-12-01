/* 日志契约。
 * 统一分级与字段，禁止在业务代码里散落 console.log。
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: number;
  at: string;
  level: LogLevel;
  module: string;
  message: string;
  requestId?: string;
  context?: Record<string, unknown>;
}

export interface LogInput {
  module: string;
  message: string;
  requestId?: string;
  context?: Record<string, unknown>;
}

export interface LogService {
  readonly name: 'logging';
  debug(input: LogInput): void;
  info(input: LogInput): void;
  warn(input: LogInput): void;
  error(input: LogInput): void;
  list(limit?: number): LogEntry[];
  clear(): void;
}
