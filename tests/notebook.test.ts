import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../src/main/database';
import { Service } from '../src/main/service';
import { defaultAssistantSettings, type Note } from '../src/shared/assistant';
let dir: string, store: Store, service: Service;
const wasm = path.resolve('node_modules/sql.js/dist/sql-wasm.wasm');
const note = (overrides: Partial<Note> = {}) => ({
  id: crypto.randomUUID(),
  title: 'A thought worth keeping',
  content: 'Read deliberately. Take a small step.',
  pinned: false,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-notes-'));
  store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
  service = new Service(store);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
describe('persistent notes', () => {
  it('creates, edits, pins, and deletes with main-owned timestamps', async () => {
    const initial = note();
    const saved = (await service.execute('note.save', {
      ...initial,
      expectedUpdatedAt: null,
    })) as Note;
    expect(saved.createdAt).toBeGreaterThan(initial.createdAt);
    expect(service.state().notes[0].content).toBe(initial.content);
    const updated = (await service.execute('note.save', {
      ...saved,
      title: 'A better thought',
      pinned: true,
      expectedUpdatedAt: saved.updatedAt,
    })) as Note;
    expect(updated.updatedAt).toBeGreaterThan(saved.updatedAt);
    expect(service.state().notes[0].pinned).toBe(true);
    await service.execute('note.delete', { id: initial.id });
    expect(service.state().notes).toHaveLength(0);
  });
  it('rejects empty titles, oversized content and stale/deleted-note writes', async () => {
    await expect(
      service.execute('note.save', { ...note(), title: ' ', expectedUpdatedAt: null }),
    ).rejects.toThrow();
    await expect(
      service.execute('note.save', {
        ...note(),
        content: 'x'.repeat(100001),
        expectedUpdatedAt: null,
      }),
    ).rejects.toThrow();
    const n = (await service.execute('note.save', { ...note(), expectedUpdatedAt: null })) as Note;
    await expect(
      service.execute('note.save', { ...n, title: 'Stale edit', expectedUpdatedAt: null }),
    ).rejects.toThrow('changed elsewhere');
    await service.execute('note.delete', { id: n.id });
    await expect(
      service.execute('note.save', { ...n, expectedUpdatedAt: n.updatedAt }),
    ).rejects.toThrow('deleted elsewhere');
  });
  it('persists notes, chat history, and assistant settings across a complete store reopen', async () => {
    const n = (await service.execute('note.save', { ...note(), expectedUpdatedAt: null })) as Note;
    const chat = service.notebook.begin({
      conversationId: null,
      content: 'Help with my note',
      noteId: n.id,
    });
    service.notebook.updateMessage({
      ...chat.assistant,
      content: 'Start small.',
      status: 'complete',
    });
    service.notebook.saveSettings({ ...defaultAssistantSettings, threads: 2 });
    store.close();
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    service = new Service(store);
    expect(service.state().notes[0].id).toBe(n.id);
    expect(service.notebook.messages(chat.conversation.id)[0].noteContent).toBe(n.content);
    expect(service.notebook.messages(chat.conversation.id)[1].content).toBe('Start small.');
    expect(service.notebook.settings().threads).toBe(2);
  });
  it('marks interrupted replies safely after restart and cascades only deleted conversation messages', () => {
    const chat = service.notebook.begin({
      conversationId: null,
      content: 'A question',
      noteId: null,
    });
    const recovered = new Service(store);
    expect(recovered.notebook.messages(chat.conversation.id)[1].status).toBe('interrupted');
    recovered.notebook.deleteConversation(chat.conversation.id);
    expect(recovered.notebook.conversations()).toHaveLength(0);
    expect(store.rows('SELECT * FROM chat_messages')).toHaveLength(0);
  });
  it('requires an explicit note attachment and snapshots only a bounded excerpt', async () => {
    const n = (await service.execute('note.save', {
      ...note({ content: 'a'.repeat(9000) }),
      expectedUpdatedAt: null,
    })) as Note;
    const without = service.notebook.begin({ conversationId: null, content: 'Hi', noteId: null });
    expect(without.user.noteContent).toBeNull();
    const withNote = service.notebook.begin({
      conversationId: null,
      content: 'Summarize',
      noteId: n.id,
    });
    expect(withNote.user.noteContent).toHaveLength(6000);
    service.notebook.deleteNote(n.id);
    expect(service.notebook.messages(withNote.conversation.id)[0].noteContent).toHaveLength(6000);
    expect(() =>
      service.notebook.begin({ conversationId: null, content: 'Hello', noteId: n.id }),
    ).toThrow('no longer exists');
  });
});
describe('schema upgrades and portable data', () => {
  it('migrates an existing v1 database without losing original productivity data', async () => {
    store.transaction(() => {
      store.run("INSERT INTO metadata(key,value) VALUES('migrationProof','\"keep me\"')");
      store.run(
        'DROP TABLE chat_messages;DROP TABLE conversations;DROP TABLE notes;PRAGMA user_version=1;',
      );
    });
    store.close();
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    expect(store.rows<{ user_version: number }>('PRAGMA user_version')[0].user_version).toBe(2);
    expect(store.get('metadata', 'migrationProof', '')).toBe('keep me');
    expect(store.rows('SELECT * FROM notes')).toEqual([]);
    store.close();
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    expect(store.get('metadata', 'migrationProof', '')).toBe('keep me');
  });
  it('roundtrips notes, note attachments and conversations in JSON v2', async () => {
    const n = (await service.execute('note.save', { ...note(), expectedUpdatedAt: null })) as Note;
    const chat = service.notebook.begin({
      conversationId: null,
      content: 'Think with me',
      noteId: n.id,
    });
    service.notebook.updateMessage({
      ...chat.assistant,
      content: 'Of course.',
      status: 'complete',
    });
    const exported = service.exportData();
    expect(exported.version).toBe(2);
    service.importData(exported);
    expect(service.state().notes[0].id).toBe(n.id);
    expect(service.notebook.messages(chat.conversation.id)).toHaveLength(2);
  });
  it('imports legacy v1 exports with empty notes and validates all chat relationships atomically', async () => {
    const n = (await service.execute('note.save', { ...note(), expectedUpdatedAt: null })) as Note;
    const chat = service.notebook.begin({
      conversationId: null,
      content: 'Question',
      noteId: null,
    });
    const exported = service.exportData();
    expect(() =>
      service.importData({ ...exported, notes: [], conversations: [], messages: [chat.user] }),
    ).toThrow();
    expect(service.state().notes[0].id).toBe(n.id);
    const legacy: Record<string, unknown> = { ...exported };
    for (const key of ['notes', 'conversations', 'messages', 'assistantSettings'])
      delete legacy[key];
    service.importData({ ...legacy, version: 1 });
    expect(service.state().notes).toHaveLength(0);
    expect(service.notebook.conversations()).toHaveLength(0);
  });
  it('blocks imports while a local operation is active', () => {
    service.beforeImport = () => {
      throw new Error('Stop the assistant first');
    };
    expect(() => service.importData(service.exportData())).toThrow('Stop the assistant first');
  });
});
