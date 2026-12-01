/* 服务健康检查的统一结构。
 * 每个服务必须如实报告运行状态与所处模式（本地 / 远端）。
 */

export type ServiceHealthState = 'ok' | 'degraded' | 'unavailable';

export interface ServiceHealth {
  service: string;
  state: ServiceHealthState;
  mode: 'local' | 'remote';
  detail: string;
  checkedAt: string;
  metrics?: Record<string, number | string | boolean | null>;
}
