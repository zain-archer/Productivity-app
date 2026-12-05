import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { Store } from './database';
import {
  voiceCommands,
  voiceSettingsSchema,
  defaultVoiceSettings,
  recognitionModels,
  speechSegments,
  type VoiceStatus,
} from '../shared/voice';
export function pcmWav(pcm: Buffer): Buffer {
  if (pcm.length < 6400 || pcm.length > 1920000 || pcm.length % 2)
    throw new Error('Record between 0.2 and 60 seconds of mono audio.');
  let energy = 0;
  for (let i = 0; i < pcm.length; i += 2) energy += (pcm.readInt16LE(i) / 32768) ** 2;
  if (Math.sqrt(energy / (pcm.length / 2)) < 0.001)
    throw new Error('The recording is silent. Check your microphone and try again.');
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF');
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
}
export class Voice {
  private controller: AbortController | null = null;
  private cancelJob: (() => void) | null = null;
  private disposed = false;
  private pending = new Set<Promise<unknown>>();
  private track<T>(task: Promise<T>): Promise<T> {
    this.pending.add(task);
    void task.then(
      () => this.pending.delete(task),
      () => this.pending.delete(task),
    );
    return task;
  }
  private activity: VoiceStatus['busy'] = null;
  private completed = 0;
  private total = 0;
  private error: string | null = null;
  constructor(
    private store: Store,
    private directory: string,
    private binary: string,
    private workerPath: string,
    private engine: string,
    private transport: typeof fetch = fetch,
    private supported = process.platform === 'win32',
  ) {
    fs.mkdirSync(directory, { recursive: true });
    for (const model of Object.values(recognitionModels)) {
      const partial = path.join(directory, model.file + '.partial');
      if (fs.existsSync(partial)) fs.unlinkSync(partial);
    }
  }
  status(): VoiceStatus {
    return {
      supported: this.supported,
      engineReady: fs.existsSync(this.binary),
      installed: (Object.keys(recognitionModels) as ('base' | 'small')[]).filter((key) =>
        fs.existsSync(path.join(this.directory, recognitionModels[key].file)),
      ),
      busy: this.activity,
      completed: this.completed,
      total: this.total,
      error: this.error,
      settings: voiceSettingsSchema.parse(
        this.store.get('preferences', 'voice', defaultVoiceSettings),
      ),
    };
  }
  async execute(command: keyof typeof voiceCommands, input: unknown = {}): Promise<unknown> {
    const value = voiceCommands[command].parse(input);
    if (command === 'voice.status') return this.status();
    if (command === 'voice.settings') {
      const settings = voiceSettingsSchema.parse(value);
      if (this.activity) throw new Error('Finish or cancel the current voice operation first.');
      this.store.transaction(() => this.store.put('preferences', 'voice', settings));
      return settings;
    }
    if (command === 'voice.cancel') {
      this.controller?.abort();
      this.cancelJob?.();
      return this.status();
    }
    if (this.disposed) throw new Error('Voice is shutting down.');
    if (this.activity) throw new Error('Finish or cancel the current voice operation first.');
    if (command === 'voice.download') {
      if (!this.supported)
        throw new Error('Voice recognition setup is available in the Windows desktop app.');
      this.activity = 'download';
      this.error = null;
      this.completed = 0;
      this.total = 0;
      const controller = new AbortController();
      this.controller = controller;
      void this.track(this.download((value as { model: 'base' | 'small' }).model, controller))
        .catch((e) => {
          this.error = e instanceof Error ? e.message : 'Download failed';
        })
        .finally(() => {
          this.activity = null;
          this.controller = null;
        });
      return this.status();
    }
    this.activity = command === 'voice.speak' ? 'speak' : 'transcribe';
    this.error = null;
    try {
      if (command === 'voice.speak') {
        const v = voiceCommands['voice.speak'].parse(value);
        const segments = speechSegments(v.text, v.language);
        if (!segments.length || !segments.some((s) => s.text.trim()))
          throw new Error('This reply has no speakable text.');
        return await this.track(this.synthesize(segments));
      }
      if (!this.supported || !fs.existsSync(this.binary))
        throw new Error('Open the installed Windows desktop app to use voice recognition.');
      const v = voiceCommands['voice.transcribe'].parse(value);
      return await this.track(this.transcribe(Buffer.from(v.pcm, 'base64'), v.language));
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Voice operation failed';
      throw e;
    } finally {
      this.activity = null;
      this.cancelJob = null;
    }
  }
  private async download(key: 'base' | 'small', controller: AbortController) {
    const model = recognitionModels[key],
      file = path.join(this.directory, model.file),
      partial = file + '.partial';
    const timeout = setTimeout(
      () => controller.abort(new Error('Speech model download timed out. Try again.')),
      30 * 60000,
    );
    let fd: number | undefined;
    try {
      let url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${model.file}`;
      let response: Response | undefined;
      for (let redirects = 0; redirects < 8; redirects++) {
        const parsed = new URL(url);
        if (
          parsed.protocol !== 'https:' ||
          !(
            parsed.hostname === 'huggingface.co' ||
            parsed.hostname.endsWith('.huggingface.co') ||
            parsed.hostname.endsWith('.hf.co')
          )
        )
          throw new Error('Speech model download redirected to an unapproved host.');
        response = await this.transport(url, { signal: controller.signal, redirect: 'manual' });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location) throw new Error('Invalid model redirect.');
          url = new URL(location, url).href;
          continue;
        }
        break;
      }
      if (!response?.ok || !response.body)
        throw new Error(`Could not download speech model (${response?.status ?? 'no response'}).`);
      this.total = Number(response.headers.get('content-length')) || 0;
      if (this.total > model.maxBytes) throw new Error('Speech model exceeds the download limit.');
      fd = fs.openSync(partial, 'w', 0o600);
      const hash = createHash('sha1'),
        reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          this.completed += value.byteLength;
          if (this.completed > model.maxBytes)
            throw new Error('Speech model exceeds the download limit.');
          hash.update(value);
          fs.writeSync(fd, value);
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      if (hash.digest('hex') !== model.sha1)
        throw new Error('Speech model checksum mismatch. The incomplete download was removed.');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(partial, file);
    } catch (e) {
      if (controller.signal.aborted)
        throw new Error(
          controller.signal.reason instanceof Error &&
            controller.signal.reason.name !== 'AbortError'
            ? controller.signal.reason.message
            : 'Download cancelled.',
        );
      throw e;
    } finally {
      clearTimeout(timeout);
      if (fd !== undefined) fs.closeSync(fd);
      if (fs.existsSync(partial)) fs.unlinkSync(partial);
    }
  }
  private async transcribe(pcm: Buffer, language: 'auto' | 'en' | 'ur') {
    const model = this.status().settings.model,
      modelFile = path.join(this.directory, recognitionModels[model].file);
    if (!fs.existsSync(modelFile))
      throw new Error('Download a speech recognition model in Voice settings first.');
    const wav = pcmWav(pcm),
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-voice-')),
      input = path.join(dir, 'recording.wav'),
      output = path.join(dir, 'transcript');
    try {
      fs.writeFileSync(input, wav, { mode: 0o600 });
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          this.binary,
          [
            '-m',
            modelFile,
            '-f',
            input,
            '-l',
            language,
            '-t',
            '4',
            '-ng',
            '-nt',
            '-otxt',
            '-of',
            output,
          ],
          { shell: false, windowsHide: true },
        );
        let stderr = '',
          settled = false;
        let failure: Error | undefined;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.cancelJob = null;
          if (error) reject(error);
          else resolve();
        };
        const timer = setTimeout(() => {
          failure = new Error('Transcription timed out. Try a shorter clip or the Base model.');
          child.kill();
        }, 180000);
        this.cancelJob = () => {
          failure = new Error('Transcription cancelled.');
          child.kill();
        };
        child.stderr.on('data', (chunk) => {
          stderr = (stderr + String(chunk)).slice(-3000);
        });
        child.on('error', (e) => finish(e));
        child.on('close', (code) =>
          finish(
            failure ??
              (code === 0
                ? undefined
                : new Error(`Local transcription failed (${code}). ${stderr.slice(-500)}`)),
          ),
        );
      });
      const text = fs.readFileSync(output + '.txt', 'utf8').trim();
      if (!text)
        throw new Error('No speech was recognized. Try again, or choose Urdu/English explicitly.');
      return { text: text.slice(0, 4000), truncated: text.length > 4000 };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  private synthesize(segments: ReturnType<typeof speechSegments>): Promise<{ wav: string }> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(this.workerPath, {
        execArgv: [],
        workerData: { engine: this.engine, segments },
      });
      let settled = false;
      const finish = (error?: Error, result?: { wav: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.cancelJob = null;
        void worker.terminate();
        if (error) reject(error);
        else resolve(result!);
      };
      const timer = setTimeout(() => finish(new Error('Speech synthesis timed out.')), 30000);
      this.cancelJob = () => finish(new Error('Speech cancelled.'));
      worker.on('message', (v: { wav?: string; error?: string }) => {
        if (v.error) finish(new Error(v.error));
        else if (v.wav && v.wav.length < 20 * 1024 * 1024) finish(undefined, { wav: v.wav });
        else finish(new Error('Invalid local speech output.'));
      });
      worker.on('error', (error) => finish(error));
      worker.on('exit', (code) => {
        if (!settled) finish(new Error(`Local speech engine stopped (${code}).`));
      });
    });
  }
  async shutdown() {
    this.disposed = true;
    this.controller?.abort();
    this.cancelJob?.();
    await Promise.allSettled([...this.pending]);
  }
}
