import { test, expect } from '@playwright/test';
test('formatted multilingual answers, retry, real offline spoken output and voice preference persistence', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let speechRequests = 0,
    speechCancels = 0,
    remoteImages = 0;
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      (window as unknown as { voicePlaybackStarted: boolean }).voicePlaybackStarted = true;
      return play.call(this);
    };
  });
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) remoteImages++;
  });
  await page.route('**/api/request', async (route) => {
    const value = route.request().postDataJSON();
    if (value.command === 'voice.speak') speechRequests++;
    if (value.command === 'voice.cancel') speechCancels++;
    await route.continue();
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await expect(page.locator('.assistant-setup-toggle')).toContainText('Local · CPU mode');
  if (await page.locator('.assistant-setup').isVisible())
    await page.locator('.assistant-setup-toggle').click();
  await page.getByLabel('Message Focus', { exact: true }).fill('markdown fixture');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A clear answer', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry latest reply', exact: true })).toBeEnabled();
  await expect(page.locator('.chat-message.assistant li')).toHaveCount(2);
  await expect(page.locator('.chat-message.assistant pre')).toContainText('const answer = 42;');
  expect(remoteImages).toBe(0);
  expect(await page.evaluate(() => 'fixtureUnsafe' in window)).toBe(false);
  await page.getByRole('button', { name: 'Copy code', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('const answer = 42;');
  await page.getByRole('button', { name: 'Retry latest reply', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry latest reply', exact: true })).toBeEnabled();
  await expect(page.locator('.chat-message.user')).toHaveCount(1);
  await expect(page.locator('.chat-message.assistant')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'A clear answer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Read reply aloud', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop speaking', exact: true })).toBeVisible();
  await expect.poll(() => speechRequests).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { voicePlaybackStarted: boolean }).voicePlaybackStarted,
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Stop speaking', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop speaking', exact: true })).toHaveCount(0);
  expect(speechCancels).toBe(0); // Finished WAV playback must not cancel an unrelated background download.
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  await expect(page.getByText('Microphone input is desktop-only.', { exact: false })).toBeVisible();
  await page.getByLabel('Voice input language', { exact: true }).selectOption('ur');
  await page.getByLabel('Read new replies aloud while this panel is open', { exact: true }).check();
  await expect(page.getByText('Voice preferences saved locally', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  await expect(page.getByLabel('Voice input language', { exact: true })).toHaveValue('ur');
  await expect(
    page.getByLabel('Read new replies aloud while this panel is open', { exact: true }),
  ).toBeChecked();
  await page
    .getByLabel('Read new replies aloud while this panel is open', { exact: true })
    .uncheck();
  expect(errors).toEqual([]);
});
test('microphone capture protocol: explicit consent, stop releases tracks, transcript review and no auto-send', async ({
  page,
}) => {
  let recognitionCalls = 0,
    messagesSent = 0,
    permissionCalls = 0;
  await page.addInitScript(() => {
    // Deterministic generated audio only in this test; no real microphone is used.
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      destination = context.createMediaStreamDestination();
    oscillator.frequency.value = 440;
    oscillator.connect(destination);
    oscillator.start();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          await context.resume();
          const stream = destination.stream.clone();
          (window as unknown as { fixtureStream: MediaStream }).fixtureStream = stream;
          return stream;
        },
      },
    });
  });
  await page.route('**/api/request', async (route) => {
    const data = route.request().postDataJSON();
    if (data.command === 'voice.status') {
      await route.fulfill({
        json: {
          result: {
            supported: true,
            engineReady: true,
            installed: ['base'],
            busy: null,
            completed: 0,
            total: 0,
            error: null,
            settings: {
              model: 'base',
              inputLanguage: 'auto',
              outputLanguage: 'auto',
              autoRead: false,
            },
          },
        },
      });
      return;
    }
    if (data.command === 'voice.microphone') {
      permissionCalls++;
      await route.fulfill({ json: { result: { allowed: true } } });
      return;
    }
    if (data.command === 'voice.transcribe') {
      recognitionCalls++;
      expect(data.input.language).toBe('auto');
      expect(data.input.pcm.length).toBeGreaterThan(8000);
      await route.fulfill({
        json: { result: { text: 'آج مجھے پڑھنے کا منصوبہ بنانے میں مدد کریں۔', truncated: false } },
      });
      return;
    }
    if (data.command === 'chat.send') messagesSent++;
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Record voice message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Finish recording', exact: true })).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Finish recording', exact: true }).click();
  await expect(page.getByLabel('Review voice transcript', { exact: true })).toHaveValue(
    'آج مجھے پڑھنے کا منصوبہ بنانے میں مدد کریں۔',
  );
  expect(permissionCalls).toBe(1);
  expect(recognitionCalls).toBe(1);
  expect(messagesSent).toBe(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as { fixtureStream: MediaStream }).fixtureStream
        .getTracks()
        .every((t) => t.readyState === 'ended'),
    ),
  ).toBe(true);
  await page
    .getByLabel('Review voice transcript', { exact: true })
    .fill('Review before sending. بھیجنے سے پہلے دیکھیں۔');
  await page.getByRole('button', { name: 'Use transcript', exact: true }).click();
  await expect(page.getByLabel('Message Focus', { exact: true })).toHaveValue(
    'Review before sending. بھیجنے سے پہلے دیکھیں۔',
  );
  expect(messagesSent).toBe(0);
  await page.getByRole('button', { name: 'Record voice message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Finish recording', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close assistant', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { fixtureStream: MediaStream }).fixtureStream
          .getTracks()
          .every((t) => t.readyState === 'ended'),
      ),
    )
    .toBe(true);
  expect(recognitionCalls).toBe(1);
});

test('ChatGPT-style composer: explicit voice opt-in, automatic turn, local playback, next turn and close cleanup', async ({
  page,
}) => {
  let recognitionCalls = 0,
    messagesSent = 0,
    permissionCalls = 0;
  await page.addInitScript(() => {
    // Deterministic generated audio only in this test; no real microphone is used.
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      destination = context.createMediaStreamDestination();
    oscillator.frequency.value = 440;
    oscillator.connect(destination);
    oscillator.start();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          await context.resume();
          const stream = destination.stream.clone();
          (window as unknown as { fixtureStream: MediaStream }).fixtureStream = stream;
          return stream;
        },
      },
    });
  });
  await page.route('**/api/request', async (route) => {
    const data = route.request().postDataJSON();
    if (data.command === 'voice.status') {
      await route.fulfill({
        json: {
          result: {
            supported: true,
            engineReady: true,
            installed: ['base'],
            busy: null,
            completed: 0,
            total: 0,
            error: null,
            settings: {
              model: 'base',
              inputLanguage: 'auto',
              outputLanguage: 'auto',
              autoRead: false,
            },
          },
        },
      });
      return;
    }
    if (data.command === 'voice.microphone') {
      permissionCalls++;
      expect(data.input.mode).toBe('conversation');
      await route.fulfill({ json: { result: { allowed: true } } });
      return;
    }
    if (data.command === 'voice.transcribe') {
      recognitionCalls++;
      expect(data.input.language).toBe('auto');
      expect(data.input.pcm.length).toBeGreaterThan(8000);
      await route.fulfill({
        json: { result: { text: 'آج مجھے پڑھنے کا منصوبہ بنانے میں مدد کریں۔', truncated: false } },
      });
      return;
    }
    if (data.command === 'chat.send') messagesSent++;
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add attachment', exact: true })).toBeVisible();
  const think = page.getByRole('button', { name: 'Think — longer response budget', exact: true });
  await think.click();
  await expect(think).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Open voice conversation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Voice conversation', exact: true });
  await expect(dialog).toContainText('sent automatically');
  expect(permissionCalls).toBe(0);
  expect(messagesSent).toBe(0);
  await dialog.getByRole('button', { name: 'Start voice conversation', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Listening…');
  await page.waitForTimeout(700);
  await dialog.getByRole('button', { name: 'Send voice turn now', exact: true }).click();
  await expect.poll(() => messagesSent).toBe(1);
  await expect(dialog.locator('.voice-turn-preview').first()).toContainText('آج');
  await expect(dialog.getByRole('status')).toHaveText('Focus is speaking…');
  expect(
    await page.evaluate(() =>
      (window as unknown as { fixtureStream: MediaStream }).fixtureStream
        .getAudioTracks()
        .every((track) => !track.enabled),
    ),
  ).toBe(true);
  await expect(dialog.getByRole('status')).toHaveText('Listening…', { timeout: 60000 });
  expect(permissionCalls).toBe(1);
  expect(recognitionCalls).toBe(1);
  await dialog.getByRole('button', { name: 'End voice conversation', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Voice conversation ended');
  expect(
    await page.evaluate(() =>
      (window as unknown as { fixtureStream: MediaStream }).fixtureStream
        .getTracks()
        .every((track) => track.readyState === 'ended'),
    ),
  ).toBe(true);
  await dialog.getByRole('button', { name: 'Back to chat', exact: true }).click();
  await expect(page.locator('.chat-message.user').last()).toContainText('آج');
  await page.getByRole('button', { name: 'Open voice conversation', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Start voice conversation', exact: true })
    .click();
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Listening…');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Focus local AI assistant' })).toBeVisible();
  expect(
    await page.evaluate(() =>
      (window as unknown as { fixtureStream: MediaStream }).fixtureStream
        .getTracks()
        .every((track) => track.readyState === 'ended'),
    ),
  ).toBe(true);
  expect(messagesSent).toBe(1);
});

test('voice conversation: denied permission and stop during recognition never sends late results', async ({
  page,
}) => {
  let recognitionCalls = 0,
    messagesSent = 0,
    permissionCalls = 0;
  await page.addInitScript(() => {
    // Deterministic generated audio only in this test; no real microphone is used.
    const context = new AudioContext(),
      oscillator = context.createOscillator(),
      destination = context.createMediaStreamDestination();
    oscillator.frequency.value = 440;
    oscillator.connect(destination);
    oscillator.start();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          await context.resume();
          const stream = destination.stream.clone();
          (window as unknown as { fixtureStream: MediaStream }).fixtureStream = stream;
          return stream;
        },
      },
    });
  });
  await page.route('**/api/request', async (route) => {
    const data = route.request().postDataJSON();
    if (data.command === 'voice.status') {
      await route.fulfill({
        json: {
          result: {
            supported: true,
            engineReady: true,
            installed: ['base'],
            busy: null,
            completed: 0,
            total: 0,
            error: null,
            settings: {
              model: 'base',
              inputLanguage: 'auto',
              outputLanguage: 'auto',
              autoRead: false,
            },
          },
        },
      });
      return;
    }
    if (data.command === 'voice.microphone') {
      permissionCalls++;
      expect(data.input.mode).toBe('conversation');
      await route.fulfill({ json: { result: { allowed: permissionCalls > 1 } } });
      return;
    }
    if (data.command === 'voice.transcribe') {
      recognitionCalls++;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(data.input.language).toBe('auto');
      expect(data.input.pcm.length).toBeGreaterThan(8000);
      await route.fulfill({
        json: { result: { text: 'آج مجھے پڑھنے کا منصوبہ بنانے میں مدد کریں۔', truncated: false } },
      });
      return;
    }
    if (data.command === 'chat.send') messagesSent++;
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Open voice conversation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Voice conversation', exact: true });
  await dialog.getByRole('button', { name: 'Start voice conversation', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Microphone permission was not granted');
  expect(messagesSent).toBe(0);
  expect(recognitionCalls).toBe(0);
  await dialog.getByRole('button', { name: 'Start voice conversation', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Listening…');
  await page.waitForTimeout(700);
  await dialog.getByRole('button', { name: 'Send voice turn now', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Recognizing your words…');
  await dialog.getByRole('button', { name: 'End voice conversation', exact: true }).click();
  await expect.poll(() => recognitionCalls).toBe(1);
  await expect(dialog.getByRole('status')).toHaveText('Voice conversation ended');
  await page.waitForTimeout(1800);
  expect(messagesSent).toBe(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as { fixtureStream: MediaStream }).fixtureStream
        .getTracks()
        .every((track) => track.readyState === 'ended'),
    ),
  ).toBe(true);
});
