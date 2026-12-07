import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { cpus } from 'node:os';
import type { AssistantSettings } from '../shared/assistant';

type ModelId = AssistantSettings['whisperModel'];
const catalog: Record<ModelId, { label: string; bytes: number }> = {
  'tiny.en': { label: 'Tiny English', bytes: 75_000_000 },
  tiny: { label: 'Tiny multilingual', bytes: 75_000_000 },
  'base.en': { label: 'Base English', bytes: 142_000_000 },
  base: { label: 'Base multilingual', bytes: 142_000_000 },
  'small.en': { label: 'Small English', bytes: 466_000_000 },
  small: { label: 'Small multilingual', bytes: 466_000_000 },
};
type TranscribeResult = { result: string; isAborted: boolean };
type WhisperContext = {
  transcribeData: (
    audio: Float32Array,
    options: { language: string; maxThreads: number },
  ) => {
    stop: () => Promise<void>;
    promise: Promise<TranscribeResult>;
  };
  release: () => Promise<void>;
};
export type WhisperLibrary = {
  loadWhisperModule: () => Promise<unknown>;
  initWhisper: (options: {
    filePath: string;
    useGpu: boolean;
    maxModelBytes: number;
  }) => Promise<WhisperContext>;
};
type WhisperProgress = {
  status: 'downloading' | 'loading' | 'ready' | 'error' | 'unavailable';
  model: ModelId;
  downloaded: number;
  total: number;
  error: string | null;
};
const moduleRequire = require as NodeRequire;

/** Main-process only. The fixed catalog, bounded PCM payload, and per-user model folder prevent renderer path execution. */
export class WhisperService {
  private currentModel: ModelId | null = null;
  private context: WhisperContext | null = null;
  private transcribeStop: (() => Promise<void>) | null = null;
  private transcribing = false;
  private downloadController: AbortController | null = null;
  private downloadProgress: WhisperProgress | null = null;
  private state: WhisperProgress = {
    status: 'unavailable',
    model: 'tiny.en',
    downloaded: 0,
    total: 0,
    error: null,
  };
  private disposed = false;
  private libraryPromise: Promise<WhisperLibrary> | null = null;

  constructor(
    private readonly root: string,
    private readonly emit: (progress: WhisperProgress) => void = () => {},
    private readonly loadLibrary: () => WhisperLibrary = () =>
      moduleRequire('@fugood/whisper.node') as WhisperLibrary,
  ) {}

  private async library() {
    if (!this.libraryPromise) {
      this.libraryPromise = Promise.resolve(this.loadLibrary())
        .then(async (library) => {
          await library.loadWhisperModule();
          return library;
        })
        .catch((error) => {
          this.libraryPromise = null;
          throw error;
        });
    }
    return this.libraryPromise;
  }

  private modelPath(model: ModelId) {
    return path.join(this.root, 'whisper-models', `ggml-${model}.bin`);
  }
  private setState(progress: WhisperProgress) {
    this.state = progress;
    this.emit(progress);
  }
  async status(model: ModelId = 'tiny.en') {
    const modelPath = this.modelPath(model);
    let installed = false;
    try {
      const file = await stat(modelPath);
      installed =
        file.isFile() && file.size >= 20_000_000 && file.size <= catalog[model].bytes * 1.2;
    } catch {
      /* not installed */
    }
    let engineAvailable = false;
    let engineError: string | null = null;
    try {
      await this.library();
      engineAvailable = true;
    } catch (error) {
      engineError =
        error instanceof Error ? error.message : 'Whisper native engine is unavailable.';
    }
    const models = await Promise.all(
      Object.entries(catalog).map(async ([id, details]) => {
        let isInstalled = false;
        try {
          const file = await stat(this.modelPath(id as ModelId));
          isInstalled =
            file.isFile() && file.size >= 20_000_000 && file.size <= details.bytes * 1.2;
        } catch {
          /* model is not on disk */
        }
        return { id, ...details, installed: isInstalled };
      }),
    );
    return {
      model,
      installed,
      engineAvailable,
      engineError,
      state:
        this.downloadProgress?.model === model
          ? this.downloadProgress
          : this.state.model === model
            ? this.state
            : null,
      models,
    };
  }

  async download(model: ModelId) {
    if (this.downloadController) throw new Error('A Whisper model download is already running.');
    const controller = new AbortController();
    this.downloadController = controller;
    const expectedBytes = catalog[model].bytes;
    const destination = this.modelPath(model);
    const partial = `${destination}.${randomUUID()}.partial`;
    await mkdir(path.dirname(destination), { recursive: true });
    this.setState({
      status: 'downloading',
      model,
      downloaded: 0,
      total: expectedBytes,
      error: null,
    });
    this.downloadProgress = this.state;
    let handle: Awaited<ReturnType<typeof open>> | null = null;
    try {
      const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${model}.bin`;
      const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
      if (!response.ok || !response.body)
        throw new Error(`Whisper model download failed (${response.status}).`);
      const rawSize = Number(response.headers.get('content-length'));
      const total = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : expectedBytes;
      handle = await open(partial, 'wx');
      const reader = response.body.getReader();
      let downloaded = 0;
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          downloaded += chunk.value.byteLength;
          if (downloaded > expectedBytes * 1.2)
            throw new Error('Whisper model exceeded its expected size.');
          await handle.writeFile(chunk.value);
          const progress: WhisperProgress = {
            status: 'downloading',
            model,
            downloaded,
            total,
            error: null,
          };
          this.downloadProgress = progress;
          this.setState(progress);
        }
      } finally {
        reader.releaseLock();
      }
      await handle.close();
      handle = null;
      if (downloaded < 20_000_000)
        throw new Error('Downloaded file is too small to be a valid Whisper model.');
      // Model loader verifies the tensor/header structure before marking ready; use atomic placement now.
      await rename(partial, destination);
      this.downloadProgress = null;
      this.setState({ status: 'unavailable', model, downloaded, total, error: null });
      return await this.status(model);
    } catch (error) {
      await handle?.close().catch(() => {});
      await rm(partial, { force: true }).catch(() => {});
      const aborted = controller.signal.aborted;
      this.downloadProgress = null;
      this.setState({
        status: aborted ? 'unavailable' : 'error',
        model,
        downloaded: 0,
        total: expectedBytes,
        error: aborted
          ? 'Download cancelled.'
          : error instanceof Error
            ? error.message
            : 'Download failed.',
      });
      if (!aborted) throw error;
      return await this.status(model);
    } finally {
      if (this.downloadController === controller) this.downloadController = null;
    }
  }

  cancelDownload() {
    this.downloadController?.abort();
  }

  async remove(model: ModelId) {
    if (this.currentModel === model && this.context) {
      await this.context.release();
      this.context = null;
      this.currentModel = null;
    }
    await rm(this.modelPath(model), { force: true });
    return this.status(model);
  }

  async transcribe(model: ModelId, pcmBase64: string, language = 'auto') {
    if (this.disposed) throw new Error('Whisper is shutting down.');
    if (this.downloadController) throw new Error('Wait for the model download to finish.');
    if (!/^[A-Za-z-]{2,12}$/.test(language) && language !== 'auto')
      throw new Error('Invalid speech language.');
    const audio = Buffer.from(pcmBase64, 'base64');
    if (!audio.length || audio.length % 2 !== 0 || audio.length > 1_000_000)
      throw new Error('Invalid audio payload. Provide up to 31 seconds of mono 16 kHz PCM.');
    const samples = new Float32Array(audio.length / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = audio.readInt16LE(i * 2) / 32768;
    let rms = 0;
    for (let i = 0; i < samples.length; i++) rms += samples[i] * samples[i];
    if (samples.length < 1600 || Math.sqrt(rms / samples.length) < 0.002)
      throw new Error('Audio is too short or contains no usable microphone signal.');
    const modelPath = this.modelPath(model);
    const modelStat = await stat(modelPath).catch(() => null);
    if (
      !modelStat?.isFile() ||
      modelStat.size < 20_000_000 ||
      modelStat.size > catalog[model].bytes * 1.2
    )
      throw new Error(
        `Whisper model “${model}” is missing or invalid. Download it in Ask Focus voice settings.`,
      );
    if (this.transcribing) throw new Error('A Whisper transcription is already in progress.');
    this.transcribing = true;

    this.setState({
      status: 'loading',
      model,
      downloaded: modelStat.size,
      total: modelStat.size,
      error: null,
    });
    try {
      if (this.currentModel !== model || !this.context) {
        await this.context?.release().catch(() => {});
        this.context = null;
        this.currentModel = null;
        const whisper = await this.library();
        this.context = await whisper.initWhisper({
          filePath: modelPath,
          useGpu: false,
          maxModelBytes: catalog[model].bytes * 2,
        });
        this.currentModel = model;
      }
      if (this.disposed || !this.context)
        throw new Error('Whisper was stopped before loading completed.');
      this.setState({
        status: 'ready',
        model,
        downloaded: modelStat.size,
        total: modelStat.size,
        error: null,
      });
      const task = this.context.transcribeData(samples, {
        language,
        maxThreads: Math.min(4, Math.max(1, cpus().length - 1)),
      });
      this.transcribeStop = task.stop;
      const result = await task.promise;
      if (result.isAborted) return { text: '', cancelled: true };
      const text = result.result.trim();
      this.setState({
        status: 'ready',
        model,
        downloaded: modelStat.size,
        total: modelStat.size,
        error: null,
      });
      return { text, cancelled: false };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Whisper failed to load or transcribe this audio.';
      this.setState({
        status: 'error',
        model,
        downloaded: modelStat.size,
        total: modelStat.size,
        error: message,
      });
      throw new Error(message);
    } finally {
      this.transcribeStop = null;
      this.transcribing = false;
    }
  }

  async stop() {
    const stop = this.transcribeStop;
    this.transcribeStop = null;
    await stop?.();
  }
  async dispose() {
    this.disposed = true;
    this.cancelDownload();
    await this.stop().catch(() => {});
    await this.context?.release().catch(() => {});
    this.context = null;
    this.currentModel = null;
  }
}
