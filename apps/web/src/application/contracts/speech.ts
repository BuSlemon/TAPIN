/* 系统语音朗读契约（T3）：单词 / 整句朗读共用一套口音、语速与播放控制。
 * 页面只依赖本契约；具体语音选择与浏览器差异由基础设施适配器处理。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

/** 英语口音：美音（en-US）/ 英音（en-GB）。 */
export type SpeechAccent = 'us' | 'uk';

export interface SpeechSettings {
  accent: SpeechAccent;
  /** 语速倍率；慢速由调用方在本次请求中覆盖，不写回设置。 */
  rate: number;
}

export const SPEECH_RATE_MIN = 0.5;
export const SPEECH_RATE_MAX = 1.4;
export const SPEECH_SLOW_RATE = 0.68;

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = { accent: 'us', rate: 0.92 };

export function clampSpeechRate(value: unknown, fallback = DEFAULT_SPEECH_SETTINGS.rate): number {
  const parsed =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) / 100 : fallback;
  return Math.min(SPEECH_RATE_MAX, Math.max(SPEECH_RATE_MIN, parsed));
}

export interface SpeechStatus {
  /** 当前环境是否提供 speechSynthesis。 */
  supported: boolean;
  speaking: boolean;
  paused: boolean;
  /** 已检测到的语音数量；部分浏览器异步加载，0 不代表最终不可用。 */
  voiceCount: number;
  english: { us: boolean; uk: boolean };
  japanese: boolean;
  reason: string;
}

export interface SpeechRequest {
  text: string;
  /** 学习语言（ja / en）；决定语音语种。 */
  lang: string;
  accent?: SpeechAccent;
  rate?: number;
}

export interface SpeechBoundary {
  charIndex: number;
  charLength: number;
}

export interface SpeechHandlers {
  onStart?: () => void;
  onBoundary?: (boundary: SpeechBoundary) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export interface SpeechHandle {
  readonly text: string;
  readonly lang: string;
  readonly rate: number;
  readonly voice: string;
  pause(): void;
  resume(): void;
  stop(): void;
  replay(): void;
  isPaused(): boolean;
}

export interface SpeechResult {
  supported: boolean;
  reason: string;
  handle: SpeechHandle | null;
  /** 实际朗读使用的语音语言，如 en-GB；无匹配语音时回退到同语种。 */
  voiceLang: string;
  /** 是否因缺少目标口音而回退到其它英语 / 日语语音。 */
  fallback: boolean;
}

export interface SpeechService {
  readonly name: 'speech';
  /** 设置页保存后即时生效。 */
  configure(settings: Partial<SpeechSettings>): void;
  /** 当前生效的口音与语速。 */
  settings(): SpeechSettings;
  status(): SpeechStatus;
  /** 开始朗读；同一时刻只保留一路语音，新请求会停止上一路。 */
  speak(request: SpeechRequest, handlers?: SpeechHandlers): SpeechResult;
  stop(): void;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
