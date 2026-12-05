// SPDX-License-Identifier: GPL-3.0-or-later
// Standalone local eSpeak-NG adapter. Its only interface is text in / PCM WAV out.
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
try {
  const create = (await import(pathToFileURL(workerData.engine).href)).default;
  const module = await create();
  const speaker = new module.eSpeakNGWorker();
  speaker.set_rate(165);
  const chunks = [];
  let size = 0;
  for (const part of workerData.segments) {
    speaker.set_voice('', part.language);
    speaker.synthesize(part.text, (audio) => {
      size += audio.length;
      if (size > 22050 * 300) throw new Error('Spoken reply exceeded five minutes');
      chunks.push(
        Buffer.from(audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength)),
      );
      return false;
    });
  }
  const pcm = Buffer.concat(chunks),
    wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF');
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(speaker.samplerate, 24);
  wav.writeUInt32LE(speaker.samplerate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  parentPort.postMessage({ wav: wav.toString('base64') });
} catch (error) {
  parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
}
