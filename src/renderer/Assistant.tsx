import { VoiceConversation } from './VoiceConversation';
import { assertActive, aborted, type VoiceReply } from './voice-session';
import { VoiceControls, type VoiceHandle } from './Voice';
import { ChatMarkdown, copyChatText } from './ChatMarkdown';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Lightbulb,
  MessageCircle,
  Copy,
  RotateCcw,
  Volume2,
  X,
  Plus,
  Trash2,
  Send,
  Square,
  Download,
  RefreshCw,
  ShieldCheck,
  Cpu,
  ChevronDown,
  NotebookPen,
  Paperclip,
  ArrowUpRight,
  Loader2,
  AlertCircle,
  Bot,
  User,
  Check,
} from 'lucide-react';
import { bridge, useApp } from './store';
import { Modal } from './components';
import {
  defaultAssistantSettings,
  localModels,
  type Note,
  type Conversation,
  type ChatMessage,
  type AssistantStatus,
  type AssistantSettings,
  type ChatEvent,
} from '../shared/assistant';
function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map(existing.map((m) => [m.id, m]));
  for (const message of incoming) {
    const old = map.get(message.id);
    if (old && old.status !== 'streaming' && message.status === 'streaming') continue;
    if (old && old.status === message.status && old.content.length > message.content.length)
      continue;
    map.set(message.id, message);
  }
  return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
}
export function ChatAssistant({
  open,
  onClose,
  notes,
  attachment,
}: {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  attachment: { id: string; key: number } | null;
}) {
  const [runtime, setRuntime] = useState<AssistantStatus | null>(null),
    [settings, setSettings] = useState<AssistantSettings>(defaultAssistantSettings),
    [setup, setSetup] = useState(false),
    [voiceMode, setVoiceMode] = useState(false),
    [attachmentsOpen, setAttachmentsOpen] = useState(false),
    [micTarget, setMicTarget] = useState<HTMLDivElement | null>(null),
    [checking, setChecking] = useState(false),
    [operation, setOperation] = useState(false),
    [conversations, setConversations] = useState<Conversation[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [text, setText] = useState(''),
    [noteId, setNoteId] = useState(''),
    [error, setError] = useState(''),
    [deleting, setDeleting] = useState(false),
    [sending, setSending] = useState(false),
    [historyLoading, setHistoryLoading] = useState(false);
  const selectedRef = useRef<string | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    initialized = useRef(false),
    openRef = useRef(open),
    voice = useRef<VoiceHandle>(null),
    voiceModeRef = useRef(false),
    voiceReplyIds = useRef(new Set<string>()),
    voicePending = useRef(false);
  voiceModeRef.current = voiceMode;
  openRef.current = open;
  useEffect(() => {
    if (!open) setVoiceMode(false);
  }, [open]);
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'The local assistant could not complete this action');
  const list = useCallback(async () => {
    const result = (await bridge.request('chat.list')) as Conversation[];
    setConversations(result);
    return result;
  }, []);
  const choose = useCallback(async (id: string | null) => {
    selectedRef.current = id;
    setSelected(id);
    setMessages([]);
    setError('');
    if (!id) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const result = (await bridge.request('chat.history', { id })) as ChatMessage[];
      if (selectedRef.current === id) setMessages((old) => mergeMessages(old, result));
    } catch (e) {
      if (selectedRef.current === id) fail(e);
    } finally {
      if (selectedRef.current === id) setHistoryLoading(false);
    }
  }, []);
  const check = useCallback(async () => {
    setChecking(true);
    try {
      const result = (await bridge.request('chat.status')) as AssistantStatus;
      setRuntime(result);
      setSettings(result.settings);
      if (!result.available || !result.installedModels.includes(result.settings.model))
        setSetup(true);
      return result;
    } catch (e) {
      fail(e);
      return null;
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    void (async () => {
      const status = await check();
      try {
        const chats = await list();
        if (!initialized.current) {
          initialized.current = true;
          await choose(status?.active?.conversationId ?? chats[0]?.id ?? null);
        }
      } catch (e) {
        fail(e);
      }
    })();
    setTimeout(() => input.current?.focus(), 100);
  }, [open, check, list, choose]);
  useEffect(() => {
    if (attachment) {
      setNoteId(attachment.id);
      setSetup(false);
    }
  }, [attachment]);
  useEffect(
    () =>
      bridge.subscribeChat((event: ChatEvent) => {
        if (event.type === 'message') {
          if (
            event.message.status === 'complete' &&
            event.message.role === 'assistant' &&
            openRef.current &&
            !voiceModeRef.current &&
            !voicePending.current &&
            !voiceReplyIds.current.has(event.message.id) &&
            selectedRef.current === event.message.conversationId
          )
            voice.current?.read(event.message.id, event.message.content, true);
          if (selectedRef.current === event.message.conversationId)
            setMessages((old) => mergeMessages(old, [event.message]));
          if (event.message.status !== 'streaming' && openRef.current) void list().catch(fail);
        } else if (event.type === 'activity') {
          setRuntime((old) => (old ? { ...old, active: event.active } : old));
          if (!event.active && openRef.current) void list().catch(fail);
        } else {
          setRuntime((old) => (old ? { ...old, download: event.progress } : old));
          if (event.progress?.status === 'success' && openRef.current) void check();
        }
      }),
    [check, list],
  );
  useEffect(() => {
    scroll.current?.scrollIntoView({ block: 'end', behavior: 'auto' });
  }, [messages, open]);
  useEffect(() => {
    if (open) {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !deleting && !voiceMode) onClose();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
  }, [open, onClose, deleting, voiceMode]);
  const downloadActive =
      !!runtime?.download && !['success', 'error', 'cancelled'].includes(runtime.download.status),
    active = runtime?.active,
    busy = !!active || downloadActive || sending,
    ready = runtime?.available && runtime.installedModels.includes(settings.model),
    chosenModel = localModels.find((m) => m.id === settings.model)!;
  async function saveSettings(patch: Partial<AssistantSettings>) {
    setOperation(true);
    setError('');
    try {
      const value = (await bridge.request('chat.settings', {
        ...settings,
        ...patch,
      })) as AssistantSettings;
      setSettings(value);
      setRuntime((old) => (old ? { ...old, settings: value } : old));
    } catch (e) {
      fail(e);
    } finally {
      setOperation(false);
    }
  }
  async function voiceTurn(content: string, signal: AbortSignal): Promise<VoiceReply> {
    assertActive(signal);
    voicePending.current = true;
    let ownedMessage: string | null = null;
    const stop = () => {
      if (ownedMessage) {
        ownedMessage = null;
        void bridge.request('chat.stop').catch(() => {});
      }
    };
    signal.addEventListener('abort', stop, { once: true });
    try {
      const result = (await bridge.request('chat.send', {
        conversationId: selectedRef.current,
        content,
        noteId: null,
      })) as { conversation: Conversation; user: ChatMessage; assistant: ChatMessage };
      ownedMessage = result.assistant.id;
      voiceReplyIds.current.add(result.assistant.id);
      if (signal.aborted) {
        stop();
        throw aborted();
      }
      selectedRef.current = result.conversation.id;
      setSelected(result.conversation.id);
      setMessages((old) => mergeMessages(old, [result.user, result.assistant]));
      const deadline = Date.now() + 4 * 60000;
      while (Date.now() < deadline) {
        assertActive(signal);
        const saved = (await bridge.request('chat.history', {
          id: result.conversation.id,
        })) as ChatMessage[];
        assertActive(signal);
        setMessages((old) => mergeMessages(old, saved));
        const reply = saved.find((m) => m.id === ownedMessage);
        if (reply && reply.status !== 'streaming') {
          ownedMessage = null;
          await list();
          if (reply.status !== 'complete' || !reply.content.trim())
            throw new Error(reply.error || 'The reply did not complete. Start again to continue.');
          return { id: reply.id, content: reply.content };
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 300));
      }
      stop();
      throw new Error('The local reply took too long. Voice conversation stopped.');
    } catch (error) {
      stop();
      throw error;
    } finally {
      voicePending.current = false;
      signal.removeEventListener('abort', stop);
    }
  }
  async function send() {
    voice.current?.stop();
    if (!text.trim() || busy || operation || !ready) return;
    setSending(true);
    setError('');
    try {
      const result = (await bridge.request('chat.send', {
        conversationId: selectedRef.current,
        content: text,
        noteId: noteId || null,
      })) as { conversation: Conversation; user: ChatMessage; assistant: ChatMessage };
      selectedRef.current = result.conversation.id;
      setSelected(result.conversation.id);
      setMessages((old) => mergeMessages(old, [result.user, result.assistant]));
      setRuntime((old) =>
        old
          ? {
              ...old,
              active: { conversationId: result.conversation.id, messageId: result.assistant.id },
            }
          : old,
      );
      setText('');
      setNoteId('');
      const saved = (await bridge.request('chat.history', {
        id: result.conversation.id,
      })) as ChatMessage[];
      if (selectedRef.current === result.conversation.id)
        setMessages((old) => mergeMessages(old, saved));
      if (saved.find((message) => message.id === result.assistant.id)?.status !== 'streaming')
        setRuntime((old) =>
          old
            ? { ...old, active: old.active?.messageId === result.assistant.id ? null : old.active }
            : old,
        );
      await list();
    } catch (e) {
      fail(e);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }
  if (!open) return null;
  return (
    <aside className="assistant-drawer" role="complementary" aria-label="Focus local AI assistant">
      <header className="assistant-heading">
        <div className="assistant-logo">
          <MessageCircle size={21} />
        </div>
        <div>
          <h2>A little help thinking.</h2>
          <p>
            <span className={`status-dot ${ready ? '' : 'not-ready'}`} />
            Focus AI · on-device, no API fees
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Close assistant"
          title="Close assistant"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      <div className="assistant-history-controls">
        <label>
          <span className="sr-only">Conversation</span>
          <select
            aria-label="Conversation"
            value={selected ?? ''}
            onChange={(e) => void choose(e.target.value || null)}
          >
            <option value="">New conversation</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <button
          className="icon-button"
          aria-label="New conversation"
          title="New conversation"
          onClick={() => {
            void choose(null);
            setNoteId('');
          }}
        >
          <Plus size={17} />
        </button>
        <button
          className="icon-button danger"
          aria-label="Delete conversation"
          title="Delete conversation"
          disabled={!selected || active?.conversationId === selected}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <button
        className="assistant-setup-toggle"
        onClick={() => {
          voice.current?.closeSettings();
          setSetup(!setup);
        }}
        aria-expanded={setup}
      >
        <span>
          <Cpu size={14} />
          {chosenModel.label}
          <i />
          {checking ? 'Checking…' : ready ? 'Local · CPU mode' : 'Local setup needed'}
        </span>
        <ChevronDown size={14} />
      </button>
      {setup && (
        <div className="assistant-setup">
          <div className="assistant-setup-title">
            <strong>Your laptop is the server.</strong>
            <button
              className="icon-button"
              title="Check local connection"
              aria-label="Check local connection"
              disabled={checking}
              onClick={() => void check()}
            >
              <RefreshCw size={14} className={checking ? 'spin' : ''} />
            </button>
          </div>
          <p>
            Install the free Ollama runtime once. Download a model, then chat without internet or
            API fees. Models are stored by Ollama, outside this app.
          </p>
          {!runtime?.available && (
            <div className="runtime-notice">
              <AlertCircle size={15} />
              <span>{runtime?.message ?? 'Checking Ollama on this computer…'}</span>
            </div>
          )}
          <div className="runtime-actions">
            {!runtime?.available && (
              <button
                className="button"
                onClick={async () => {
                  try {
                    await bridge.request('chat.install');
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Get Ollama for Windows
                <ArrowUpRight size={13} />
              </button>
            )}
            <button className="button" disabled={checking} onClick={() => void check()}>
              <RefreshCw size={13} />
              Check connection
            </button>
          </div>
          <label className="field">
            <span>Local model</span>
            <select
              aria-label="Local model"
              disabled={busy || operation}
              value={settings.model}
              onChange={(e) =>
                void saveSettings({ model: e.target.value as AssistantSettings['model'] })
              }
            >
              {localModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {m.download}
                  {runtime?.installedModels.includes(m.id) ? ' · Installed' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="model-description">
            {chosenModel.description}. Your integrated AMD GPU is not required.
          </p>
          {ready ? (
            <div className="model-ready">
              <Check size={14} />
              Model installed and ready on this computer
            </div>
          ) : (
            <button
              className="button primary model-download"
              disabled={!runtime?.available || busy || operation}
              onClick={async () => {
                setError('');
                try {
                  await bridge.request('chat.download', { model: settings.model });
                  await check();
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Download size={14} />
              Download model · {chosenModel.download}
            </button>
          )}
          {runtime?.download && (
            <div className="model-download-progress" role="status">
              <div>
                <span>{runtime.download.status}</span>
                <span>
                  {runtime.download.total
                    ? `${Math.min(100, Math.round((runtime.download.completed / runtime.download.total) * 100))}%`
                    : ''}
                </span>
              </div>
              {runtime.download.total > 0 && (
                <progress max={runtime.download.total} value={runtime.download.completed} />
              )}
              {runtime.download.error && <p className="form-error">{runtime.download.error}</p>}
              {downloadActive && (
                <button
                  className="text-link"
                  onClick={async () => {
                    try {
                      await bridge.request('chat.download.cancel');
                    } catch (e) {
                      fail(e);
                    }
                  }}
                >
                  Cancel download
                </button>
              )}
            </div>
          )}
          <details className="assistant-advanced">
            <summary>CPU & response settings</summary>
            <div>
              <label className="field">
                <span>CPU threads</span>
                <select
                  aria-label="CPU threads"
                  disabled={busy || operation}
                  value={settings.threads}
                  onChange={(e) => void saveSettings({ threads: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                      {n === 4 ? ' · recommended' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Reply length</span>
                <select
                  aria-label="Reply length"
                  disabled={busy || operation}
                  value={settings.responseTokens}
                  onChange={(e) =>
                    void saveSettings({
                      responseTokens: Number(e.target.value) as AssistantSettings['responseTokens'],
                    })
                  }
                >
                  <option value={128}>Brief · 128 tokens</option>
                  <option value={256}>Balanced · 256 tokens</option>
                  <option value={512}>Longer · 512 tokens</option>
                </select>
              </label>
              <label className="field">
                <span>Recent context</span>
                <select
                  aria-label="Recent context"
                  disabled={busy || operation}
                  value={settings.contextTokens}
                  onChange={(e) =>
                    void saveSettings({ contextTokens: Number(e.target.value) as 2048 | 4096 })
                  }
                >
                  <option value={2048}>2048 tokens · lighter</option>
                  <option value={4096}>4096 tokens · more memory</option>
                </select>
              </label>
            </div>
          </details>
          <p className="assistant-privacy">
            <ShieldCheck size={12} />
            Only 127.0.0.1 is contacted for chats. No cloud models or API keys.
          </p>
          {!window.focus365 && (
            <p className="preview-ai-note">
              In this browser preview, runtime checks run on the preview server—not your laptop. Use
              the installed desktop app to connect to your local Ollama.
            </p>
          )}
        </div>
      )}
      <div
        className="assistant-messages"
        aria-label="Chat messages"
        aria-live="polite"
        aria-relevant="additions"
      >
        <div className="assistant-context-note">
          <ShieldCheck size={12} />
          Your notes stay private unless you attach an excerpt.
        </div>
        {historyLoading && (
          <div className="chat-loading">
            <Loader2 size={18} className="spin" />
            Loading saved conversation…
          </div>
        )}
        {!historyLoading && !messages.length && (
          <div className="chat-empty">
            <div>
              <MessageCircle size={25} />
            </div>
            <h3>A fresh perspective.</h3>
            <p>Break down a goal, think through a note, or ask something you’re curious about.</p>
            {['Explain a tricky concept simply', 'اردو میں ایک مختصر کہانی لکھیں'].map((prompt) => (
              <button
                key={prompt}
                onClick={() => {
                  setText(prompt);
                  input.current?.focus();
                }}
              >
                {prompt}
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
        )}
        {messages.map((message, index) => (
          <article key={message.id} className={`chat-message ${message.role}`}>
            <div className="chat-speaker">
              {message.role === 'assistant' ? <Bot size={15} /> : <User size={14} />}
              <strong>{message.role === 'assistant' ? 'Focus' : 'You'}</strong>
              <span>
                {new Date(message.createdAt).toLocaleTimeString('en-US', {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            </div>
            {message.noteTitle && (
              <details className="chat-attachment">
                <summary>
                  <Paperclip size={12} />
                  {message.noteTitle} · excerpt
                </summary>
                <p>{message.noteContent}</p>
              </details>
            )}
            <div className="chat-message-text" dir="auto">
              {(message.content ? (
                message.role === 'assistant' ? (
                  <ChatMarkdown text={message.content} />
                ) : (
                  message.content
                )
              ) : null) ||
                (message.status === 'streaming' ? (
                  <span className="thinking">
                    <Loader2 size={13} className="spin" />
                    Warming up the local model…
                  </span>
                ) : message.status === 'cancelled' ? (
                  'Reply stopped.'
                ) : message.status === 'interrupted' ? (
                  'This reply was interrupted.'
                ) : (
                  'No reply was generated.'
                ))}
            </div>
            {message.error && <p className="chat-message-error">{message.error}</p>}
            {message.status === 'cancelled' && (
              <span className="chat-message-state">Stopped · partial reply kept</span>
            )}
            {message.status === 'interrupted' && (
              <span className="chat-message-state">Interrupted · send a follow-up to continue</span>
            )}
            <div className="chat-reply-actions">
              {message.content && (
                <button
                  type="button"
                  aria-label="Copy message"
                  onClick={() => void copyChatText(message.content)}
                >
                  <Copy size={12} /> Copy
                </button>
              )}
              {message.role === 'assistant' &&
                message.content &&
                message.status !== 'streaming' && (
                  <button
                    type="button"
                    aria-label="Read reply aloud"
                    onClick={() => voice.current?.read(message.id, message.content)}
                  >
                    <Volume2 size={12} /> Read aloud
                  </button>
                )}
              {message.role === 'assistant' &&
                index === messages.length - 1 &&
                message.status !== 'streaming' && (
                  <button
                    type="button"
                    disabled={busy || operation}
                    aria-label="Retry latest reply"
                    onClick={async () => {
                      try {
                        voice.current?.stop();
                        setSending(true);
                        setMessages((old) =>
                          old.map((m) =>
                            m.id === message.id
                              ? { ...m, content: '', status: 'streaming', error: null }
                              : m,
                          ),
                        );
                        const result = (await bridge.request('chat.retry', { id: message.id })) as {
                          message: ChatMessage;
                        };
                        setMessages((old) => mergeMessages(old, [result.message]));
                        const history = (await bridge.request('chat.history', {
                          id: message.conversationId,
                        })) as ChatMessage[];
                        if (selectedRef.current === message.conversationId)
                          setMessages((old) => mergeMessages(old, history));
                        await check();
                      } catch (e) {
                        fail(e);
                      } finally {
                        setSending(false);
                      }
                    }}
                  >
                    <RotateCcw size={12} /> Retry
                  </button>
                )}
            </div>
            {message.role === 'assistant' && message.content && message.status !== 'streaming' && (
              <button
                className="chat-save-note"
                onClick={async () => {
                  const now = Date.now();
                  if (
                    await useApp.getState().run('note.save', {
                      id: crypto.randomUUID(),
                      title: (
                        conversations.find((c) => c.id === message.conversationId)?.title ??
                        'A thought from Focus'
                      ).slice(0, 160),
                      content: message.content,
                      pinned: false,
                      createdAt: now,
                      updatedAt: now,
                      expectedUpdatedAt: null,
                    })
                  )
                    useApp.getState().notify('Reply saved to Notes');
                }}
              >
                <NotebookPen size={12} />
                Save as note
              </button>
            )}
          </article>
        ))}
        <div ref={scroll} />
      </div>
      {active && active.conversationId !== selected && (
        <button className="chat-other-active" onClick={() => void choose(active.conversationId)}>
          <Loader2 size={13} className="spin" />A reply is running in another chat. Open it
          <ArrowUpRight size={13} />
        </button>
      )}
      {error && (
        <div className="assistant-error" role="alert">
          <AlertCircle size={14} />
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="Dismiss assistant error"
            onClick={() => setError('')}
          >
            <X size={13} />
          </button>
        </div>
      )}
      <form
        className="assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <VoiceControls
          ref={voice}
          micTarget={micTarget}
          onExpand={() => setSetup(false)}
          open={open}
          scope={selected}
          disabled={busy || operation}
          onTranscript={(value) => {
            const next = [text, value].filter(Boolean).join('\n');
            if (next.length > 4000) {
              useApp
                .getState()
                .notify(
                  'Transcript plus draft exceeds 4,000 characters. Shorten one before inserting.',
                );
              return false;
            }
            setText(next);
            return true;
          }}
        />
        <label
          className={`chat-note-select ${attachmentsOpen || noteId ? '' : 'attachment-collapsed'}`}
        >
          <Paperclip size={13} />
          <select
            aria-label="Attach note to message"
            value={noteId}
            onChange={(e) => setNoteId(e.target.value)}
          >
            <option value="">Attach a note · optional</option>
            {notes.map((note) => (
              <option value={note.id} key={note.id}>
                {note.title}
              </option>
            ))}
          </select>
          {noteId && (
            <button
              type="button"
              className="icon-button"
              aria-label="Remove attached note"
              onClick={() => setNoteId('')}
            >
              <X size={12} />
            </button>
          )}
        </label>
        {noteId && (
          <p className="attachment-hint">
            A snapshot of up to 6,000 characters will be saved in this chat. Long context may be
            shortened for the model.
          </p>
        )}
        <div className="chat-input-wrap chatgpt-composer">
          <button
            type="button"
            className="composer-add"
            aria-label="Add attachment"
            aria-expanded={attachmentsOpen}
            title="Attach a saved note"
            onClick={() => setAttachmentsOpen(!attachmentsOpen)}
          >
            <Plus size={20} />
          </button>
          <textarea
            ref={input}
            aria-label="Message Focus"
            dir="auto"
            rows={1}
            maxLength={4000}
            placeholder={ready ? 'Ask Focus' : 'Set up your local model to get started…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            className={`composer-think ${settings.responseTokens === 512 ? 'enabled' : ''}`}
            aria-label="Think — longer response budget"
            aria-pressed={settings.responseTokens === 512}
            title="Longer response: 512 tokens instead of 256. Not a separate reasoning model; may be slower."
            disabled={busy || operation}
            onClick={() =>
              void saveSettings({ responseTokens: settings.responseTokens === 512 ? 256 : 512 })
            }
          >
            <Lightbulb size={15} />
            <span>Think</span>
          </button>
          <div className="composer-mic-slot" ref={setMicTarget} />
          {!active && !text.trim() ? (
            <button
              type="button"
              className="composer-wave"
              aria-label="Open voice conversation"
              title="Voice conversation"
              disabled={!ready || busy || operation}
              onClick={() => {
                voice.current?.stop();
                voice.current?.closeSettings();
                setVoiceMode(true);
              }}
            >
              <AudioLines size={20} />
            </button>
          ) : active ? (
            <button
              type="button"
              className="chat-send stop"
              aria-label="Stop reply"
              title="Stop reply"
              onClick={async () => {
                try {
                  await bridge.request('chat.stop');
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              className="chat-send"
              aria-label="Send message"
              title="Send message"
              disabled={!ready || busy || operation || !text.trim()}
            >
              <Send size={16} />
            </button>
          )}
        </div>
        <div className="chat-composer-footer">
          <span>
            <Cpu size={11} />
            CPU-only · {settings.threads} threads · {settings.contextTokens} context
          </span>
          <span>{text.length}/4000</span>
        </div>
        <p className="chat-disclaimer">
          Local AI can make mistakes. First replies may take longer while the model loads.
        </p>
      </form>
      {voiceMode && (
        <VoiceConversation
          onTurn={voiceTurn}
          onClose={() => setVoiceMode(false)}
          onSettings={() => {
            setVoiceMode(false);
            voice.current?.openSettings();
          }}
        />
      )}
      {deleting && selected && (
        <Modal
          title="Delete this conversation?"
          subtitle="All messages and attached note snapshots in this chat will be permanently removed. Your original notes are kept."
          onClose={() => setDeleting(false)}
        >
          <div className="modal-footer">
            <button className="button" onClick={() => setDeleting(false)}>
              Keep chat
            </button>
            <button
              className="button destructive"
              onClick={async () => {
                try {
                  await bridge.request('chat.delete', { id: selected });
                  await choose(null);
                  await list();
                  setDeleting(false);
                } catch (e) {
                  fail(e);
                  setDeleting(false);
                }
              }}
            >
              Delete conversation
            </button>
          </div>
        </Modal>
      )}
    </aside>
  );
}
