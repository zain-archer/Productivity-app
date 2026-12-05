import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../src/main/database';
import { Voice, pcmWav } from '../src/main/voice';
import { speechSegments, voiceCommands, defaultVoiceSettings } from '../src/shared/voice';
import { Service } from '../src/main/service';
let directory: string, store: Store, voice: Voice;
function make(transport: typeof fetch = fetch, supported = false) {
  voice = new Voice(
    store,
    path.join(directory, 'models'),
    'missing-whisper',
    path.resolve('scripts/speech-worker.mjs'),
    path.resolve('node_modules/@echogarden/espeak-ng-emscripten/espeak-ng.js'),
    transport,
    supported,
  );
  return voice;
}
beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-voice-test-'));
  store = await Store.open(
    path.join(directory, 'data.sqlite'),
    path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
  );
});
afterEach(async () => {
  await voice?.shutdown();
  store.close();
  fs.rmSync(directory, { recursive: true, force: true });
});
it('generates real English, Urdu and mixed local WAV speech with no HTTP requests', async () => {
  const transport = vi.fn<typeof fetch>();
  make(transport);
  for (const [text, language] of [
    ['Hello, take one small step.', 'en'],
    ['آج آپ کیسا محسوس کر رہے ہیں؟', 'ur'],
    ['Read daily. روزانہ پڑھیں۔', 'auto'],
  ] as const) {
    const result = (await voice.execute('voice.speak', { text, language })) as { wav: string };
    const wav = Buffer.from(result.wav, 'base64');
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(22050);
    expect(wav.length).toBeGreaterThan(10000);
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  }
  expect(transport).not.toHaveBeenCalled();
});
it('persists voice preferences and includes them in portable exports with legacy defaults', async () => {
  make();
  await voice.execute('voice.settings', {
    model: 'small',
    inputLanguage: 'ur',
    outputLanguage: 'auto',
    autoRead: true,
  });
  const service = new Service(store),
    exported = service.exportData();
  expect(exported.voiceSettings.inputLanguage).toBe('ur');
  service.importData(exported);
  expect(voice.status().settings.autoRead).toBe(true);
  const legacy = { ...exported } as Record<string, unknown>;
  delete legacy.voiceSettings;
  service.importData(legacy);
  expect(voice.status().settings).toEqual(defaultVoiceSettings);
});
it('rejects oversized or malformed PCM, text and language choices', () => {
  expect(
    voiceCommands['voice.transcribe'].safeParse({ pcm: 'file:///secret', language: 'ur' }).success,
  ).toBe(false);
  expect(
    voiceCommands['voice.speak'].safeParse({ text: 'a'.repeat(2001), language: 'en' }).success,
  ).toBe(false);
  expect(
    voiceCommands['voice.download'].safeParse({ model: 'https://example.com/model' }).success,
  ).toBe(false);
  expect(() => pcmWav(Buffer.alloc(6401))).toThrow();
  expect(() => pcmWav(Buffer.alloc(1920002))).toThrow();
});
it('writes 16 kHz mono PCM WAV and rejects silence rather than hallucinating a transcript', () => {
  expect(() => pcmWav(Buffer.alloc(16000))).toThrow('silent');
  const pcm = Buffer.alloc(32000);
  for (let i = 0; i < 16000; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 20) * 1000), i * 2);
  const wav = pcmWav(pcm);
  expect(wav.readUInt32LE(24)).toBe(16000);
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.subarray(44)).toEqual(pcm);
});
it('segments written Urdu/English for speech and strips code/remote images from spoken text', () => {
  const result = speechSegments(
    'Hello دوست، how are you?\n```js\nsecretCode()\n```\n![x](https://x.test/a.png)',
    'auto',
  );
  expect(result.some((s) => s.language === 'en')).toBe(true);
  expect(result.some((s) => s.language === 'ur')).toBe(true);
  expect(result.map((s) => s.text).join('')).not.toContain('secretCode');
  expect(result.map((s) => s.text).join('')).not.toContain('https');
  expect(speechSegments('A heading.\n```js\nprivateCode()', 'en')[0].text).not.toContain(
    'privateCode',
  );
});
it('rejects a bad model checksum and removes incomplete weights without deleting an old installed file', async () => {
  make(async () => new Response('corrupted weights'), true);
  const models = path.join(directory, 'models');
  fs.writeFileSync(path.join(models, 'ggml-base.bin'), 'old copy');
  await voice.execute('voice.download', { model: 'base' });
  await vi.waitFor(() => expect(voice.status().busy).toBeNull());
  expect(voice.status().error).toContain('checksum');
  expect(fs.readFileSync(path.join(models, 'ggml-base.bin'), 'utf8')).toBe('old copy');
  expect(fs.readdirSync(models)).toEqual(['ggml-base.bin']);
});
it('only follows fixed HTTPS model-download redirects on approved model hosts', async () => {
  const calls: string[] = [];
  make(async (url) => {
    calls.push(String(url));
    return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } });
  }, true);
  await voice.execute('voice.download', { model: 'small' });
  await vi.waitFor(() => expect(voice.status().busy).toBeNull());
  expect(calls).toEqual([
    'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
  ]);
  expect(voice.status().error).toContain('unapproved');
});
it('cancels a pending model download and prevents concurrent voice work', async () => {
  make(
    async (_url, options) =>
      new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      }),
    true,
  );
  await voice.execute('voice.download', { model: 'base' });
  await expect(voice.execute('voice.speak', { text: 'Hi', language: 'en' })).rejects.toThrow(
    'current voice',
  );
  await voice.execute('voice.cancel');
  await vi.waitFor(() => expect(voice.status().busy).toBeNull());
  expect(voice.status().error).toContain('cancelled');
});
it('disables recognition honestly outside Windows desktop and still supports typing/reading', async () => {
  make();
  expect(voice.status().supported).toBe(false);
  await expect(
    voice.execute('voice.transcribe', {
      pcm: Buffer.alloc(32000).toString('base64'),
      language: 'ur',
    }),
  ).rejects.toThrow('Windows');
  await expect(voice.execute('voice.download', { model: 'base' })).rejects.toThrow('Windows');
});
it('can cancel a speech worker and then synthesize another reply', async () => {
  make();
  const pending = voice.execute('voice.speak', {
    text: 'Read this sentence. '.repeat(60),
    language: 'en',
  });
  await voice.execute('voice.cancel');
  await expect(pending).rejects.toThrow('cancelled');
  const next = (await voice.execute('voice.speak', { text: 'A new reply.', language: 'en' })) as {
    wav: string;
  };
  expect(next.wav.length).toBeGreaterThan(1000);
});
