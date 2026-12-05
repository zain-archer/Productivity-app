import { defineConfig } from '@playwright/test';
import chromium from '@sparticuz/chromium';
import { prepareBrowserLibraries } from './scripts/test-browser';
prepareBrowserLibraries();
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5183',
    viewport: { width: 1440, height: 1024 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions:
      process.platform === 'linux'
        ? {
            executablePath: await chromium.executablePath(),
            args: chromium.args.filter(
              (a) =>
                !a.includes('disable-web-security') &&
                !a.includes('allow-running-insecure-content') &&
                !a.includes('disable-site-isolation'),
            ),
          }
        : {},
  },
  webServer: [
    { command: 'npx tsx tests/fixtures/ollama.ts', port: 11535, reuseExistingServer: false },
    {
      command: 'npm run preview',
      port: 4319,
      reuseExistingServer: false,
      env: {
        FOCUS365_DATA_DIR: `.preview-data/e2e-${process.pid}`,
        FOCUS365_API_PORT: '4319',
        FOCUS365_TEST_OLLAMA: '1',
      },
    },
    {
      command: 'npx vite --host 0.0.0.0 --port 5183',
      port: 5183,
      reuseExistingServer: false,
      env: { FOCUS365_API_PORT: '4319' },
    },
  ],
});
