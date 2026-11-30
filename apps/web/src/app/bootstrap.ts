/* 组合根：加载旧运行时 → 初始化辞书引擎 → 组装本地服务。
 * 只有这里允许同时接触 infrastructure/legacy 与 infrastructure/local，
 * 页面与 hooks 只依赖 application/contracts。
 */

import type { Services } from '../application/contracts';
import { createLocalServices } from '../infrastructure/local';
import { createOnlineServices } from '../infrastructure/online';
import { startNativeNotifications } from '../infrastructure/native/notifications';
import { installNativeSpeech } from '../infrastructure/native/speech';
import { loadLegacyRuntime } from '../infrastructure/legacy/bridge';
import { LEGACY_SCRIPTS } from '../infrastructure/legacy/manifest';
import { getLegacyWF } from '../infrastructure/legacy/types';
import { getTapinDatabase } from '../infrastructure/local/db/database';
import { reconcileCustomWords } from '../infrastructure/local/db/custom-words';

export interface BootstrapInfo {
  scripts: number;
  entries: number;
  initMs: number;
}

export interface Bootstrapped {
  services: Services;
  info: BootstrapInfo;
}

function readNumber(source: unknown, key: string): number {
  if (!source || typeof source !== 'object') return 0;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export async function bootstrap(): Promise<Bootstrapped> {
  // 原生壳必须在旧运行时加载前注入 speechSynthesis 兼容层，听力题才可用。
  await installNativeSpeech();

  const wf = await loadLegacyRuntime();

  performance.mark('tapin:dict-init:start');
  const init = wf.Dict.init();
  performance.mark('tapin:dict-init:end');
  if (!init.success) {
    const reason = init.error ? `${init.error.code}：${init.error.message}` : '未知错误';
    throw new Error(`辞书引擎初始化失败（${reason}）`);
  }

  const info: BootstrapInfo = {
    scripts: LEGACY_SCRIPTS.length,
    entries: readNumber(init.data, 'entries'),
    initMs: readNumber(init.data, 'initMs')
  };

  const services: Services = { ...createLocalServices(), ...createOnlineServices() };

  // 启动即完成旧数据迁移，避免用户首次进入复习页时才发现本地库不可用。
  performance.mark('tapin:db-init:start');
  const database = await services.storage.database();
  performance.mark('tapin:db-init:end');
  if (!database.success) {
    throw new Error(`本地数据库初始化失败（${database.error.code}：${database.error.message}）`);
  }

  services.log.info({
    module: 'bootstrap',
    message: '本地服务已就绪',
    context: {
      scripts: info.scripts,
      entries: info.entries,
      initMs: info.initMs,
      migration: database.data.migrationStatus
    }
  });

  // 自定义词：Dexie 为可信来源，启动时与旧运行时缓存双向对齐（升级补齐 / 恢复回填）。
  try {
    const aligned = await reconcileCustomWords(getTapinDatabase(), getLegacyWF().Store);
    if (aligned.adopted || aligned.injected) {
      services.log.info({
        module: 'bootstrap',
        message: '自定义词已与本地库对齐',
        context: { adopted: aligned.adopted, injected: aligned.injected }
      });
    }
  } catch (err) {
    services.log.warn({
      module: 'bootstrap',
      message: '自定义词对齐失败',
      context: { error: err instanceof Error ? err.message : String(err) }
    });
  }

  // 原生壳：合并通知作答回传，并按剩余队列补充任务；浏览器中为空操作。
  startNativeNotifications(services);

  return { services, info };
}
