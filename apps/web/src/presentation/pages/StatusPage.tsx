/* 服务状态页：逐服务调用真实健康检查，如实展示本地 / 远端能力边界。 */

import { useState } from 'react';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { Services } from '../../application/contracts';
import type { ServiceHealth } from '../../application/contracts/health';
import type {
  AccountProfile,
  SyncStatus
} from '../../application/contracts/account';
import type { AiStatus } from '../../application/contracts/ai';
import type { NotificationCapability } from '../../application/contracts/platform';
import { PageState } from '../components/PageState';
import { BackButton, PageHead } from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

interface HealthRow {
  key: string;
  label: string;
  health: ServiceHealth;
}

interface StatusData {
  rows: HealthRow[];
  ai: AiStatus;
  sync: SyncStatus;
  capability: NotificationCapability;
  profile: AccountProfile;
}

const SERVICE_DEFS: Array<{ key: string; label: string; run: (services: Services) => Promise<ServiceHealth> }> = [
  { key: 'dictionary', label: '辞书引擎', run: (s) => s.dictionary.health().then(unwrap) },
  { key: 'storage', label: '本地存储', run: (s) => s.storage.health().then(unwrap) },
  { key: 'learning', label: '学习引擎', run: (s) => s.learning.health().then(unwrap) },
  { key: 'platform', label: '平台通知', run: (s) => s.platform.health().then(unwrap) },
  { key: 'audio', label: '音效平台', run: (s) => s.audio.health().then(unwrap) },
  { key: 'ai', label: 'AI 服务', run: (s) => s.ai.health().then(unwrap) },
  { key: 'auth', label: '账号档案', run: (s) => s.auth.health().then(unwrap) },
  { key: 'sync', label: '云同步', run: (s) => s.sync.health().then(unwrap) }
];

const STATE_LABEL: Record<ServiceHealth['state'], string> = {
  ok: '正常',
  degraded: '受限',
  unavailable: '不可用'
};

async function loadStatus(services: Services): Promise<StatusData> {
  const rows = await Promise.all(
    SERVICE_DEFS.map(async (def): Promise<HealthRow> => {
      try {
        return { key: def.key, label: def.label, health: await def.run(services) };
      } catch (err) {
        return {
          key: def.key,
          label: def.label,
          health: {
            service: def.key,
            state: 'unavailable',
            mode: 'local',
            detail: err instanceof Error ? err.message : String(err),
            checkedAt: new Date().toISOString()
          }
        };
      }
    })
  );

  const [ai, sync, capability, profile] = await Promise.all([
    services.ai.status().then(unwrap),
    services.sync.status().then(unwrap),
    services.platform.capability().then(unwrap),
    services.auth.profile().then(unwrap)
  ]);

  return { rows, ai, sync, capability, profile };
}

function NotifyProbe() {
  const { services } = useServices();
  const [message, setMessage] = useState('');

  async function requestPermission() {
    const res = await services.platform.requestPermission();
    setMessage(
      res.success
        ? `权限状态：${res.data.permission}（${res.data.reason}）`
        : `${res.error.code}：${res.error.message}`
    );
  }

  async function sendTest() {
    const res = await services.platform.notify({
      title: 'TAPIN 通知测试',
      body: '这条通知由平台适配器真实发送。',
      tag: 'tapin-probe'
    });
    setMessage(
      res.success
        ? '已通过系统通知发送'
        : `${res.error.code}：${res.error.message}`
    );
  }

  return (
    <div className="probe">
      <div className="probe__actions">
        <button type="button" className="t-btn" data-variant="default" data-size="sm" onClick={requestPermission}>
          请求通知权限
        </button>
        <button type="button" className="t-btn" data-variant="primary" data-size="sm" onClick={sendTest}>
          发送测试通知
        </button>
      </div>
      {message && <p className="probe__message">{message}</p>}
    </div>
  );
}

export function StatusPage() {
  const { services } = useServices();
  const { state, reload } = useAsync(() => loadStatus(services));

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          title="服务状态"
          back={<BackButton to="/home" />}
        />
      }
    >
      <PageState state={state} onRetry={reload} loadingText="正在逐项检查服务…">
        {(data) => (
          <>
            <div className="status-head">
              <span className="status-head__count">
                {data.rows.filter((row) => row.health.state === 'ok').length} / {data.rows.length} 正常
              </span>
              <button type="button" className="t-btn" data-variant="ghost" data-size="sm" onClick={reload}>
                重新检查
              </button>
            </div>

            <ul className="status-list">
              {data.rows.map((row) => (
                <li key={row.key} className="status-row" data-state={row.health.state}>
                  <div className="status-row__top">
                    <span className="status-row__name">{row.label}</span>
                    <span className="status-pill">{STATE_LABEL[row.health.state]}</span>
                  </div>
                  <p className="status-row__detail">{row.health.detail}</p>
                  <div className="status-row__meta">
                    <span>模式 {row.health.mode === 'local' ? '本地' : '远端'}</span>
                    {row.health.metrics &&
                      Object.entries(row.health.metrics)
                        .filter(([, value]) => value !== null && value !== '')
                        .slice(0, 3)
                        .map(([key, value]) => (
                          <span key={key}>{key}: {String(value)}</span>
                        ))}
                  </div>
                </li>
              ))}
            </ul>

            <section className="panel">
              <h2 className="panel__title">能力边界</h2>
              <ul className="capability">
                <li>
                  <span>AI</span>
                  <strong>
                    {data.ai.configured
                      ? `${data.ai.providerLabel} · ${data.ai.model}`
                      : '未配置'}
                  </strong>
                  <p>{data.ai.reason}</p>
                  <p className="stat-note">
                    请求 {data.ai.usage.requests} · 成功 {data.ai.usage.successes} · 失败{' '}
                    {data.ai.usage.failures} · 缓存 {data.ai.usage.cached} · 超时{' '}
                    {data.ai.usage.timeouts}
                    {data.ai.usage.lastError ? ` · 最近错误 ${data.ai.usage.lastError}` : ''}
                  </p>
                </li>
                <li>
                  <span>云同步</span>
                  <strong>{data.sync.configured ? '已连接' : '未配置'}</strong>
                  <p>{data.sync.reason}</p>
                </li>
                <li>
                  <span>通知权限</span>
                  <strong>{data.capability.permission}</strong>
                  <p>{data.capability.reason}</p>
                </li>
                <li>
                  <span>本地档案</span>
                  <strong>{data.profile.displayName}</strong>
                  <p>标识 {data.profile.id} · 模式 {data.profile.mode}</p>
                </li>
              </ul>
            </section>

            <section className="panel">
              <h2 className="panel__title">通知通道验证</h2>
              <NotifyProbe />
            </section>
          </>
        )}
      </PageState>
    </PageShell>
  );
}
