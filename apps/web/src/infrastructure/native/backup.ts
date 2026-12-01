/* 原生文本文件导出：Android WebView 不会执行 <a download>，备份与词表 JSON 无法落地。
 * 改为把内容写入应用缓存目录，再交给系统分享面板保存到文件管理器或云盘。
 * 浏览器环境返回 false，由调用方保留 Blob 下载。
 */

import {
  Directory,
  Encoding,
  Filesystem,
  type WriteFileOptions,
  type WriteFileResult
} from '@capacitor/filesystem';
import { Share, type CanShareResult, type ShareOptions, type ShareResult } from '@capacitor/share';
import { isNative } from './shell';

export interface NativeBackupBridge {
  native: boolean;
  writeFile(options: WriteFileOptions): Promise<WriteFileResult>;
  canShare(): Promise<CanShareResult>;
  share(options: ShareOptions): Promise<ShareResult>;
}

const defaultBridge: NativeBackupBridge = {
  get native() {
    return isNative();
  },
  writeFile: (options) => Filesystem.writeFile(options),
  canShare: () => Share.canShare(),
  share: (options) => Share.share(options)
};

/**
 * 原生壳内导出文本文件：写入缓存 → 系统分享面板。
 * 返回 true 表示已交给系统；false 表示浏览器环境，调用方需自行下载。
 * 写入失败或系统不支持分享时抛出真实错误，不静默降级为「导出成功」。
 */
export async function exportTextFileNative(
  filename: string,
  content: string,
  bridge: NativeBackupBridge = defaultBridge
): Promise<boolean> {
  if (!bridge.native) return false;
  const { uri } = await bridge.writeFile({
    path: filename,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8
  });
  const canShare = await bridge.canShare();
  if (!canShare.value) {
    throw new Error('系统不支持文件分享，备份未能导出');
  }
  await bridge.share({
    title: 'TAPIN 备份',
    dialogTitle: '保存或分享备份',
    files: [uri]
  });
  return true;
}
