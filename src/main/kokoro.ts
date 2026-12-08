import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import fs from 'node:fs';
import type { KokoroVoice } from '../shared/assistant';

type RawAudio = { data: Float32Array; sampling_rate: number };
type KokoroModel = {
  generate: (text: string, options: { voice: KokoroVoice; speed: number }) => Promise<RawAudio>;
};
type KokoroModule = {
  KokoroTTS: {
    from_pretrained: (
      model: string,
      options: {
        dtype: 'q8';
        device: 'cpu';
        progress_callback?: (progress: Record<string, unknown>) => void;
      },
    ) => Promise<KokoroModel>;
  };
};
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const voices: KokoroVoice[] = [
  'af_heart',
  'af_bella',
  'af_nova',
  'af_sarah',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bm_george',
];
export type KokoroStatus = {
  progress?: Record<string, unknown>;
  ready: boolean;
  loading: boolean;
  downloaded: boolean;
  message: string;
};
export class KokoroService {
  private model: KokoroModel | null = null;
  private loading: Promise<KokoroModel> | null = null;
  private downloaded = false;
  private error: string | null = null;
  constructor(
    private readonly cacheRoot: string,
    private readonly progress: (status: KokoroStatus) => void = () => {},
    private readonly injectedLoader?: () => Promise<KokoroModel>,
  ) {}
  status(): KokoroStatus {
    return {
      ready: !!this.model,
      loading: !!this.loading,
      downloaded:
        this.downloaded ||
        fs.existsSync(path.join(this.cacheRoot, `models--${MODEL_ID.replace('/', '--')}`)),
      message:
        this.error ??
        (this.model
          ? 'Kokoro local voice ready.'
          : this.loading
            ? 'Downloading/loading Kokoro assets…'
            : 'Kokoro voice assets are not loaded.'),
    };
  }
  async load() {
    if (this.model) return this.model;
    if (!this.loading) {
      this.loading = (async () => {
        this.error = null;
        await mkdir(this.cacheRoot, { recursive: true });
        if (this.injectedLoader) {
          const model = await this.injectedLoader();
          this.model = model;
          this.downloaded = true;
          this.progress(this.status());
          return model;
        }
        const transformers = await import('@huggingface/transformers');
        transformers.env.cacheDir = this.cacheRoot;
        transformers.env.allowLocalModels = true;
        transformers.env.allowRemoteModels = true;
        const lib = (await import('kokoro-js')) as unknown as KokoroModule;
        this.progress({
          ready: false,
          loading: true,
          downloaded: false,
          message:
            'Kokoro model assets are downloading or loading. The initial setup requires internet.',
        });
        const model = await lib.KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: 'q8',
          device: 'cpu',
          progress_callback: (info) =>
            this.progress({
              ready: false,
              loading: true,
              downloaded: false,
              message: String(info.status ?? 'Loading Kokoro model…'),
              progress: info,
            }),
        });
        this.model = model;
        this.downloaded = true;
        this.progress(this.status());
        return model;
      })().catch((error) => {
        this.error = error instanceof Error ? error.message : 'Kokoro initialization failed.';
        this.progress(this.status());
        this.loading = null;
        throw new Error(this.error);
      });
    }
    return this.loading;
  }
  async speak(text: string, voice: KokoroVoice, speed: number) {
    if (!voices.includes(voice)) throw new Error('Choose a supported Kokoro voice.');
    if (!Number.isFinite(speed) || speed < 0.75 || speed > 1.25)
      throw new Error('Speech speed must be between 0.75 and 1.25.');
    const clean = text.trim();
    if (!clean || clean.length > 900)
      throw new Error('Kokoro speech text must contain 1–900 characters.');
    const engine = await this.load();
    const audio = await engine.generate(clean, { voice, speed });
    if (
      !(audio.data instanceof Float32Array) ||
      !audio.data.length ||
      audio.data.length > 24_000 * 90
    )
      throw new Error('Kokoro returned invalid or oversized audio.');
    return { wav: wavBase64(audio.data, audio.sampling_rate), sampleRate: audio.sampling_rate };
  }
}
function wavBase64(samples: Float32Array, sampleRate: number) {
  if (!Number.isInteger(sampleRate) || sampleRate < 8_000 || sampleRate > 96_000)
    throw new Error('Kokoro returned an invalid sample rate.');
  const buffer = Buffer.allocUnsafe(44 + samples.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(sample * (sample < 0 ? 32768 : 32767)), 44 + i * 2);
  }
  return buffer.toString('base64');
}
