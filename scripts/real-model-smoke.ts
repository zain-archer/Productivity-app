/** Real inference check, separate from protocol fixtures. Downloads weights ONLY when explicitly run. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/main/database';
import { Service } from '../src/main/service';
import { Assistant } from '../src/main/assistant';
const executable = process.env.FOCUS365_OLLAMA_EXECUTABLE;
if (!executable)
  throw new Error(
    'Set FOCUS365_OLLAMA_EXECUTABLE to an installed Ollama binary before running the real-model check.',
  );
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-real-model-'));
const log = fs.openSync(path.join(dir, 'ollama.log'), 'w');
const runtime = spawn(executable, ['serve'], {
  stdio: ['ignore', log, log],
  env: {
    ...process.env,
    OLLAMA_HOST: '127.0.0.1:11434',
    OLLAMA_MODELS: process.env.FOCUS365_OLLAMA_MODELS || path.join(dir, 'models'),
    OLLAMA_NO_CLOUD: '1',
    CUDA_VISIBLE_DEVICES: '-1',
  },
});
let store: Store | undefined, assistant: Assistant | undefined;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  store = await Store.open(
    path.join(dir, 'db.sqlite'),
    path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
  );
  const service = new Service(store);
  assistant = new Assistant(service.notebook);
  const startupDeadline = Date.now() + 30000;
  while (!(await assistant.status()).available) {
    if (runtime.exitCode !== null)
      throw new Error(
        `Ollama exited early: ${fs.readFileSync(path.join(dir, 'ollama.log'), 'utf8')}`,
      );
    if (Date.now() > startupDeadline) throw new Error('Ollama did not become available');
    await pause(500);
  }
  await assistant.execute('chat.download', { model: 'qwen2.5:1.5b' });
  const downloadDeadline = Date.now() + 15 * 60000;
  while (assistant.isBusy()) {
    if (Date.now() > downloadDeadline) throw new Error('Real model download exceeded 15 minutes');
    await pause(1500);
  }
  const status = await assistant.status();
  if (status.download?.status !== 'success' || !status.installedModels.includes('qwen2.5:1.5b'))
    throw new Error(`Model was not installed: ${JSON.stringify(status)}`);
  const start = Date.now();
  const result = (await assistant.execute('chat.send', {
    conversationId: null,
    content:
      'Give one short practical suggestion for staying focused while reading. Answer in one sentence.',
    noteId: null,
  })) as { conversation: { id: string } };
  const generationDeadline = Date.now() + 180000;
  while (assistant.active) {
    if (Date.now() > generationDeadline)
      throw new Error('Real CPU inference exceeded three minutes');
    await pause(250);
  }
  const reply = service.notebook
    .messages(result.conversation.id)
    .find((m) => m.role === 'assistant');
  if (reply?.status !== 'complete' || reply.content.trim().length < 10)
    throw new Error(`Real inference failed: ${JSON.stringify(reply)}`);
  const report = {
    runtime: 'Ollama v0.40.21',
    model: status.settings.model,
    cpuOnly: true,
    threads: status.settings.threads,
    contextTokens: status.settings.contextTokens,
    responseTokens: status.settings.responseTokens,
    elapsedMs: Date.now() - start,
    reply: reply.content,
    transport: 'Application Assistant controller, actual local Ollama HTTP API',
    note: 'CI CPU timing is not a benchmark for the user’s laptop.',
  };
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/real-model-smoke.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  assistant?.shutdown();
  store?.close();
  runtime.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => runtime.once('exit', () => resolve())),
    pause(5000),
  ]);
  if (runtime.exitCode === null) runtime.kill('SIGKILL');
  fs.closeSync(log);
  // Keep failure diagnostics as a test artifact; no models/database are added to Git.
  if (fs.existsSync(path.join(dir, 'ollama.log'))) {
    fs.mkdirSync('test-results', { recursive: true });
    fs.copyFileSync(path.join(dir, 'ollama.log'), 'test-results/ollama.log');
  }
}
