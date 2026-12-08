import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { KokoroService } from '../src/main/kokoro';
const dirs: string[] = [];
async function folder() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'focus-kokoro-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});
describe('Kokoro voice service', () => {
  it('generates valid PCM WAV output locally for a selected voice', async () => {
    const service = new KokoroService(
      await folder(),
      () => {},
      async () => ({
        generate: async (text, options) => {
          expect(text).toBe('Hello Jarvis.');
          expect(options).toEqual({ voice: 'af_heart', speed: 1 });
          return { data: new Float32Array([-1, 0, 1]), sampling_rate: 24000 };
        },
      }),
    );
    const result = await service.speak('Hello Jarvis.', 'af_heart', 1);
    const wav = Buffer.from(result.wav, 'base64');
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect(service.status().ready).toBe(true);
  });
  it('rejects invalid text, voice and speed before loading weights', async () => {
    const service = new KokoroService(
      await folder(),
      () => {},
      async () => {
        throw new Error('must not load');
      },
    );
    await expect(service.speak('', 'af_heart', 1)).rejects.toThrow('1–900');
    await expect(service.speak('hello', 'made-up' as never, 1)).rejects.toThrow(
      'supported Kokoro voice',
    );
    await expect(service.speak('hello', 'af_heart', 2)).rejects.toThrow('between 0.75 and 1.25');
  });
});
