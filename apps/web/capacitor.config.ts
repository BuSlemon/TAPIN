import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor Android 壳配置。
 * - 页面与业务全部复用 apps/web 构建产物（webDir = dist）。
 * - 原生工程位于 apps/android，与 Web 包同仓库，手工接线，不使用 cap add 生成新目录。
 * - 本地资源通过 https://localhost 提供，避免 file:// 与明文流量限制。
 */
const config: CapacitorConfig = {
  appId: 'com.tapin.app',
  appName: 'TAPIN',
  webDir: 'dist',
  android: {
    path: '../android'
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
