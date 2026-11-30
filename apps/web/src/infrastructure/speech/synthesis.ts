/* 系统语音朗读适配器（T3）。
 * 直接使用浏览器 speechSynthesis，统一处理：
 * - 英语美音 / 英音语音选择与同语种回退（回退原因如实上报，不伪装成功）；
 * - 语速、暂停 / 继续 / 停止 / 重播；
 * - 整句 boundary 事件（供逐词高亮），旧会话的迟到回调直接丢弃；
 * - 日语口语化替换复用旧运行时的等价规则，等长替换不破坏 boundary 字位。
 */

import type { ApiResponse } from '../../shared/api';
import { ok } from '../../shared/api';
import type { ServiceHealth } from '../../application/contracts/health';
import type {
  SpeechAccent,
  SpeechHandle,
  SpeechHandlers,
  SpeechRequest,
  SpeechResult,
  SpeechService,
  SpeechSettings,
  SpeechStatus
} from '../../application/contracts/speech';
import { DEFAULT_SPEECH_SETTINGS, clampSpeechRate } from '../../application/contracts/speech';

const MODULE = 'speech';

interface VoiceLike {
  name?: string;
  lang?: string;
  localService?: boolean;
  default?: boolean;
}

export interface SpeechEngineDeps {
  /** 测试注入；生产使用 window.speechSynthesis。 */
  getSynth?: () => SpeechSynthesis | null;
  createUtterance?: (text: string) => SpeechSynthesisUtterance;
  voices?: (synth: SpeechSynthesis) => VoiceLike[];
  /** 日语口语化替换（は→わ 等）；默认读取旧运行时 WF.Audio.jaPron。 */
  japaneseSay?: (text: string) => string;
}

function defaultGetSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined') return null;
  return window.speechSynthesis ?? null;
}

function defaultCreateUtterance(text: string): SpeechSynthesisUtterance {
  return new window.SpeechSynthesisUtterance(text);
}

function defaultVoices(synth: SpeechSynthesis): VoiceLike[] {
  try {
    return synth.getVoices();
  } catch {
    return [];
  }
}

function legacyJapaneseSay(text: string): string {
  if (typeof window === 'undefined') return text;
  const wf = (window as unknown as { WF?: { Audio?: { jaPron?: (value: string) => string } } }).WF;
  const fn = wf?.Audio?.jaPron;
  if (typeof fn !== 'function') return text;
  try {
    return fn(text);
  } catch {
    return text;
  }
}

function familyOf(lang: string): 'ja' | 'en' | 'zh' | '' {
  const code = String(lang || '').toLowerCase();
  if (code.startsWith('ja')) return 'ja';
  if (code.startsWith('en')) return 'en';
  if (code.startsWith('zh')) return 'zh';
  return '';
}

function targetLangOf(lang: string, accent: SpeechAccent): string {
  const family = familyOf(lang);
  if (family === 'ja') return 'ja-JP';
  if (family === 'zh') return 'zh-CN';
  return accent === 'uk' ? 'en-GB' : 'en-US';
}

function normLang(value: string | undefined): string {
  return String(value || '').replace('_', '-').toLowerCase();
}

function pickVoice(
  voices: VoiceLike[],
  target: string
): { voice: SpeechSynthesisVoice | null; lang: string; fallback: boolean } {
  const list = voices.filter((voice) => normLang(voice.lang));
  if (list.length === 0) return { voice: null, lang: target, fallback: false };
  const exact = list.filter((voice) => normLang(voice.lang) === target.toLowerCase());
  const family = target.slice(0, 2).toLowerCase();
  const same = list.filter((voice) => normLang(voice.lang).startsWith(family));
  const pool = exact.length > 0 ? exact : same;
  const chosen =
    pool.find((voice) => voice.localService) ??
    pool.find((voice) => voice.default) ??
    pool[0];
  if (!chosen) return { voice: null, lang: target, fallback: false };
  return {
    voice: chosen as SpeechSynthesisVoice,
    lang: String(chosen.lang).replace('_', '-'),
    fallback: !exact.includes(chosen)
  };
}

export function createSpeechService(deps: SpeechEngineDeps = {}): SpeechService {
  const getSynth = deps.getSynth ?? defaultGetSynth;
  const createUtterance = deps.createUtterance ?? defaultCreateUtterance;
  const readVoices = deps.voices ?? defaultVoices;
  const japaneseSay = deps.japaneseSay ?? legacyJapaneseSay;

  let config: SpeechSettings = { ...DEFAULT_SPEECH_SETTINGS };
  let session = 0;
  let current: { id: number; paused: boolean } | null = null;

  function voicesOf(): VoiceLike[] {
    const synth = getSynth();
    if (!synth) return [];
    try {
      return readVoices(synth) ?? [];
    } catch {
      return [];
    }
  }

  function stop(): void {
    session += 1;
    current = null;
    const synth = getSynth();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      /* 取消失败不影响后续朗读尝试。 */
    }
  }

  function speak(request: SpeechRequest, handlers: SpeechHandlers = {}): SpeechResult {
    const synth = getSynth();
    if (!synth) {
      return {
        supported: false,
        reason: '当前环境不支持系统语音',
        handle: null,
        voiceLang: '',
        fallback: false
      };
    }
    const text = String(request.text ?? '').trim();
    if (!text) {
      return {
        supported: false,
        reason: '缺少需要朗读的文本',
        handle: null,
        voiceLang: '',
        fallback: false
      };
    }

    const accent = request.accent ?? config.accent;
    const rate = clampSpeechRate(request.rate ?? config.rate);
    const family = familyOf(request.lang);
    const target = targetLangOf(request.lang, accent);
    const spoken = family === 'ja' ? japaneseSay(text) : text;
    const picked = pickVoice(voicesOf(), target);
    const voiceLang = picked.lang || target;

    /* 先停掉上一路语音并推进会话号，旧回调将自动失效。 */
    session += 1;
    const id = session;
    current = null;
    try {
      synth.cancel();
    } catch {
      /* 忽略取消异常。 */
    }

    let utterance: SpeechSynthesisUtterance;
    try {
      utterance = createUtterance(spoken);
    } catch {
      return {
        supported: false,
        reason: '系统语音初始化失败',
        handle: null,
        voiceLang,
        fallback: picked.fallback
      };
    }

    if (picked.voice) utterance.voice = picked.voice;
    utterance.lang = voiceLang;
    utterance.rate = rate;
    utterance.pitch = 1;
    utterance.volume = 1;

    const handle: SpeechHandle = {
      text,
      lang: voiceLang,
      rate,
      voice: picked.voice?.name ?? '',
      pause() {
        if (!current || current.id !== id || current.paused) return;
        try {
          synth.pause();
        } catch {
          return;
        }
        if (current && current.id === id) current.paused = true;
      },
      resume() {
        if (!current || current.id !== id || !current.paused) return;
        try {
          synth.resume();
        } catch {
          return;
        }
        if (current && current.id === id) current.paused = false;
      },
      stop() {
        stop();
      },
      replay() {
        speak(request, handlers);
      },
      isPaused() {
        return current?.id === id ? current.paused : false;
      }
    };

    utterance.onstart = () => {
      if (session !== id) return;
      handlers.onStart?.();
    };
    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      if (session !== id) return;
      handlers.onBoundary?.({
        charIndex: Number(event.charIndex) || 0,
        charLength: Number(event.charLength) || 0
      });
    };
    utterance.onend = () => {
      if (session !== id) return;
      if (current?.id === id) current = null;
      handlers.onEnd?.();
    };
    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      if (session !== id) return;
      if (current?.id === id) current = null;
      const code = String(event.error || '');
      /* 主动停止在部分浏览器也会触发 error；取消不算失败。 */
      if (code === 'canceled' || code === 'interrupted') {
        handlers.onEnd?.();
        return;
      }
      handlers.onError?.(`语音播放失败（${code || 'unknown'}）`);
    };

    current = { id, paused: false };
    try {
      synth.speak(utterance);
    } catch {
      current = null;
      return {
        supported: false,
        reason: '系统语音启动失败',
        handle: null,
        voiceLang,
        fallback: picked.fallback
      };
    }

    return { supported: true, reason: '', handle, voiceLang, fallback: picked.fallback };
  }

  function status(): SpeechStatus {
    const synth = getSynth();
    const voices = voicesOf();
    return {
      supported: Boolean(synth),
      speaking: current !== null,
      paused: current?.paused === true,
      voiceCount: voices.length,
      english: {
        us: voices.some((voice) => normLang(voice.lang).startsWith('en-us')),
        uk: voices.some((voice) => normLang(voice.lang).startsWith('en-gb'))
      },
      japanese: voices.some((voice) => normLang(voice.lang).startsWith('ja')),
      reason: synth ? '' : '当前环境不支持系统语音'
    };
  }

  return {
    name: 'speech',
    configure(next: Partial<SpeechSettings>): void {
      if (!next) return;
      config = {
        accent: next.accent === 'uk' ? 'uk' : next.accent === 'us' ? 'us' : config.accent,
        rate: clampSpeechRate(next.rate ?? config.rate)
      };
    },
    settings(): SpeechSettings {
      return { ...config };
    },
    status,
    speak,
    stop,
    health(): Promise<ApiResponse<ServiceHealth>> {
      const snapshot = status();
      return Promise.resolve(
        ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state: snapshot.supported ? 'ok' : 'unavailable',
          mode: 'local',
          detail: snapshot.supported
            ? `系统语音可用：英语 ${
                snapshot.english.us || snapshot.english.uk ? '已检测到' : '待检测'
              }，日语 ${snapshot.japanese ? '已检测到' : '未检测到'}`
            : snapshot.reason,
          checkedAt: new Date().toISOString(),
          metrics: {
            voices: snapshot.voiceCount,
            accent: config.accent,
            rate: config.rate
          }
        })
      );
    }
  };
}
