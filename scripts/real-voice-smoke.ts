/** Actual local ASR/TTS check. Explicitly downloads Base weights when executed. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/main/database';
import { Voice } from '../src/main/voice';
const binary = process.env.FOCUS365_WHISPER,
  sample = process.env.FOCUS365_VOICE_SAMPLE;
if (!binary || !sample)
  throw new Error('Provide FOCUS365_WHISPER and a 16k mono PCM WAV FOCUS365_VOICE_SAMPLE.');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-real-voice-'));
const store = await Store.open(
  path.join(directory, 'db.sqlite'),
  path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
);
const voice = new Voice(
  store,
  path.join(directory, 'models'),
  binary,
  path.resolve('scripts/speech-worker.mjs'),
  path.resolve('node_modules/@echogarden/espeak-ng-emscripten/espeak-ng.js'),
  fetch,
  true,
);
try {
  await voice.execute('voice.download', { model: 'base' });
  const deadline = Date.now() + 15 * 60000;
  while (voice.status().busy) {
    if (Date.now() > deadline) throw new Error('Voice model download exceeded 15 minutes.');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!voice.status().installed.includes('base'))
    throw new Error(`Voice model was not installed: ${JSON.stringify(voice.status())}`);
  const input = fs.readFileSync(sample);
  if (input.readUInt32LE(24) !== 16000 || input.readUInt16LE(22) !== 1)
    throw new Error('Wrong sample format.');
  let offset = 12,
    pcm: Buffer | undefined;
  while (offset + 8 <= input.length) {
    const length = input.readUInt32LE(offset + 4);
    if (input.toString('ascii', offset, offset + 4) === 'data') {
      pcm = input.subarray(offset + 8, offset + 8 + length);
      break;
    }
    offset += 8 + length + (length % 2);
  }
  if (!pcm) throw new Error('No WAV audio data.');
  const started = Date.now();
  const recognized = (await voice.execute('voice.transcribe', {
    pcm: pcm.toString('base64'),
    language: 'en',
  })) as { text: string };
  if (!/country/i.test(recognized.text))
    throw new Error(`Real English speech was not recognized: ${recognized.text}`);
  const timings = { recognitionMs: Date.now() - started };
  const speech: Record<string, number> = {};
  for (const [language, text] of [
    ['en', 'Ask not what your country can do for you.'],
    ['ur', 'آج ہم ایک نئی بات سیکھیں گے۔'],
  ] as const) {
    const result = (await voice.execute('voice.speak', { text, language })) as { wav: string };
    const audio = Buffer.from(result.wav, 'base64');
    if (audio.toString('ascii', 0, 4) !== 'RIFF' || audio.length < 10000)
      throw new Error(`No real ${language} audio generated`);
    speech[language] = audio.length;
  }
  const report = {
    recognizer: 'whisper.cpp v1.8.2, CPU-only Base multilingual, 4 threads',
    recognized: recognized.text,
    ...timings,
    synthesizer: 'eSpeak-NG local standalone adapter',
    speechBytes: speech,
    note: 'English sample recognition and Urdu/English audio generation tested; not a benchmark or a guarantee of Urdu/mixed-speech accuracy.',
  };
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/real-voice-smoke.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(
    '::error::' +
      (error instanceof Error ? error.message : String(error))
        .replaceAll('%', '%25')
        .replaceAll('\r', '%0D')
        .replaceAll('\n', '%0A'),
  );
  throw error;
} finally {
  await voice.shutdown();
  store.close();
  fs.rmSync(directory, { recursive: true, force: true });
}
