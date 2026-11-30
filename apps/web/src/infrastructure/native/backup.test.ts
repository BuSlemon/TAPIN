import { describe, expect, it, vi } from 'vitest';
import { Directory, Encoding } from '@capacitor/filesystem';
import { exportTextFileNative, type NativeBackupBridge } from './backup';

function bridgeOf(overrides: Partial<NativeBackupBridge> = {}): NativeBackupBridge {
  return {
    native: true,
    writeFile: vi.fn(async () => ({ uri: 'file:///cache/tapin-backup.json' })),
    canShare: vi.fn(async () => ({ value: true })),
    share: vi.fn(async () => ({ activityType: '' })),
    ...overrides
  };
}

describe('原生文本文件导出', () => {
  it('浏览器环境返回 false 且不写文件', async () => {
    const bridge = bridgeOf({ native: false });
    await expect(exportTextFileNative('tapin-backup.json', '{}', bridge)).resolves.toBe(false);
    expect(bridge.writeFile).not.toHaveBeenCalled();
    expect(bridge.share).not.toHaveBeenCalled();
  });

  it('原生环境写入缓存目录并交给系统分享', async () => {
    const bridge = bridgeOf();
    await expect(exportTextFileNative('tapin-backup.json', '{"v":1}', bridge)).resolves.toBe(true);
    expect(bridge.writeFile).toHaveBeenCalledWith({
      path: 'tapin-backup.json',
      data: '{"v":1}',
      directory: Directory.Cache,
      encoding: Encoding.UTF8
    });
    expect(bridge.share).toHaveBeenCalledWith(
      expect.objectContaining({ files: ['file:///cache/tapin-backup.json'] })
    );
  });

  it('写入失败时抛出真实错误且不打开分享面板', async () => {
    const bridge = bridgeOf({
      writeFile: vi.fn(async () => {
        throw new Error('磁盘空间不足');
      })
    });
    await expect(exportTextFileNative('tapin-backup.json', '{}', bridge)).rejects.toThrow('磁盘空间不足');
    expect(bridge.share).not.toHaveBeenCalled();
  });

  it('系统不支持分享时抛出明确错误，不伪装成功', async () => {
    const bridge = bridgeOf({ canShare: vi.fn(async () => ({ value: false })) });
    await expect(exportTextFileNative('tapin-backup.json', '{}', bridge)).rejects.toThrow(
      '系统不支持文件分享'
    );
    expect(bridge.share).not.toHaveBeenCalled();
  });
});
