/* 表现层音效入口：优先使用注入的音频服务；没有服务上下文时静默返回 null。
 * 这样组件可以在测试或独立预览中渲染，不因缺少音频适配器而崩溃。
 */

import type { AudioService } from '../../application/contracts/audio';
import { useOptionalServices } from '../../app/ServicesProvider';

export function useSfx(): AudioService | null {
  const context = useOptionalServices();
  return context?.services.audio ?? null;
}
