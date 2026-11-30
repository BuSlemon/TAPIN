import { defineConfig } from '@playwright/test';

/**
 * U-11 全站 E2E 配置。
 * - 只测试构建产物（vite preview），避免开发服务器 HMR 干扰真实首屏。
 * - 使用本机 Edge（channel: msedge），不额外下载浏览器。
 * - 移动视口 390×844，与 TAPIN 移动优先设计一致。
 * - 每个 test 使用独立 BrowserContext，IndexedDB / localStorage 天然隔离。
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: 'msedge',
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    actionTimeout: 8_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
