import { chromium as playwright } from '@playwright/test';
import chromium from '@sparticuz/chromium';
import { prepareBrowserLibraries } from './test-browser';
prepareBrowserLibraries();
const browser = await playwright.launch({
  executablePath: await chromium.executablePath(),
  args: chromium.args,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto('http://127.0.0.1:5173');
await page.getByRole('heading', { name: 'Small steps. Meaningful progress.' }).waitFor();
await page.screenshot({ path: 'test-results/daily-tasks.png', fullPage: true });
await page.getByRole('button', { name: 'Progress Dashboard', exact: true }).click();
await page.screenshot({ path: 'test-results/progress-dashboard.png', fullPage: true });
await browser.close();
