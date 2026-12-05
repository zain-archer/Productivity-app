import { randomUUID } from 'node:crypto';
import { Store } from './database';
import {
  assistantSettingsSchema,
  defaultAssistantSettings,
  noteSchema,
  type Note,
  type Conversation,
  type ChatMessage,
  type ChatSend,
  type AssistantSettings,
} from '../shared/assistant';
export class Notebook {
  constructor(
    public store: Store,
    private now: () => number = Date.now,
  ) {
    if (
      this.store.rows<{ id: string }>(
        "SELECT id FROM chat_messages WHERE status='streaming' LIMIT 1",
      ).length
    )
      this.store.transaction(() =>
        this.store.run(
          "UPDATE chat_messages SET status='interrupted', error='The app closed before this reply finished. You can send another message.' WHERE status='streaming'",
        ),
      );
  }
  notes(): Note[] {
    return this.store
      .rows<Note>('SELECT * FROM notes ORDER BY pinned DESC,updatedAt DESC,id')
      .map((n) => ({ ...n, pinned: Boolean(n.pinned) }));
  }
  note(id: string): Note | undefined {
    return this.notes().find((n) => n.id === id);
  }
  saveNote(input: Note & { expectedUpdatedAt: number | null }): Note {
    const value = noteSchema.parse(input),
      existing = this.note(value.id);
    if (existing && input.expectedUpdatedAt !== existing.updatedAt)
      throw new Error(
        'This note changed elsewhere. Copy your edits, then reload the saved note before trying again.',
      );
    if (!existing && input.expectedUpdatedAt !== null)
      throw new Error('This note was deleted elsewhere. Save your text as a new note instead.');
    const saved = {
      ...value,
      createdAt: existing?.createdAt ?? this.now(),
      updatedAt: Math.max(this.now(), (existing?.updatedAt ?? 0) + 1),
    };
    this.store.transaction(() => this.insertNote(saved));
    return saved;
  }
  insertNote(n: Note) {
    this.store.run(
      'INSERT INTO notes(id,title,content,pinned,createdAt,updatedAt) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,pinned=excluded.pinned,updatedAt=excluded.updatedAt',
      [n.id, n.title, n.content, Number(n.pinned), n.createdAt, n.updatedAt],
    );
  }
  deleteNote(id: string) {
    this.store.transaction(() => this.store.run('DELETE FROM notes WHERE id=?', [id]));
  }
  settings(): AssistantSettings {
    return assistantSettingsSchema.parse(
      this.store.get('preferences', 'assistant', defaultAssistantSettings),
    );
  }
  saveSettings(value: AssistantSettings) {
    this.store.transaction(() =>
      this.store.put('preferences', 'assistant', assistantSettingsSchema.parse(value)),
    );
  }
  conversations(): Conversation[] {
    return this.store.rows<Conversation>('SELECT * FROM conversations ORDER BY updatedAt DESC,id');
  }
  messages(id: string): ChatMessage[] {
    return this.store.rows<ChatMessage>(
      'SELECT * FROM chat_messages WHERE conversationId=? ORDER BY createdAt,rowid',
      [id],
    );
  }
  insertConversation(c: Conversation) {
    this.store.run('INSERT INTO conversations(id,title,createdAt,updatedAt) VALUES(?,?,?,?)', [
      c.id,
      c.title,
      c.createdAt,
      c.updatedAt,
    ]);
  }
  insertMessage(m: ChatMessage) {
    this.store.run(
      'INSERT INTO chat_messages(id,conversationId,role,content,status,error,noteTitle,noteContent,createdAt) VALUES(?,?,?,?,?,?,?,?,?)',
      [
        m.id,
        m.conversationId,
        m.role,
        m.content,
        m.status,
        m.error,
        m.noteTitle,
        m.noteContent,
        m.createdAt,
      ],
    );
  }
  begin(input: ChatSend): {
    conversation: Conversation;
    user: ChatMessage;
    assistant: ChatMessage;
  } {
    const now = this.now();
    let conversation = input.conversationId
      ? this.conversations().find((c) => c.id === input.conversationId)
      : undefined;
    if (input.conversationId && !conversation)
      throw new Error('This conversation no longer exists. Start a new chat.');
    if (conversation && this.messages(conversation.id).length >= 500)
      throw new Error('This conversation is full. Start a new chat to keep the app responsive.');
    const note = input.noteId ? this.note(input.noteId) : undefined;
    if (input.noteId && !note)
      throw new Error('The attached note no longer exists. Choose another note.');
    conversation ??= {
      id: randomUUID(),
      title: input.content.slice(0, 80),
      createdAt: now,
      updatedAt: now,
    };
    const user: ChatMessage = {
      id: randomUUID(),
      conversationId: conversation.id,
      role: 'user',
      content: input.content,
      status: 'complete',
      error: null,
      noteTitle: note?.title ?? null,
      noteContent: note?.content.slice(0, 6000) ?? null,
      createdAt: now,
    };
    const assistant: ChatMessage = {
      id: randomUUID(),
      conversationId: conversation.id,
      role: 'assistant',
      content: '',
      status: 'streaming',
      error: null,
      noteTitle: null,
      noteContent: null,
      createdAt: now + 1,
    };
    this.store.transaction(() => {
      if (!input.conversationId) this.insertConversation(conversation!);
      else
        this.store.run('UPDATE conversations SET updatedAt=? WHERE id=?', [now, conversation!.id]);
      this.insertMessage(user);
      this.insertMessage(assistant);
    });
    return { conversation, user, assistant };
  }
  retry(id: string): ChatMessage {
    const message = this.store.rows<ChatMessage>('SELECT * FROM chat_messages WHERE id=?', [id])[0];
    if (!message || message.role !== 'assistant')
      throw new Error('Choose an assistant reply to retry.');
    const history = this.messages(message.conversationId);
    if (history.at(-1)?.id !== id)
      throw new Error('Only the latest reply can be retried. Send a new follow-up instead.');
    const reset: ChatMessage = { ...message, content: '', status: 'streaming', error: null };
    this.updateMessage(reset);
    return reset;
  }
  updateMessage(m: ChatMessage) {
    this.store.transaction(() => {
      this.store.run('UPDATE chat_messages SET content=?,status=?,error=? WHERE id=?', [
        m.content,
        m.status,
        m.error,
        m.id,
      ]);
      this.store.run('UPDATE conversations SET updatedAt=? WHERE id=?', [
        this.now(),
        m.conversationId,
      ]);
    });
  }
  deleteConversation(id: string) {
    this.store.transaction(() => this.store.run('DELETE FROM conversations WHERE id=?', [id]));
  }
}
