import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
test('packaged desktop launches offline, enforces isolation, generates wallpaper and preserves data after process restart', async () => {
  test.setTimeout(90000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus365-electron-'));
  const executable = process.env.FOCUS365_EXECUTABLE;
  const launch = () =>
    electron.launch({
      ...(executable
        ? { executablePath: executable, args: ['--use-fake-device-for-media-stream'] }
        : { args: ['.', '--use-fake-device-for-media-stream'] }),
      env: { ...process.env, FOCUS365_DATA_DIR: dir },
    });
  let app: ElectronApplication | undefined;
  try {
    app = await launch();
    let page = await app.firstWindow();
    await page.waitForLoadState();
    await expect(
      page.getByRole('heading', { name: 'Small steps. Meaningful progress.' }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require),
    ).toBe('undefined');
    expect(await page.evaluate(() => Object.keys(window.focus365 ?? {}).sort())).toEqual([
      'request',
      'subscribe',
      'subscribeChat',
    ]);
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button'),
    ).toHaveCount(5);
    // Synthetic Chromium device: verify real Electron permission wiring, not a physical microphone.
    expect(
      await page.evaluate(async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          stream.getTracks().forEach((t) => t.stop());
          return 'unexpected';
        } catch {
          return 'denied';
        }
      }),
    ).toBe('denied');
    await app.evaluate(({ dialog }) => {
      const original = dialog.showMessageBox;
      dialog.showMessageBox = ((
        ...args: [Electron.BaseWindow, Electron.MessageBoxOptions] | [Electron.MessageBoxOptions]
      ) => {
        const options = args.length > 1 ? args[1] : args[0];
        if ((options as { title?: string }).title === 'Microphone access')
          return Promise.resolve({ response: 1, checkboxChecked: false });
        return args.length === 2 ? original(args[0], args[1]) : original(args[0]);
      }) as typeof dialog.showMessageBox;
    });
    const microphone = await page.evaluate(async () => {
      const result = (await window.focus365!.request('voice.microphone')) as { allowed: boolean };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const count = stream.getAudioTracks().length;
      stream.getTracks().forEach((t) => t.stop());
      return {
        allowed: result.allowed,
        count,
        ended: stream.getTracks().every((t) => t.readyState === 'ended'),
      };
    });
    expect(microphone).toEqual({ allowed: true, count: 1, ended: true });
    const localVoice = await page.evaluate(async () => {
      const bridge = window.focus365!;
      const status = (await bridge.request('voice.status')) as { engineReady: boolean };
      const result = (await bridge.request('voice.speak', {
        text: 'Hello دوست، آج ایک نئی بات سیکھیں۔',
        language: 'auto',
      })) as { wav: string };
      return {
        ready: status.engineReady,
        header: atob(result.wav).slice(0, 4),
        bytes: result.wav.length,
      };
    });
    expect(localVoice.ready).toBe(true);
    expect(localVoice.header).toBe('RIFF');
    expect(localVoice.bytes).toBeGreaterThan(10000);
    // All future work happens without network access.
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Add task', exact: true }).click();
    await page.getByLabel('Task title', { exact: true }).fill('Packaged offline task');
    await page.getByRole('button', { name: 'Create task', exact: true }).click();
    await page.getByRole('button', { name: 'Complete Packaged offline task', exact: true }).click();
    await page.getByRole('button', { name: 'Notes', exact: true }).click();
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByLabel('Note title', { exact: true }).fill('Offline native note');
    await page
      .getByLabel('Note content', { exact: true })
      .fill('A note saved in the installed desktop app.');
    await expect(page.locator('.note-save-status')).toHaveText('All changes saved');
    await page.getByRole('button', { name: 'Settings & preferences', exact: true }).click();
    await page.getByRole('button', { name: 'Dark & focused' }).click();
    await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // A real native save dialog is stubbed only to choose a test output path.
    const wallpaper = path.join(dir, 'exported-wallpaper.png');
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    }, wallpaper);
    await page.getByRole('button', { name: 'Wallpaper', exact: true }).click();
    await expect(
      page.getByAltText('Live wallpaper preview with your real productivity data'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save PNG', exact: true }).click();
    await expect.poll(() => fs.existsSync(wallpaper)).toBe(true);
    const image = fs.readFileSync(wallpaper);
    expect(image.readUInt32BE(16)).toBe(1920);
    expect(image.readUInt32BE(20)).toBe(1080);
    if (process.platform === 'win32') {
      const wallpaperResult = await page.evaluate(async () => {
        const bridge = window.focus365!;
        const state = (await bridge.request('state')) as import('../src/shared/domain').State;
        await bridge.request('wallpaper.save', {
          ...state.wallpaper,
          consent: true,
          autoUpdate: false,
        });
        const applied = await bridge.request('wallpaper.apply', { consent: true });
        const restored = await bridge.request('wallpaper.restore');
        return { applied, restored };
      });
      expect(wallpaperResult.applied).toEqual({ message: 'Desktop wallpaper applied' });
      expect(wallpaperResult.restored).toEqual({
        message: 'Previous wallpaper restored; automatic updates disabled',
      });
    }
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
    await page.getByRole('button', { name: 'Start session', exact: true }).click();
    await page.getByRole('button', { name: 'Pause session', exact: true }).click();
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await expect(
      page.getByRole('button', { name: 'Reopen Packaged offline task', exact: true }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Notes', exact: true }).click();
    await page.locator('.note-card').filter({ hasText: 'Offline native note' }).click();
    await expect(page.getByLabel('Note content', { exact: true })).toHaveValue(
      'A note saved in the installed desktop app.',
    );
    await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
    await expect(
      page.getByRole('complementary', { name: 'Focus local AI assistant' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Close assistant', exact: true }).click();
    await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toBeVisible();
    await app.close();
    app = undefined;
  } finally {
    if (app) await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
