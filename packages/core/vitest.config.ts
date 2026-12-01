import { defineConfig } from 'vitest/config';

/**
 * 核心包单测：纯 TypeScript 领域逻辑，统一使用 node 环境。
 * 契约测试直接读取 packages/contracts/domain-contract.v1.json（通过 @tapin/contracts 子路径）。
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    restoreMocks: true
  }
});
