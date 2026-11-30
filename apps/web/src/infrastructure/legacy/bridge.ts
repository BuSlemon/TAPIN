import { LEGACY_BASE, LEGACY_SCRIPTS } from './manifest';
import type { LegacyWF } from './types';

export type LegacyRuntimeStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface LegacyRuntimeState {
  status: LegacyRuntimeStatus;
  loaded: string[];
  error: string | null;
}

const state: LegacyRuntimeState = { status: 'idle', loaded: [], error: null };
let pending: Promise<LegacyWF> | null = null;

/* 并发装载但保持执行顺序：
 * 动态脚本设 async=false 后进入浏览器「按序执行」队列——下载并行、执行仍严格
 * 按插入顺序，因此旧运行时的隐式依赖顺序不变，只是不再逐个等待网络往返。
 * 首屏 18 个 data 文件约 20MB，串行下载是阶段 7 定位的主要冷启动瓶颈（TD-13）。
 */
function injectScripts(rels: readonly string[]): Promise<void> {
  const loads = rels.map((rel) => {
    const src = `${LEGACY_BASE}/${rel}`;
    return new Promise<void>((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = false;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(`脚本加载失败：${src}`));
      document.head.appendChild(el);
    });
  });
  return Promise.all(loads).then(() => undefined);
}

async function load(): Promise<LegacyWF> {
  state.status = 'loading';
  state.loaded = [];
  state.error = null;

  performance.mark('tapin:legacy:fetch:start');
  await injectScripts(LEGACY_SCRIPTS);
  state.loaded = [...LEGACY_SCRIPTS];
  performance.mark('tapin:legacy:fetch:end');

  const wf = window.WF;
  if (!wf || !wf.Store || typeof wf.Store.boot !== 'function') {
    throw new Error('旧运行时缺少 WF.Store，加载清单可能不完整');
  }
  if (!wf.Store.db()) {
    wf.Store.boot();
  }
  if (!wf.Dict) {
    throw new Error('辞书引擎未加载：WF.Dict 缺失');
  }

  state.status = 'ready';
  return wf as LegacyWF;
}

/** 幂等加载：并发调用共享同一次加载任务。 */
export function loadLegacyRuntime(): Promise<LegacyWF> {
  if (state.status === 'ready') return Promise.resolve(window.WF as LegacyWF);
  if (pending) return pending;
  pending = load().catch((err: unknown) => {
    state.status = 'failed';
    state.error = err instanceof Error ? err.message : String(err);
    pending = null;
    throw err;
  });
  return pending;
}

export function legacyRuntimeState(): Readonly<LegacyRuntimeState> {
  return state;
}
