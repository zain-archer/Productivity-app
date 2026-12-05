import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  testMatch: 'electron.spec.ts',
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-electron-report', open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
