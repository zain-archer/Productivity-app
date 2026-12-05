import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../src/main/database';
import { Service } from '../src/main/service';
import { Assistant, modelMessages } from '../src/main/assistant';
import {
  defaultAssistantSettings,
  assistantSettingsSchema,
  type ChatEvent,
  type ChatMessage,
} from '../src/shared/assistant';
let dir: string, store: Store, service: Service, assistant: Assistant;
const response = (frames: unknown[]) =>
  new Response(frames.map((f) => JSON.stringify(f)).join('\n') + '\n');
async function settled() {
  await vi.waitFor(() => expect(assistant.active).toBeNull(), { timeout: 4000 });
}
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-ai-'));
  store = await Store.open(
    path.join(dir, 'db.sqlite'),
    path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
  );
  service = new Service(store);
});
afterEach(() => {
  assistant?.shutdown();
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
describe('strictly local assistant transport', () => {
  it('streams a protocol response, saves history, and only sends to loopback with CPU-only options', async () => {
    const calls: {
      url: string;
      body: Record<string, unknown>;
      redirect: RequestRedirect | undefined;
    }[] = [];
    assistant = new Assistant(service.notebook, async (url, options) => {
      calls.push({
        url: String(url),
        body: JSON.parse(options?.body as string),
        redirect: options?.redirect,
      });
      return response([
        { message: { content: 'A small ' }, done: false },
        { message: { content: 'step.' }, done: false },
        { done: true },
      ]);
    });
    const events: ChatEvent[] = [];
    assistant.onEvent = (e) => events.push(e);
    const result = (await assistant.execute('chat.send', {
      conversationId: null,
      content: 'Help me focus',
      noteId: null,
    })) as { conversation: { id: string } };
    await settled();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://127.0.0.1:11434/api/chat');
    expect(calls[0].redirect).toBe('error');
    expect(calls[0].body.options).toMatchObject({
      num_gpu: 0,
      num_thread: 4,
      num_ctx: 2048,
      num_predict: 256,
    });
    expect(service.notebook.messages(result.conversation.id)[1]).toMatchObject({
      status: 'complete',
      content: 'A small step.',
    });
    expect(events.some((e) => e.type === 'message')).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'activity', active: null });
  });
  it('retries only the latest reply without duplicating the user prompt', async () => {
    let attempt = 0;
    assistant = new Assistant(service.notebook, async () =>
      response([
        {
          message: { content: ++attempt === 1 ? 'First answer.' : 'A different answer.' },
          done: true,
        },
      ]),
    );
    const result = (await assistant.execute('chat.send', {
      conversationId: null,
      content: 'اردو میں جواب دیں',
      noteId: null,
    })) as { conversation: { id: string } };
    await settled();
    const original = service.notebook.messages(result.conversation.id);
    await assistant.execute('chat.retry', { id: original[1].id });
    await settled();
    const retried = service.notebook.messages(result.conversation.id);
    expect(retried).toHaveLength(2);
    expect(retried[1].id).toBe(original[1].id);
    expect(retried[1].content).toBe('A different answer.');
    await assistant.execute('chat.send', {
      conversationId: result.conversation.id,
      content: 'Explain more',
      noteId: null,
    });
    await settled();
    await expect(assistant.execute('chat.retry', { id: original[1].id })).rejects.toThrow('latest');
  });
  it('parses pretty JSON model lists and excludes cloud or unapproved models', async () => {
    assistant = new Assistant(
      service.notebook,
      async () =>
        new Response(
          JSON.stringify(
            {
              models: [
                { name: 'qwen2.5:1.5b' },
                { name: 'big-model:cloud' },
                { name: 'llama3.2:1b', remote_host: 'https://cloud.example' },
                { name: 'unknown-model:latest' },
              ],
            },
            null,
            2,
          ),
        ),
    );
    const status = await assistant.status();
    expect(status.available).toBe(true);
    expect(status.installedModels).toEqual(['qwen2.5:1.5b']);
    expect(
      assistantSettingsSchema.safeParse({ ...defaultAssistantSettings, model: 'something:cloud' })
        .success,
    ).toBe(false);
  });
  it('reports an unavailable runtime without making a cloud fallback request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('Offline'));
    assistant = new Assistant(service.notebook, fetch);
    expect((await assistant.status()).available).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toBe('http://127.0.0.1:11434/api/tags');
    await assistant.execute('chat.send', { conversationId: null, content: 'Hi', noteId: null });
    await settled();
    expect(service.notebook.conversations()).toHaveLength(1);
    expect(service.notebook.messages(service.notebook.conversations()[0].id)[1]).toMatchObject({
      status: 'error',
      content: '',
    });
  });
  it('prevents duplicate generation and safely cancels an in-flight request', async () => {
    assistant = new Assistant(
      service.notebook,
      async (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        }),
    );
    await assistant.execute('chat.send', {
      conversationId: null,
      content: 'One request',
      noteId: null,
    });
    await expect(
      assistant.execute('chat.send', { conversationId: null, content: 'Another', noteId: null }),
    ).rejects.toThrow('current reply');
    await expect(
      assistant.execute('chat.delete', { id: assistant.active!.conversationId }),
    ).rejects.toThrow('Stop');
    await assistant.execute('chat.stop');
    await settled();
    expect(service.notebook.messages(service.notebook.conversations()[0].id)[1].status).toBe(
      'cancelled',
    );
  });
  it('keeps partial output and records protocol/disconnection errors', async () => {
    assistant = new Assistant(service.notebook, async () =>
      response([{ message: { content: 'Partial text' }, done: false }]),
    );
    await assistant.execute('chat.send', {
      conversationId: null,
      content: 'Question',
      noteId: null,
    });
    await settled();
    const message = service.notebook.messages(service.notebook.conversations()[0].id)[1];
    expect(message.status).toBe('error');
    expect(message.content).toBe('Partial text');
    expect(message.error).toContain('disconnected');
  });
  it('handles missing models and malformed responses without fake answers', async () => {
    assistant = new Assistant(
      service.notebook,
      async () => new Response('missing', { status: 404 }),
    );
    await assistant.execute('chat.send', { conversationId: null, content: 'Hello', noteId: null });
    await settled();
    let messages = service.notebook.messages(service.notebook.conversations()[0].id);
    expect(messages[1].error).toContain('not installed');
    assistant.shutdown();
    assistant = new Assistant(service.notebook, async () => new Response('bad json\n'));
    await assistant.execute('chat.send', {
      conversationId: messages[0].conversationId,
      content: 'Try again',
      noteId: null,
    });
    await settled();
    messages = service.notebook.messages(messages[0].conversationId);
    expect(messages.at(-1)?.status).toBe('error');
    expect(messages.at(-1)?.content).toBe('');
  });
  it('streams model download progress, recognizes success, and rejects unsupported models', async () => {
    assistant = new Assistant(service.notebook, async (url, options) => {
      expect(String(url)).toBe('http://127.0.0.1:11434/api/pull');
      expect(JSON.parse(options?.body as string)).toEqual({ model: 'qwen2.5:1.5b', stream: true });
      return response([
        { status: 'downloading', completed: 50, total: 100 },
        { status: 'success' },
      ]);
    });
    const events: ChatEvent[] = [];
    assistant.onEvent = (e) => events.push(e);
    await assistant.execute('chat.download', { model: 'qwen2.5:1.5b' });
    await vi.waitFor(() => expect(assistant.isBusy()).toBe(false));
    expect(events).toContainEqual({
      type: 'download',
      progress: { model: 'qwen2.5:1.5b', status: 'success', completed: 0, total: 0, error: null },
    });
    await expect(
      assistant.execute('chat.download', { model: 'not-approved:cloud' }),
    ).rejects.toThrow();
  });
  it('persists an interrupted partial reply during safe shutdown', async () => {
    assistant = new Assistant(
      service.notebook,
      async (_url, options) =>
        new Promise((_resolve, reject) =>
          options?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        ),
    );
    await assistant.execute('chat.send', { conversationId: null, content: 'Hello', noteId: null });
    const id = assistant.active!.conversationId;
    assistant.shutdown();
    expect(service.notebook.messages(id)[1].status).toBe('interrupted');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
describe('bounded model context', () => {
  it('does not include unattached notes and keeps the full history separate from model context', () => {
    const messages: ChatMessage[] = Array.from({ length: 80 }, (_, i) => ({
      id: crypto.randomUUID(),
      conversationId: crypto.randomUUID(),
      role: i % 2 ? 'assistant' : 'user',
      content: `Turn ${i} ` + 'word '.repeat(100),
      status: 'complete',
      error: null,
      noteTitle: null,
      noteContent: null,
      createdAt: i,
    }));
    const before = JSON.stringify(messages);
    const result = modelMessages(messages, defaultAssistantSettings);
    expect(result[0].role).toBe('system');
    expect(result.length).toBeLessThanOrEqual(13);
    expect(result.at(-1)?.content).toContain('Turn 79');
    expect(JSON.stringify(messages)).toBe(before);
    expect(result.map((m) => m.content).join('').length).toBeLessThan(5000);
  });
});
