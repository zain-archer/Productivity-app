import { Voice } from '../src/main/voice';
import type { voiceCommands } from '../src/shared/voice';
import { Assistant } from '../src/main/assistant';
import express from 'express';
import path from 'node:path';
import { Store } from '../src/main/database';
import { errorMessage } from '../src/shared/errors';
import { Service } from '../src/main/service';
import { commands, type Command } from '../src/shared/domain';
const store = await Store.open(
  path.resolve(process.env.FOCUS365_DATA_DIR || '.preview-data', 'focus365.sqlite'),
  path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
);
const service = new Service(store);
// Test transport is confined to this unbundled development adapter, never Electron.
const transport: typeof fetch =
  process.env.FOCUS365_TEST_OLLAMA === '1'
    ? (url, options) => fetch(String(url).replace('127.0.0.1:11434', '127.0.0.1:11535'), options)
    : fetch;
const assistant = new Assistant(service.notebook, transport);
const voice = new Voice(
  store,
  path.resolve(process.env.FOCUS365_DATA_DIR || '.preview-data', 'speech-models'),
  'not-supported-in-preview',
  path.resolve('scripts/speech-worker.mjs'),
  path.resolve('node_modules/@echogarden/espeak-ng-emscripten/espeak-ng.js'),
  fetch,
  false, // Browser preview must never act as the user's local microphone host, even on Windows.
);
service.beforeImport = () => {
  if (voice.status().busy) throw new Error('Stop voice first');
  if (assistant.isBusy()) throw new Error('Stop the assistant first');
};
const clients = new Set<express.Response>();
assistant.onEvent = (event) => {
  for (const client of clients) client.write(`data: ${JSON.stringify(event)}\n\n`);
};
const app = express();
app.use(express.json({ limit: '4mb' }));
app.get('/api/chat-events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  clients.add(res);
  res.write(': connected\n\n');
  req.on('close', () => clients.delete(res));
});
app.post('/api/request', async (req, res) => {
  try {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) {
      res.status(403).json({ error: 'Origin rejected' });
      return;
    }
    const command = req.body.command as Command;
    if (!Object.hasOwn(commands, command)) throw new Error('Unknown command');
    if (
      command.startsWith('data.') ||
      ['chat.install', 'wallpaper.apply', 'wallpaper.restore', 'wallpaper.generate'].includes(
        command,
      )
    )
      throw new Error(
        'This operation uses native file dialogs or Windows integration. Open the installed desktop application to continue.',
      );
    if (command === 'voice.microphone')
      throw new Error('Use the installed desktop app for private microphone input.');
    const result = command.startsWith('voice.')
      ? await voice.execute(command as keyof typeof voiceCommands, req.body.input ?? {})
      : command.startsWith('chat.')
        ? await assistant.execute(command, req.body.input ?? {})
        : await service.execute(command, req.body.input ?? {});
    res.json({ result });
  } catch (e) {
    res.status(400).json({ error: errorMessage(e) });
  }
});
const timer = setInterval(() => {
  try {
    service.tick();
  } catch (e) {
    console.error(e);
  }
}, 1000);
app.listen(Number(process.env.FOCUS365_API_PORT || 4318), '0.0.0.0', () =>
  console.log('Local preview data service ready'),
);
process.on('SIGTERM', async () => {
  clearInterval(timer);
  await voice.shutdown();
  assistant.shutdown();
  store.close();
  process.exit(0);
});
