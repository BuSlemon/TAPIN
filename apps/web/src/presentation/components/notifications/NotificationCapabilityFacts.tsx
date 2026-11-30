/* 平台通知能力的真实说明（P-12 通知中心复用）。
 * Web 只展示系统通知能力与状态，不再渲染模拟手机通知栏。
 */

import type {
  NotificationCapability,
  NotificationPermissionState
} from '../../../application/contracts/platform';
import { cx } from '../ui/primitives';

const PERMISSION_LABEL: Record<NotificationPermissionState, string> = {
  granted: '已授权',
  denied: '已拒绝（需在系统设置恢复）',
  default: '未请求',
  unsupported: '环境不支持'
};

export function NotificationCapabilityFacts({
  capability,
  className
}: {
  capability: NotificationCapability;
  className?: string;
}) {
  const facts = [
    { label: '系统通知', value: capability.supported ? '可用' : '不可用' },
    { label: '通知权限', value: PERMISSION_LABEL[capability.permission] },
    // 原生壳由系统级队列推送，不应再展示浏览器专属能力项。
    ...(capability.background
      ? [{ label: '后台推送', value: '支持（系统级）' }]
      : [
          { label: 'Service Worker', value: capability.serviceWorker ? '已注册' : '未注册' },
          { label: '后台定时', value: '不支持（浏览器限制）' }
        ]),
    { label: '能力说明', value: capability.reason }
  ];

  return (
    <dl className={cx('notif-facts', className)}>
      {facts.map((item) => (
        <div className="notif-facts__row" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
