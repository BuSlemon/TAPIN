/* T3 语音服务测试：口音选择与回退、播放控制、旧会话回调丢弃、日语读音替换。 */

import { describe, expect, it, vi } from 'vitest';
import { SPEECH_RATE_MAX, SPEECH_RATE_MIN } from '../../application/contracts/speech';
import { createSpeechService } from './synthesis';

interface FakeUtterance {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  voice: { name?: string } | null;
  onstart: (() => void) | null;
  onboundary: ((event: { charIndex: number; charLength: number }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
}

function makeHarness(
  voices: Array<{ name: string; lang: string; localService?: boolean }> = [],
  japaneseSay?: (text: string) => string
) {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speak: vi.fn((utterance: FakeUtterance) => {
      spoken.push(utterance);
    }),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: vi.fn(() => voices)
  };
  const speech = createSpeechService({
    getSynth: () => synth as unknown as SpeechSynthesis,
    createUtterance: (text) =>
      ({
        text,
        lang: '',
        rate: 1,
        pitch: 1,
        volume: 1,
        voice: null,
        onstart: null,
        onboundary: null,
        onend: null,
        onerror: null
      }) as unknown as SpeechSynthesisUtterance,
    japaneseSay
  });
  return { speech, synth, spoken };
}

describe('createSpeechService', () => {
  it('没有系统语音时如实返回不支持', () => {
    const speech = createSpeechService({ getSynth: () => null });

    const result = speech.speak({ text: 'hello', lang: 'en' });

    expect(result.supported).toBe(false);
    expect(result.reason).toContain('不支持');
    expect(speech.status().supported).toBe(false);
  });

  it('英音与美音选择对应语音', () => {
    const { speech, spoken } = makeHarness([
      { name: 'US', lang: 'en-US', localService: true },
      { name: 'UK', lang: 'en-GB', localService: true }
    ]);

    speech.configure({ accent: 'uk' });
    const uk = speech.speak({ text: 'hello', lang: 'en' });
    expect(uk.voiceLang).toBe('en-GB');
    expect(uk.fallback).toBe(false);
    expect(spoken[0].lang).toBe('en-GB');
    expect(spoken[0].voice?.name).toBe('UK');

    const us = speech.speak({ text: 'hello', lang: 'en', accent: 'us' });
    expect(us.voiceLang).toBe('en-US');
    expect(spoken[1].lang).toBe('en-US');
    expect(spoken[1].voice?.name).toBe('US');
  });

  it('缺少目标口音时同语种回退并如实标记', () => {
    const { speech, spoken } = makeHarness([{ name: 'US', lang: 'en-US' }]);

    const result = speech.speak({ text: 'hello', lang: 'en', accent: 'uk' });

    expect(result.supported).toBe(true);
    expect(result.voiceLang).toBe('en-US');
    expect(result.fallback).toBe(true);
    expect(spoken[0].lang).toBe('en-US');
  });

  it('支持暂停、继续、停止与重复播放', () => {
    const { speech, synth, spoken } = makeHarness([{ name: 'US', lang: 'en-US' }]);
    const handle = speech.speak({ text: 'hello world', lang: 'en' }).handle;
    expect(handle).not.toBeNull();

    handle?.pause();
    expect(handle?.isPaused()).toBe(true);
    expect(synth.pause).toHaveBeenCalledTimes(1);
    handle?.pause();
    expect(synth.pause).toHaveBeenCalledTimes(1);

    handle?.resume();
    expect(handle?.isPaused()).toBe(false);
    expect(synth.resume).toHaveBeenCalledTimes(1);

    handle?.replay();
    expect(spoken).toHaveLength(2);
    expect(synth.cancel).toHaveBeenCalled();

    handle?.stop();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('旧会话的迟到回调被丢弃', () => {
    const { speech, spoken } = makeHarness([{ name: 'US', lang: 'en-US' }]);
    const onStart = vi.fn();
    const onEnd = vi.fn();

    speech.speak({ text: 'first', lang: 'en' }, { onStart, onEnd });
    speech.speak({ text: 'second', lang: 'en' }, { onStart, onEnd });

    spoken[0].onstart?.();
    spoken[0].onend?.();
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();

    spoken[1].onstart?.();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('日语朗读复用旧运行时的口语化替换且保持文本长度', () => {
    const { speech, spoken } = makeHarness([{ name: 'JA', lang: 'ja-JP' }], (text) =>
      text.replace('は', 'わ')
    );

    const result = speech.speak({ text: 'こんにちは', lang: 'ja' });

    expect(result.voiceLang).toBe('ja-JP');
    expect(spoken[0].text).toBe('こんにちわ');
    expect(spoken[0].text.length).toBe('こんにちは'.length);
  });

  it('语速超出范围时收敛到允许区间', () => {
    const { speech, spoken } = makeHarness([]);

    speech.configure({ rate: 5 });
    const result = speech.speak({ text: 'hi', lang: 'en' });
    expect(result.handle?.rate).toBe(SPEECH_RATE_MAX);
    expect(spoken[0].rate).toBe(SPEECH_RATE_MAX);

    speech.configure({ accent: 'uk', rate: 0.1 });
    expect(speech.settings()).toEqual({ accent: 'uk', rate: SPEECH_RATE_MIN });
  });

  it('status 报告语音数量与英日语音可用性', () => {
    const { speech } = makeHarness([
      { name: 'US', lang: 'en-US' },
      { name: 'UK', lang: 'en_GB' },
      { name: 'JA', lang: 'ja-JP' }
    ]);

    expect(speech.status()).toMatchObject({
      supported: true,
      voiceCount: 3,
      english: { us: true, uk: true },
      japanese: true
    });
  });
});
