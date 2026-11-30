/* 音效平台适配器单测（U-06）：能力降级、音量、分组开关、节流与触感。 */

import { describe, expect, it, vi } from 'vitest';
import { createLocalAudioService } from './audio';

class FakeParam {
  value = 0;
  setValueAtTime(value: number): FakeParam {
    this.value = value;
    return this;
  }
  exponentialRampToValueAtTime(value: number): FakeParam {
    this.value = value;
    return this;
  }
}

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type: OscillatorType = 'sine';
  frequency = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeBufferSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  start = vi.fn();
  stop = vi.fn();
}

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  buffers = 0;
  resume = vi.fn(async () => {
    this.state = 'running';
  });

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createOscillator(): FakeOscillator {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }

  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }

  createBuffer(_channels: number, length: number): AudioBuffer {
    this.buffers += 1;
    return { getChannelData: () => new Float32Array(length) } as unknown as AudioBuffer;
  }

  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource();
  }
}

function makeService(supported = true) {
  const ctx = new FakeContext();
  const created = { count: 0 };
  let now = 1000;
  const vibrate = vi.fn(() => true);
  const service = createLocalAudioService({
    supported,
    createContext: () => {
      created.count += 1;
      return supported ? (ctx as unknown as AudioContext) : null;
    },
    now: () => now,
    vibrate,
    random: () => 0.5,
    autoUnlock: false
  });
  return {
    service,
    ctx,
    created,
    vibrate,
    advance: (ms: number) => {
      now += ms;
    }
  };
}

describe('local audio service', () => {
  it('不支持 Web Audio 时静默降级且不创建上下文', async () => {
    const { service, created } = makeService(false);

    expect(service.status().supported).toBe(false);
    expect(() => service.play('tap')).not.toThrow();
    expect(created.count).toBe(0);

    const health = await service.health();
    expect(health.success).toBe(true);
    if (health.success) expect(health.data.state).toBe('unavailable');
  });

  it('首次播放创建上下文、完成解锁并应用音量', async () => {
    const { service, ctx } = makeService();
    service.configure({ volume: 0.5 });

    expect(ctx.oscillators).toHaveLength(0);
    service.play('tap');

    expect(ctx.oscillators.length).toBeGreaterThan(0);
    expect(ctx.gains[0].gain.value).toBe(0.5);
    expect(service.status()).toEqual({ supported: true, unlocked: true, state: 'running' });

    service.configure({ volume: 0.25 });
    expect(ctx.gains[0].gain.value).toBe(0.25);
  });

  it('关闭音效后不创建上下文', () => {
    const { service, created } = makeService();
    service.configure({ enabled: false });

    service.play('wrong');
    service.play('settle');

    expect(created.count).toBe(0);
  });

  it('连击音与结算音按分组开关独立生效', () => {
    const { service, ctx } = makeService();
    service.configure({ combo: false });
    service.unlock();

    const before = ctx.oscillators.length;
    service.play('combo', 3);
    expect(ctx.oscillators.length).toBe(before);

    service.play('settle');
    expect(ctx.oscillators.length).toBeGreaterThan(before);
  });

  it('同一音效在最小间隔内只播一次', () => {
    const { service, ctx, advance } = makeService();
    service.play('tap');
    const count = ctx.oscillators.length;

    service.play('tap');
    expect(ctx.oscillators.length).toBe(count);

    advance(100);
    service.play('tap');
    expect(ctx.oscillators.length).toBe(count + 1);
  });

  it('触感受音效总开关与触感开关共同控制', () => {
    const { service, vibrate } = makeService();

    service.haptic([10]);
    expect(vibrate).toHaveBeenCalledWith([10]);

    service.configure({ haptic: false });
    service.haptic([20]);
    expect(vibrate).toHaveBeenCalledTimes(1);

    service.configure({ haptic: true, enabled: false });
    service.haptic([30]);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
