/* 音效与触感平台契约（阶段 5 / U-06）。
 * 音效由浏览器实时合成，不依赖音频文件；调用方只描述语义，不关心合成细节。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export type SoundName =
  | 'tap'
  | 'combo'
  | 'wrong'
  | 'fullCombo'
  | 'extra'
  | 'settle'
  | 'achievement'
  | 'notif';

/** 与设置页的 sfx 分区同构；部分更新用于即时生效。 */
export interface AudioSettings {
  enabled: boolean;
  volume: number;
  combo: boolean;
  result: boolean;
  haptic: boolean;
}

export interface AudioStatus {
  /** 当前环境是否提供 Web Audio。 */
  supported: boolean;
  /** 是否已完成首次交互解锁（浏览器自动播放策略）。 */
  unlocked: boolean;
  state: 'running' | 'suspended' | 'closed' | 'unavailable';
}

export interface AudioService {
  readonly name: 'audio';
  /** 应用设置变更时同步音量与分组开关。 */
  configure(settings: Partial<AudioSettings>): void;
  /** 首次用户交互时解锁音频上下文。 */
  unlock(): void;
  /** 播放语义音效；未解锁、被关闭或不支持时静默降级。 */
  play(name: SoundName, arg?: number): void;
  /** 触发触感（支持的平台）；未开启或不支持时忽略。 */
  haptic(pattern: number | number[]): void;
  /** 同步读取能力状态，不创建音频上下文。 */
  status(): AudioStatus;
  health(): Promise<ApiResponse<ServiceHealth>>;
}

export const SOUND_NAMES: SoundName[] = [
  'tap',
  'combo',
  'wrong',
  'fullCombo',
  'extra',
  'settle',
  'achievement',
  'notif'
];
