import { SpeechGate, assertActive, aborted } from './voice-session';
export function downsample(samples: Float32Array, rate: number): Int16Array {
  const length = Math.floor((samples.length * 16000) / rate),
    out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor((i * rate) / 16000),
      end = Math.max(start + 1, Math.floor(((i + 1) * rate) / 16000));
    let sum = 0;
    for (let j = start; j < end && j < samples.length; j++) sum += samples[j];
    out[i] = Math.round(Math.max(-1, Math.min(1, sum / (end - start))) * 32767);
  }
  return out;
}
export function pcmBase64(samples: Float32Array, rate: number) {
  const pcm = downsample(samples, rate),
    bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
export function listenTurn(
  stream: MediaStream,
  context: AudioContext,
  signal: AbortSignal,
  level: (value: number) => void,
  setFinish: (finish: (() => void) | null) => void,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    assertActive(signal);
    stream.getAudioTracks().forEach((track) => (track.enabled = true));
    const source = context.createMediaStreamSource(stream),
      processor = context.createScriptProcessor(2048, 1, 1),
      mute = context.createGain(),
      gate = new SpeechGate();
    mute.gain.value = 0;
    source.connect(processor);
    processor.connect(mute);
    mute.connect(context.destination);
    const chunks: Float32Array[] = [];
    let length = 0,
      finished = false;
    const started = performance.now();
    const clean = () => {
      clearTimeout(timeout);
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      mute.disconnect();
      stream.getAudioTracks().forEach((track) => (track.enabled = false));
      signal.removeEventListener('abort', cancel);
      setFinish(null);
      level(0);
    };
    const finish = (hasSpeech: boolean) => {
      if (finished) return;
      finished = true;
      clean();
      if (!hasSpeech) {
        resolve(null);
        return;
      }
      const all = new Float32Array(Math.min(length, context.sampleRate * 30));
      let offset = 0;
      for (const chunk of chunks) {
        const part = chunk.subarray(0, all.length - offset);
        all.set(part, offset);
        offset += part.length;
        if (offset === all.length) break;
      }
      resolve(pcmBase64(all, context.sampleRate));
    };
    const cancel = () => {
      if (finished) return;
      finished = true;
      clean();
      reject(aborted());
    };
    const timeout = setTimeout(() => finish(false), 31000);
    signal.addEventListener('abort', cancel, { once: true });
    setFinish(() => finish(length / context.sampleRate >= 0.25));
    processor.onaudioprocess = (event) => {
      if (finished) return;
      const samples = event.inputBuffer.getChannelData(0).slice();
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const rms = Math.sqrt(sum / samples.length);
      level(Math.min(1, rms * 8));
      chunks.push(samples);
      length += samples.length;
      const action = gate.feed(
        rms,
        performance.now() - started,
        (samples.length / context.sampleRate) * 1000,
      );
      if (action === 'send') finish(true);
      else if (action === 'empty') finish(false);
    };
  });
}
export function playVoice(wav: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    assertActive(signal);
    const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)),
      url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })),
      player = new Audio(url);
    let finished = false;
    const clean = () => {
      player.pause();
      player.onended = null;
      player.onerror = null;
      URL.revokeObjectURL(url);
      signal.removeEventListener('abort', cancel);
    };
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      clean();
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => finish(aborted());
    signal.addEventListener('abort', cancel, { once: true });
    player.onended = () => finish();
    player.onerror = () => finish(new Error('Speech playback failed. Check your output device.'));
    void player
      .play()
      .catch((error) => finish(error instanceof Error ? error : new Error('Cannot play speech.')));
  });
}
