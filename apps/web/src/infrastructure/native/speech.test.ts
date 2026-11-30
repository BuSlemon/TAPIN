/* speechSynthesis 兼容层：只测纯逻辑，不依赖 Capacitor 与真实 TTS。 */

import { describe, expect, it, vi } from 'vitest';
import {
  installNativeSpeech,
  installSpeechShim,
  type NativeSpeechBridge,
  type SpeechEventName,
  type SpeechEventPayload,
  type SpeechVoice
} from './speech';

const VOICES: SpeechVoice[] = [
  { lang: 'ja-JP', name: 'Android TTS 日本語', localService: true, default: true, voiceURI: 'tapin-ja-JP' },
  { lang: 'en-US', name: 'Android TTS English', localService: true, default: true, voiceURI: 'tapin-en-US' }
];

function makeBridge() {
  const handlers = new Map<SpeechEventName, Array<(data: SpeechEventPayload) => void>>();
  const bridge: NativeSpeechBridge = {
    speak: vi.fn().mockResolvedValue({ started: true }),
    stop: vi.fn().mockResolvedValue({ stopped: true }),
    addListener: (event, callback) => {
      const list = handlers.get(event) ?? [];
      list.push(callback);
      handlers.set(event, list);
      return { remove: () => undefined };
    }
  };
  const emit = (event: SpeechEventName, data: SpeechEventPayload): void => {
    handlers.get(event)?.forEach((callback) => callback(data));
  };
  return { bridge, emit };
}

function setup() {
  const { bridge, emit } = makeBridge();
  const host: Record<string, unknown> = {};
  const synth = installSpeechShim(bridge, VOICES, host) as {
    speaking: boolean;
    cancel: () => void;
    speak: (utterance: unknown) => void;
  };
  const Utterance = host.SpeechSynthesisUtterance as new (text?: string) => Record<string, unknown>;
  return { bridge, emit, host, synth, Utterance };
}

describe('speechSynthesis 兼容层', () => {
  it('注入标准 API 并返回真实语音列表', () => {
    const { host, synth } = setup();
    expect(typeof host.SpeechSynthesisUtterance).toBe('function');
    expect((host.speechSynthesis as { getVoices: () => SpeechVoice[] }).getVoices()).toHaveLength(2);
    expect(synth.speaking).toBe(false);
  });

  it('朗读时按语言调用原生，并转发 start/boundary/end', () => {
    const { bridge, emit, synth, Utterance } = setup();
    const utterance = new Utterance('猫');
    const onStart = vi.fn();
    const onBoundary = vi.fn();
    const onEnd = vi.fn();
    utterance.lang = 'ja-JP';
    utterance.rate = 0.92;
    utterance.onstart = onStart;
    utterance.onboundary = onBoundary;
    utterance.onend = onEnd;

    synth.speak(utterance);
    const call = vi.mocked(bridge.speak).mock.calls[0][0];
    expect(call.text).toBe('猫');
    expect(call.lang).toBe('ja-JP');
    expect(synth.speaking).toBe(true);

    emit('start', { utteranceId: call.utteranceId });
    emit('boundary', { utteranceId: call.utteranceId, charIndex: 0, charLength: 1 });
    emit('done', { utteranceId: call.utteranceId });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onBoundary).toHaveBeenCalledWith({ charIndex: 0, charLength: 1 });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(synth.speaking).toBe(false);
  });

  it('取消后迟到的 done 不再触发 onend', () => {
    const { bridge, emit, synth, Utterance } = setup();
    const utterance = new Utterance('犬');
    const onEnd = vi.fn();
    utterance.onend = onEnd;

    synth.speak(utterance);
    const call = vi.mocked(bridge.speak).mock.calls[0][0];
    synth.cancel();
    emit('done', { utteranceId: call.utteranceId });

    expect(bridge.stop).toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('原生拒绝朗读时回调 onerror，不假装成功', () => {
    const { bridge, synth, Utterance } = setup();
    vi.mocked(bridge.speak).mockRejectedValueOnce(new Error('no engine'));
    const utterance = new Utterance('cat');
    const onError = vi.fn();
    utterance.onerror = onError;

    synth.speak(utterance);
    return Promise.resolve().then(() => {
      expect(onError).toHaveBeenCalledWith({ error: 'synthesis-failed' });
      expect(synth.speaking).toBe(false);
    });
  });

  it('浏览器环境不安装兼容层', async () => {
    await expect(installNativeSpeech()).resolves.toBe(false);
  });
});
