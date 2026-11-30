/* 音效平台适配器（阶段 5 / U-06）。
 * 全部音效由 Web Audio 实时合成，不依赖音频文件，也不读取学习状态。
 * 浏览器不支持或用户关闭时静默降级，调用方无需判断。
 */

import type { ApiResponse } from '../../shared/api';
import { ok } from '../../shared/api';
import type { ServiceHealth } from '../../application/contracts/health';
import type {
  AudioService,
  AudioSettings,
  AudioStatus,
  SoundName
} from '../../application/contracts/audio';

const MODULE = 'audio';

/* osu! 的节流语义：同一音效有最小间隔，避免快速连点叠成噪音。 */
const GAP: Record<SoundName, number> = {
  tap: 40,
  combo: 55,
  wrong: 120,
  fullCombo: 800,
  extra: 900,
  settle: 800,
  achievement: 900,
  notif: 260
};

/* C5 D5 E5 F5 G5 A5：Combo 音阶循环升调。 */
const NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0];
const MAX_VOICES = 16;

interface AudioEngineDeps {
  /** 测试注入；生产使用 window.AudioContext。 */
  createContext?: () => AudioContext | null;
  /** 显式覆盖能力检测（配合注入上下文）。 */
  supported?: boolean;
  now?: () => number;
  vibrate?: (pattern: number | number[]) => boolean;
  random?: () => number;
  /** 是否自动监听首次交互解锁；测试可关闭。 */
  autoUnlock?: boolean;
}

function defaultSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  return Boolean(window.AudioContext || w.webkitAudioContext);
}

function defaultCreateContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  const AC = window.AudioContext || w.webkitAudioContext;
  if (!AC) return null;
  try {
    return new AC();
  } catch {
    return null;
  }
}

function defaultNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function defaultVibrate(pattern: number | number[]): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return navigator.vibrate(pattern);
    }
  } catch {
    /* 触感失败不影响音效与答题。 */
  }
  return false;
}

export function createLocalAudioService(deps: AudioEngineDeps = {}): AudioService {
  const createContext = deps.createContext ?? defaultCreateContext;
  const supported = deps.supported ?? defaultSupported();
  const now = deps.now ?? defaultNow;
  const vibrate = deps.vibrate ?? defaultVibrate;
  const random = deps.random ?? Math.random;

  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let unlocked = false;
  let liveUntil: number[] = [];
  const lastAt: Partial<Record<SoundName, number>> = {};
  let config: AudioSettings = {
    enabled: true,
    volume: 0.7,
    combo: true,
    result: true,
    haptic: true
  };

  function ensureContext(): AudioContext | null {
    if (ctx) return ctx;
    if (!supported) return null;
    const created = createContext();
    if (!created) return null;
    try {
      ctx = created;
      master = created.createGain();
      master.gain.value = config.enabled ? config.volume : 0;
      master.connect(created.destination);
    } catch {
      ctx = null;
      master = null;
    }
    return ctx;
  }

  function gate(name: SoundName): boolean {
    const at = now();
    const gap = GAP[name] ?? 0;
    if (at - (lastAt[name] ?? 0) < gap) return false;
    lastAt[name] = at;
    return true;
  }

  function reserve(startAt: number, duration: number): boolean {
    if (!ctx) return false;
    const at = ctx.currentTime;
    liveUntil = liveUntil.filter((until) => until > at);
    if (liveUntil.length >= MAX_VOICES) return false;
    liveUntil.push(startAt + duration);
    return true;
  }

  function groupEnabled(name: SoundName): boolean {
    if (name === 'combo') return config.combo;
    if (name === 'fullCombo' || name === 'extra' || name === 'settle' || name === 'achievement') {
      return config.result;
    }
    return true;
  }

  function jitter(freq: number, cents = 1): number {
    const pct = cents / 100;
    return freq * (1 + (random() * 2 - 1) * pct);
  }

  function unlock(): void {
    const current = ensureContext();
    if (!current) return;
    if (current.state === 'suspended') {
      /* resume 失败时保持未解锁状态，不伪造播放成功。 */
      void current.resume().catch(() => undefined);
    }
    if (unlocked) return;
    unlocked = true;
    try {
      /* 极短静音脉冲，用于正式解锁 iOS 音频。 */
      const osc = current.createOscillator();
      const gain = current.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      if (master) gain.connect(master);
      osc.start();
      osc.stop(current.currentTime + 0.02);
    } catch {
      /* 解锁脉冲失败不影响后续播放尝试。 */
    }
  }

  function tone(
    freq: number,
    duration: number,
    opts: {
      gain?: number;
      type?: OscillatorType;
      delay?: number;
      attack?: number;
      glideTo?: number;
      bell?: boolean;
    } = {}
  ): void {
    const current = ensureContext();
    if (!current || !master || !config.enabled) return;
    const t0 = current.currentTime + (opts.delay ?? 0);
    if (!reserve(t0, duration)) return;
    const gain = current.createGain();
    const peak = opts.gain ?? 0.22;
    const attack = opts.attack ?? 0.006;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    gain.connect(master);

    const osc = current.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, t0 + duration);
    osc.connect(gain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);

    /* 泛音层：钟琴质感。 */
    if (opts.bell !== false) {
      const overtone = current.createOscillator();
      const overtoneGain = current.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2.01, t0);
      overtoneGain.gain.setValueAtTime(0.0001, t0);
      overtoneGain.gain.exponentialRampToValueAtTime(Math.max(peak * 0.32, 0.0001), t0 + attack);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration * 0.8);
      overtone.connect(overtoneGain);
      overtoneGain.connect(master);
      overtone.start(t0);
      overtone.stop(t0 + duration);
    }
  }

  function noiseBurst(
    duration: number,
    opts: { freq?: number; q?: number; gain?: number; delay?: number } = {}
  ): void {
    const current = ensureContext();
    if (!current || !master || !config.enabled) return;
    const delay = opts.delay ?? 0;
    if (!reserve(current.currentTime + delay, duration)) return;
    const length = Math.max(1, Math.floor(current.sampleRate * duration));
    const buffer = current.createBuffer(1, length, current.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (random() * 2 - 1) * (1 - i / length) ** 2;
    }
    const source = current.createBufferSource();
    source.buffer = buffer;
    const filter = current.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = opts.freq ?? 900;
    filter.Q.value = opts.q ?? 0.8;
    const gain = current.createGain();
    gain.gain.value = opts.gain ?? 0.12;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(current.currentTime + delay);
  }

  function combo(level: number): void {
    const index = Math.max(0, level - 1) % NOTES.length;
    const freq = jitter(NOTES[index]);
    tone(freq, 0.34, { gain: 0.2, type: 'sine' });
    tone(freq * 4, 0.16, { gain: 0.05, type: 'sine', delay: 0.01 });
  }

  function wrong(): void {
    tone(320, 0.22, { gain: 0.16, type: 'triangle', glideTo: 180, bell: false });
    tone(160, 0.26, { gain: 0.1, type: 'sine', delay: 0.06, bell: false });
  }

  function fullCombo(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      tone(freq, 0.5, { gain: 0.18, delay: index * 0.075 });
    });
    noiseBurst(0.5, { freq: 2400, gain: 0.06, delay: 0.3 });
  }

  function extraStart(): void {
    const current = ensureContext();
    if (!current || !master || !config.enabled) return;
    const t0 = current.currentTime;
    const osc = current.createOscillator();
    const gain = current.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t0);
    osc.frequency.exponentialRampToValueAtTime(1400, t0 + 0.55);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
    const filter = current.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + 0.65);
    [523.25, 698.46, 880].forEach((freq, index) => {
      tone(freq, 0.6, { gain: 0.1, delay: 0.45 + index * 0.02 });
    });
  }

  function settle(): void {
    [392.0, 523.25, 659.25].forEach((freq, index) => {
      tone(freq, 0.7, { gain: 0.14, delay: index * 0.1 });
    });
  }

  function tap(): void {
    tone(jitter(1180), 0.06, { gain: 0.05, bell: false, type: 'sine' });
  }

  function notif(): void {
    tone(880, 0.2, { gain: 0.12 });
    tone(1318.5, 0.28, { gain: 0.09, delay: 0.12 });
  }

  function achievement(): void {
    [659.25, 783.99, 1046.5, 1318.5].forEach((freq, index) => {
      tone(freq, 0.4, { gain: 0.13, delay: index * 0.06 });
    });
  }

  function play(name: SoundName, arg?: number): void {
    if (!config.enabled) return;
    unlock();
    if (!groupEnabled(name) || !gate(name)) return;
    switch (name) {
      case 'combo':
        combo(arg ?? 1);
        break;
      case 'wrong':
        wrong();
        break;
      case 'fullCombo':
        fullCombo();
        break;
      case 'extra':
        extraStart();
        break;
      case 'settle':
        settle();
        break;
      case 'notif':
        notif();
        break;
      case 'achievement':
        achievement();
        break;
      case 'tap':
      default:
        tap();
        break;
    }
  }

  function configure(next: Partial<AudioSettings>): void {
    if (!next) return;
    config = { ...config, ...next };
    config.volume = Math.min(1, Math.max(0, config.volume));
    if (master) master.gain.value = config.enabled ? config.volume : 0;
  }

  function haptic(pattern: number | number[]): void {
    if (!config.enabled || !config.haptic) return;
    vibrate(pattern);
  }

  function status(): AudioStatus {
    return {
      supported,
      unlocked,
      state: ctx ? (ctx.state as AudioStatus['state']) : 'unavailable'
    };
  }

  function health(): Promise<ApiResponse<ServiceHealth>> {
    const checkedAt = new Date().toISOString();
    const state = !supported ? 'unavailable' : ctx?.state === 'closed' ? 'degraded' : 'ok';
    return Promise.resolve(
      ok<ServiceHealth>(MODULE, {
        service: MODULE,
        state,
        mode: 'local',
        detail: supported
          ? `本地实时合成音效；${unlocked ? '已解锁' : '等待首次交互解锁'}；无音频文件依赖`
          : '当前环境不支持音频合成，音效已静音降级',
        checkedAt,
        metrics: {
          enabled: config.enabled,
          volume: config.volume,
          unlocked,
          voices: liveUntil.length
        }
      })
    );
  }

  /* 首次交互解锁音频（浏览器自动播放策略）。 */
  if (deps.autoUnlock !== false && typeof window !== 'undefined') {
    const gestures: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    const onGesture = () => {
      unlock();
      gestures.forEach((name) => window.removeEventListener(name, onGesture));
    };
    gestures.forEach((name) => {
      window.addEventListener(name, onGesture, { once: true, passive: true });
    });
  }

  return {
    name: 'audio',
    configure,
    unlock,
    play,
    haptic,
    status,
    health
  };
}
