import { StrictMode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SplashIntro, frameAt } from './SplashIntro';
import {
  markHomeFailed,
  markHomeReady,
  markServicesError,
  markServicesReady,
  resetSplashGate
} from '../../application/boot/splashGate';

/** 模拟系统动效偏好（prefersReducedMotion 读取 window.matchMedia）。 */
function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false
  }));
}

function insertBootLogo() {
  const node = document.createElement('div');
  node.id = 'tapin-boot-logo';
  document.body.appendChild(node);
  return node;
}

const overlayOf = (container: HTMLElement) => container.querySelector('.t-splash');
const rootDataset = () => document.documentElement.dataset;

describe('SplashIntro', () => {
  beforeEach(() => {
    resetSplashGate();
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance'
      ]
    });
    delete rootDataset().intro;
    delete rootDataset().motion;
    delete rootDataset().splashStage;
    delete rootDataset().splashState;
    document.documentElement.style.removeProperty('--tapin-page-fade');
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetSplashGate();
    delete rootDataset().intro;
    delete rootDataset().motion;
    delete rootDataset().splashStage;
    delete rootDataset().splashState;
    document.documentElement.style.removeProperty('--tapin-page-fade');
    document.getElementById('tapin-boot-logo')?.remove();
  });

  it('未就绪时保持静态首帧（INITIALIZING），不播放也不卸载', () => {
    stubReducedMotion(false);
    markServicesReady();
    const { container } = render(<SplashIntro />);

    expect(overlayOf(container)).not.toBeNull();
    expect(rootDataset().splashStage).toBe('0');
    expect(rootDataset().splashState).toBe('initializing');

    act(() => {
      vi.advanceTimersByTime(6000);
    });

    // 首页数据未就绪：一直等待，绝不提前播放或卸载
    expect(overlayOf(container)).not.toBeNull();
    expect(rootDataset().splashState).toBe('initializing');
    // 不再引入任何首页入场压制/重播标记
    expect(rootDataset().intro).toBeUndefined();
  });

  it('门控满足后 READY → PLAYING，2217ms 卸载覆盖层并清理标记', async () => {
    stubReducedMotion(false);
    markServicesReady();
    markHomeReady();
    const { container } = render(<SplashIntro />);

    expect(overlayOf(container)).not.toBeNull();
    expect(rootDataset().splashState).toBe('ready');

    // 双 rAF 后进入 PLAYING
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(rootDataset().splashState).toBe('playing');
    expect(overlayOf(container)).not.toBeNull();

    // 1100ms 仍在播放（内缘合拢阶段），且不额外压制首页入场
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(overlayOf(container)).not.toBeNull();
    expect(rootDataset().intro).toBeUndefined();

    // 页面淡入 1770ms：1100 时仍在推进（约 0.24），远未到 1
    const fadeAt1100 = Number(
      document.documentElement.style.getPropertyValue('--tapin-page-fade')
    );
    expect(fadeAt1100).toBeGreaterThan(0.1);
    expect(fadeAt1100).toBeLessThan(0.5);

    // 位移 1717 结束，但整张贴图要淡到 2217
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(overlayOf(container)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();
    expect(rootDataset().intro).toBeUndefined();
    // 2217 清理：淡入变量被移除，页面恢复默认 opacity
    expect(document.documentElement.style.getPropertyValue('--tapin-page-fade')).toBe('');
  });

  it('服务初始化失败时立即让出屏幕，不播放动画', () => {
    stubReducedMotion(false);
    markServicesError('网络错误');
    const { container } = render(<SplashIntro />);

    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().intro).toBeUndefined();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();
  });

  it('首屏数据失败（挂载前）时立即让出屏幕，露出错误态', () => {
    stubReducedMotion(false);
    markServicesReady();
    markHomeFailed();
    const { container } = render(<SplashIntro />);

    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();
  });

  it('首屏数据失败（READY 后）时立即移除覆盖层，不播满时间轴', async () => {
    stubReducedMotion(false);
    markServicesReady();
    markHomeReady();
    const { container } = render(<SplashIntro />);
    expect(rootDataset().splashState).toBe('ready');

    await act(async () => {
      markHomeFailed();
    });

    // 不推进时间也应该已经让出屏幕（无 LOGO 动画）
    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();

    // 之后的残留定时器不会把覆盖层带回来
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(overlayOf(container)).toBeNull();
  });

  it('覆盖层激活期间 pointer-events 为 auto，拦截下方首页误点', () => {
    stubReducedMotion(false);
    markServicesReady();
    const { container } = render(<SplashIntro />);

    const overlay = overlayOf(container) as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay?.style.pointerEvents).toBe('auto');
  });

  it('上下展开单调连续（无过冲反弹）：边界只向四边推进，且 947ms 精确铺满', () => {
    let previousTop = Number.POSITIVE_INFINITY;
    let previousBottom = Number.NEGATIVE_INFINITY;
    for (let ms = 240; ms <= 947; ms += 1) {
      const frame = frameAt(ms, 1600);
      expect(frame.top).toBeLessThanOrEqual(previousTop);
      expect(frame.bottom).toBeGreaterThanOrEqual(previousBottom);
      previousTop = frame.top;
      previousBottom = frame.bottom;
    }
    const full = frameAt(947, 1600);
    expect(full.top).toBe(0);
    expect(full.bottom).toBe(1024);
    // 铺满之后不再有任何竖向回弹
    expect(frameAt(1100, 1600).top).toBe(0);
    expect(frameAt(1100, 1600).bottom).toBe(1024);
  });

  it('947ms 铺满后位移立即非零且逐毫秒严格递增（黄块无静止帧）', () => {
    expect(frameAt(946, 1600).shift).toBe(0);
    expect(frameAt(947, 1600).shift).toBe(0);
    expect(frameAt(948, 1600).shift).toBeGreaterThan(0);

    let previous = frameAt(947, 1600).shift;
    for (let ms = 948; ms <= 1717; ms += 1) {
      const shift = frameAt(ms, 1600).shift;
      expect(shift).toBeGreaterThan(previous);
      previous = shift;
    }
    // 1717 恰好完成到完全出屏的位移
    expect(frameAt(1717, 1600).shift).toBeCloseTo(1600, 6);
  });

  it('1297ms 接续处速度连续（C1）：不归零、不停顿、不跳变', () => {
    const before = frameAt(1297, 1600).shift - frameAt(1296, 1600).shift;
    const after = frameAt(1298, 1600).shift - frameAt(1297, 1600).shift;
    // 预分离末速度非零（48*1.7/350 ≈ 0.233/ms），滑出起点必须接上
    expect(before).toBeGreaterThan(0.2);
    expect(Math.abs(after - before)).toBeLessThan(0.01);
  });

  it('斜缝白线蒙版 350ms（947–1297）淡出到 0', () => {
    expect(frameAt(947, 1600).maskOpacity).toBe(1);
    expect(frameAt(1122, 1600).maskOpacity).toBeGreaterThan(0);
    expect(frameAt(1122, 1600).maskOpacity).toBeLessThan(1);
    expect(frameAt(1296, 1600).maskOpacity).toBeGreaterThan(0);
    expect(frameAt(1297, 1600).maskOpacity).toBe(0);
  });

  it('横杠下方的竖笔与第一段横向展开同步向下延伸到底边，此后不回缩', () => {
    expect(frameAt(0, 1600).stemBottom).toBe(643.5);
    expect(frameAt(80, 1600).stemBottom).toBe(643.5);

    let previous = frameAt(80, 1600).stemBottom;
    for (let ms = 81; ms <= 380; ms += 1) {
      const stemBottom = frameAt(ms, 1600).stemBottom;
      expect(stemBottom).toBeGreaterThanOrEqual(previous);
      previous = stemBottom;
    }
    // 与横向展开同窗结束：380ms 已抵达画布底边
    expect(frameAt(380, 1600).stemBottom).toBe(1024);
    // 上下展开/退出阶段保持贴底，不再回缩
    expect(frameAt(640, 1600).stemBottom).toBe(1024);
    expect(frameAt(947, 1600).stemBottom).toBe(1024);
    expect(frameAt(1717, 1600).stemBottom).toBe(1024);
  });

  it('真实页面淡入 1770ms：947 起、2217 卸载时约 0.978，2717 到 1', () => {
    expect(frameAt(946, 1600).pageOpacity).toBe(0);
    expect(frameAt(947, 1600).pageOpacity).toBe(0);
    // 1297 时约 0.484，2217 卸载时约 0.978（剩余 0.5s 由页面行内过渡收尾），2717 到 1
    expect(frameAt(1297, 1600).pageOpacity).toBeCloseTo(1 - (1 - 350 / 1770) ** 3, 6);
    expect(frameAt(2217, 1600).pageOpacity).toBeCloseTo(1 - (1 - 1270 / 1770) ** 3, 6);
    expect(frameAt(2217, 1600).pageOpacity).toBeGreaterThan(0.97);
    expect(frameAt(2717, 1600).pageOpacity).toBeCloseTo(1, 6);

    let previous = -1;
    for (let ms = 947; ms <= 2717; ms += 10) {
      const page = frameAt(ms, 1600).pageOpacity;
      expect(page).toBeGreaterThanOrEqual(previous);
      previous = page;
    }

    // 整张贴图统一淡出：797 起、1420ms（原 920ms + 0.5s），单调降到 2217 的 0
    expect(frameAt(796, 1600).opacity).toBe(1);
    expect(frameAt(797, 1600).opacity).toBe(1);
    expect(frameAt(1297, 1600).opacity).toBeCloseTo(1 - 500 / 1420, 6);
    expect(frameAt(1717, 1600).opacity).toBeCloseTo(1 - 920 / 1420, 6);
    expect(frameAt(2100, 1600).opacity).toBeCloseTo(1 - 1303 / 1420, 6);
    expect(frameAt(2217, 1600).opacity).toBe(0);
    let previousOpacity = 2;
    for (let ms = 797; ms <= 2217; ms += 10) {
      const opacity = frameAt(ms, 1600).opacity;
      expect(opacity).toBeLessThanOrEqual(previousOpacity);
      previousOpacity = opacity;
    }
  });

  it('播放中内缘合拢 + 外缘外滑（中间不露缝）、斜缝原位淡出、页面淡入独立推进', async () => {
    stubReducedMotion(false);
    markServicesReady();
    markHomeReady();
    const { container } = render(<SplashIntro />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(rootDataset().splashState).toBe('playing');

    const read = () => {
      const pieces = Array.from(
        container.querySelectorAll('.t-splash svg g > path')
      ) as SVGPathElement[];
      const shapeOf = (node: SVGPathElement | undefined) => {
        const match = /^M(-?[\d.]+) 0 H(-?[\d.]+)/.exec(node?.getAttribute('d') ?? '');
        return match ? { outer: Number(match[1]), inner: Number(match[2]) } : null;
      };
      const seam = container.querySelector('.t-splash__seam') as SVGPathElement | null;
      const path = seam?.getAttribute('d') ?? '';
      const leftEdge = Number((/^M(-?[\d.]+)/.exec(path) ?? [])[1]);
      return {
        left: shapeOf(pieces[0]),
        right: shapeOf(pieces[1]),
        seamOpacity: seam ? Number(seam.style.opacity) : Number.NaN,
        seamLeft: leftEdge,
        page: Number(document.documentElement.style.getPropertyValue('--tapin-page-fade'))
      };
    };

    // 推进到铺满之后（约 1100ms，内缘合拢中）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    const first = read();
    // 内缘合拢：左块内缘越过 822.5 向右、右块内缘越过 870.5 向左
    expect(first.left?.inner).toBeGreaterThan(822.5);
    expect(first.right?.outer).toBeLessThan(870.5);
    // 外缘外滑：左块外缘退到 0 以左、右块外缘越过 1440
    expect(first.left?.outer).toBeLessThan(0);
    expect(first.right?.inner).toBeGreaterThan(1440);
    // 两块内缘的缝隙只会变小，且始终不超过斜缝宽度（纸白蒙版一直盖得住，画面不露缝）
    const gap = (sample: ReturnType<typeof read>) =>
      (sample.right?.outer as number) - (sample.left?.inner as number);
    expect(gap(first)).toBeLessThanOrEqual(48);
    expect(first.seamOpacity).toBeGreaterThan(0);
    expect(first.seamOpacity).toBeLessThan(1);
    expect(first.page).toBeGreaterThan(0);
    expect(first.page).toBeLessThan(1);
    // 斜缝保持原位、不再展宽
    expect(first.seamLeft).toBe(822.5);

    const samples = [first];
    for (let index = 0; index < 6; index += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20);
      });
      samples.push(read());
    }
    for (let index = 1; index < samples.length; index += 1) {
      const prev = samples[index - 1];
      const curr = samples[index];
      expect(curr.left?.inner).toBeGreaterThan(prev.left?.inner as number);
      expect(curr.left?.outer).toBeLessThan(prev.left?.outer as number);
      expect(curr.right?.inner).toBeGreaterThan(prev.right?.inner as number);
      expect(curr.right?.outer).toBeLessThan(prev.right?.outer as number);
      expect(gap(curr)).toBeLessThan(gap(prev));
      expect(curr.page).toBeGreaterThanOrEqual(prev.page);
      expect(curr.seamOpacity).toBeLessThanOrEqual(prev.seamOpacity);
      expect(curr.seamLeft).toBe(prev.seamLeft);
    }
  });

  it('READY 时再次判定用户级 reduced：直接完成、无动画移除覆盖层', async () => {
    stubReducedMotion(false);
    markServicesReady();
    const { container } = render(<SplashIntro />);
    expect(overlayOf(container)).not.toBeNull();
    expect(rootDataset().splashState).toBe('initializing');

    // 启动过程中用户把动效切成 reduced（html[data-motion=reduced]）
    document.documentElement.dataset.motion = 'reduced';
    await act(async () => {
      markHomeReady();
    });

    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(rootDataset().splashState).toBeUndefined();
  });

  it('reduced motion 下不渲染覆盖层、不加标记，但仍移除静态首帧', () => {
    stubReducedMotion(true);
    const boot = insertBootLogo();
    const { container } = render(<SplashIntro />);

    expect(boot.isConnected).toBe(false);
    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().intro).toBeUndefined();
    expect(rootDataset().splashStage).toBeUndefined();
    expect(rootDataset().splashState).toBeUndefined();
  });

  it('StrictMode 双执行不重播：READY / PLAYING 各只出现一次', async () => {
    stubReducedMotion(false);
    markServicesReady();
    markHomeReady();

    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      const value = rootDataset().splashState;
      if (value && seen[seen.length - 1] !== value) seen.push(value);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-splash-state']
    });

    const { container } = render(
      <StrictMode>
        <SplashIntro />
      </StrictMode>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(rootDataset().splashState).toBe('playing');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2400);
    });
    observer.disconnect();

    expect(overlayOf(container)).toBeNull();
    expect(seen.filter((value) => value === 'ready')).toHaveLength(1);
    expect(seen.filter((value) => value === 'playing')).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(overlayOf(container)).toBeNull();
    expect(rootDataset().splashState).toBeUndefined();
  });

  it('正常挂载时同帧移除 index.html 的静态首帧', () => {
    stubReducedMotion(false);
    const boot = insertBootLogo();
    render(<SplashIntro />);

    expect(boot.isConnected).toBe(false);
  });
});
