/* speechSynthesis 兼容层：Android WebView 不提供真实语音合成，
 * 原生壳内用 TapinSpeech 插件实现最小可用的 speechSynthesis / SpeechSynthesisUtterance。
 * 旧运行时（js/audio.js）完全按标准 API 调用，无需改动冻结代码。
 *
 * 设计约束：
 * - 语音列表来自设备真实支持的语言；缺语言时 getVoices() 不返回该语音，
 *   旧题型系统因此不会生成无法朗读的听力题（不伪造能力）。
 * - boundary 事件来自系统 onRangeStart 的真实字符位置。
 * - 系统 TTS 不支持暂停/续播，pause 为停止、resume 重新朗读（如实降级）。
 */

import { registerPlugin } from '@capacitor/core';
import { isNative } from './shell';

export interface SpeechVoice {
  lang: string;
  name: string;
  localService: boolean;
  default: boolean;
  voiceURI: string;
}

export type SpeechEventName = 'start' | 'boundary' | 'done' | 'error';

export interface SpeechEventPayload {
  utteranceId?: string;
  charIndex?: number;
  charLength?: number;
  message?: string;
}

export interface NativeSpeechBridge {
  speak(options: {
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    utteranceId: string;
  }): Promise<unknown>;
  stop(): Promise<unknown>;
  addListener(event: SpeechEventName, callback: (data: SpeechEventPayload) => void): unknown;
}

interface TapinSpeechPlugin extends NativeSpeechBridge {
  languages(): Promise<{ languages?: string[] }>;
}

class ShimUtterance {
  text: string;
  lang = '';
  rate = 1;
  pitch = 1;
  volume = 1;
  voice: SpeechVoice | null = null;
  onstart: ((event?: unknown) => void) | null = null;
  onboundary: ((event: { charIndex: number; charLength: number }) => void) | null = null;
  onend: ((event?: unknown) => void) | null = null;
  onerror: ((event?: { error?: string }) => void) | null = null;

  constructor(text = '') {
    this.text = text;
  }
}

function byPrefix(voices: SpeechVoice[], lang: string): SpeechVoice | null {
  const prefix = /^ja/i.test(lang) ? 'ja' : 'en';
  return voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix)) ?? null;
}

/** 安装兼容层，返回创建的合成器实例（供测试断言）。 */
export function installSpeechShim(
  bridge: NativeSpeechBridge,
  voices: SpeechVoice[],
  host: Record<string, unknown>
): unknown {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  let counter = 0;
  let current: { utterance: ShimUtterance; id: string } | null = null;

  const emitVoicesChanged = (): void => {
    const set = listeners.get('voiceschanged');
    set?.forEach((handler) => {
      try {
        handler();
      } catch {
        /* 监听方异常不影响兼容层 */
      }
    });
  };

  const synth = {
    speaking: false,
    pending: false,
    paused: false,

    getVoices(): SpeechVoice[] {
      return voices.slice();
    },

    addEventListener(type: string, handler: (...args: unknown[]) => void): void {
      const set = listeners.get(type) ?? new Set();
      set.add(handler);
      listeners.set(type, set);
      if (type === 'voiceschanged') setTimeout(emitVoicesChanged, 0);
    },

    removeEventListener(type: string, handler: (...args: unknown[]) => void): void {
      listeners.get(type)?.delete(handler);
    },

    speak(utterance: ShimUtterance): void {
      const id = `u-${(counter += 1)}`;
      current = { utterance, id };
      synth.speaking = true;
      const lang = utterance.lang || byPrefix(voices, 'en')?.lang || 'en-US';
      const rate = utterance.rate || 0.92;
      bridge
        .speak({ text: utterance.text, lang, rate, pitch: utterance.pitch || 1, utteranceId: id })
        .catch(() => {
          if (current?.id !== id) return;
          synth.speaking = false;
          current = null;
          utterance.onerror?.({ error: 'synthesis-failed' });
        });
    },

    cancel(): void {
      current = null;
      synth.speaking = false;
      synth.paused = false;
      void Promise.resolve(bridge.stop()).catch(() => undefined);
    },

    /** 系统 TTS 无暂停能力：停止播放，resume 时从头朗读。 */
    pause(): void {
      if (!current) return;
      synth.paused = true;
      void Promise.resolve(bridge.stop()).catch(() => undefined);
    },

    resume(): void {
      if (!current || !synth.paused) return;
      synth.paused = false;
      const utterance = current.utterance;
      current = null;
      synth.speak(utterance);
    }
  };

  bridge.addListener('start', (data) => {
    if (!current || current.id !== data.utteranceId) return;
    current.utterance.onstart?.({});
  });

  bridge.addListener('boundary', (data) => {
    if (!current || current.id !== data.utteranceId) return;
    current.utterance.onboundary?.({
      charIndex: Number(data.charIndex) || 0,
      charLength: Number(data.charLength) || 0
    });
  });

  bridge.addListener('done', (data) => {
    if (!current || current.id !== data.utteranceId) return;
    const utterance = current.utterance;
    current = null;
    synth.speaking = false;
    utterance.onend?.({});
  });

  bridge.addListener('error', (data) => {
    if (!current || current.id !== data.utteranceId) return;
    const utterance = current.utterance;
    current = null;
    synth.speaking = false;
    utterance.onerror?.({ error: data.message ?? 'synthesis-failed' });
  });

  host.speechSynthesis = synth;
  host.SpeechSynthesisUtterance = ShimUtterance;
  return synth;
}

function voiceName(lang: string): string {
  if (/^ja/i.test(lang)) return 'Android TTS 日本語';
  if (/^en/i.test(lang)) return 'Android TTS English';
  return `Android TTS ${lang}`;
}

/** 原生壳启动时注入兼容层；浏览器或已有真实语音时返回 false。 */
export async function installNativeSpeech(host?: Window): Promise<boolean> {
  if (!isNative()) return false;
  const target = host ?? (typeof window !== 'undefined' ? window : null);
  if (!target) return false;
  const existing = (target as unknown as { speechSynthesis?: { getVoices?: () => unknown[] } }).speechSynthesis;
  if (typeof existing?.getVoices === 'function' && (existing.getVoices()?.length ?? 0) > 0) {
    return false;
  }
  try {
    const plugin = registerPlugin<TapinSpeechPlugin>('TapinSpeech');
    const result = await plugin.languages();
    const languages = Array.isArray(result?.languages) ? result.languages : [];
    if (!languages.length) return false;
    const voices: SpeechVoice[] = languages.map((lang) => ({
      lang,
      name: voiceName(lang),
      localService: true,
      default: true,
      voiceURI: `tapin-${lang}`
    }));
    installSpeechShim(plugin, voices, target as unknown as Record<string, unknown>);
    return true;
  } catch {
    /* 语音引擎不可用时保持“无语音”，旧题型系统会自动不生成听力题 */
    return false;
  }
}
