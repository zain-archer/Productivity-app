import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { WhisperService, type WhisperLibrary } from '../src/main/whisper';

const scratch: string[] = [];
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'focus-whisper-'));
  scratch.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(scratch.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

function fakeLibrary(onAudio?: (data: Float32Array) => void, initError?: Error): WhisperLibrary {
  return {
    loadWhisperModule: async () => ({}),
    initWhisper: async () => {
      if (initError) throw initError;
      return {
        transcribeData: (audio) => {
          onAudio?.(audio);
          return {
            stop: async () => {},
            promise: Promise.resolve({ result: 'recognized offline words', isAborted: false }),
          };
        },
        release: async () => {},
      };
    },
  };
}
async function makeModel(root: string) {
  const model = path.join(root, 'whisper-models', 'ggml-tiny.en.bin');
  await fs.mkdir(path.dirname(model), { recursive: true });
  await fs.writeFile(model, Buffer.alloc(20_000_000));
  return model;
}

describe('Whisper offline recognition service', () => {
  it('reports a missing model and checks for a local native engine', async () => {
    const root = await fixture();
    const service = new WhisperService(
      root,
      () => {},
      () => fakeLibrary(),
    );
    const status = await service.status('tiny.en');
    expect(status.installed).toBe(false);
    expect(status.engineAvailable).toBe(true);
    expect(status.models.find((model) => model.id === 'tiny.en')?.installed).toBe(false);
    await service.dispose();
  });

  it('reports an unavailable native backend instead of claiming Whisper is ready', async () => {
    const root = await fixture();
    const service = new WhisperService(
      root,
      () => {},
      () => ({
        loadWhisperModule: async () => {
          throw new Error('native binary missing');
        },
        initWhisper: async () => {
          throw new Error('unreachable');
        },
      }),
    );
    const status = await service.status('tiny.en');
    expect(status.engineAvailable).toBe(false);
    expect(status.engineError).toContain('native binary missing');
    await service.dispose();
  });

  it('rejects malformed, non-PCM and oversized audio before native inference', async () => {
    const root = await fixture();
    await makeModel(root);
    const init = vi.fn(async () => {
      throw new Error('should not load model');
    });
    const service = new WhisperService(
      root,
      () => {},
      () => ({ loadWhisperModule: async () => ({}), initWhisper: init }),
    );
    await expect(service.transcribe('tiny.en', 'not-base64!')).rejects.toThrow(
      'Invalid audio payload',
    );
    await expect(
      service.transcribe('tiny.en', Buffer.alloc(500).toString('base64')),
    ).rejects.toThrow('too short');
    await expect(
      service.transcribe('tiny.en', Buffer.alloc(1_000_002).toString('base64')),
    ).rejects.toThrow('Invalid audio payload');
    expect(init).not.toHaveBeenCalled();
    await service.dispose();
  });

  it('converts signed 16-bit little-endian PCM to float samples and returns local transcription', async () => {
    const root = await fixture();
    await makeModel(root);
    let got: Float32Array | undefined;
    const service = new WhisperService(
      root,
      () => {},
      () =>
        fakeLibrary((audio) => {
          got = audio;
        }),
    );
    const pcm = Buffer.alloc(32_000);
    for (let i = 0; i < 16_000; i++) pcm.writeInt16LE(i % 2 ? 16384 : -16384, i * 2);
    const result = await service.transcribe('tiny.en', pcm.toString('base64'));
    expect(result).toEqual({ text: 'recognized offline words', cancelled: false });
    expect(got).toBeInstanceOf(Float32Array);
    expect(got).toHaveLength(16_000);
    expect(got?.[0]).toBeCloseTo(-0.5);
    expect(got?.[1]).toBeCloseTo(0.5);
    await service.dispose();
  });

  it('stops an in-flight native decode and reports it as cancelled', async () => {
    const root = await fixture();
    await makeModel(root);
    let finish: ((result: { result: string; isAborted: boolean }) => void) | undefined;
    const service = new WhisperService(
      root,
      () => {},
      () => ({
        loadWhisperModule: async () => ({}),
        initWhisper: async () => ({
          transcribeData: () => ({
            stop: async () => finish?.({ result: '', isAborted: true }),
            promise: new Promise((resolve) => {
              finish = resolve;
            }),
          }),
          release: async () => {},
        }),
      }),
    );
    const pcm = Buffer.alloc(32_000, 16);
    const task = service.transcribe('tiny.en', pcm.toString('base64'));
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    await service.stop();
    await expect(task).resolves.toEqual({ text: '', cancelled: true });
    await service.dispose();
  });

  it('surfaces native model-loading failures as a clear error state', async () => {
    const root = await fixture();
    await makeModel(root);
    const service = new WhisperService(
      root,
      () => {},
      () => fakeLibrary(undefined, new Error('model tensor header invalid')),
    );
    await expect(
      service.transcribe('tiny.en', Buffer.alloc(32_000, 16).toString('base64')),
    ).rejects.toThrow('model tensor header invalid');
    const status = await service.status('tiny.en');
    expect(status.state?.status).toBe('error');
    await service.dispose();
  });
});
