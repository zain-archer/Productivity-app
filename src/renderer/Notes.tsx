import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Plus,
  Search,
  NotebookPen,
  Pin,
  Trash2,
  Check,
  Loader2,
  MessageCircle,
  FileText,
  Save,
  AlertCircle,
} from 'lucide-react';
import { bridge, useApp } from './store';
import { Empty, Modal } from './components';
import type { Note } from '../shared/assistant';
import { noteSchema } from '../shared/assistant';
export function Notes({ notes, onAsk }: { notes: Note[]; onAsk: (note: Note) => void }) {
  const [draft, setDraft] = useState<Note | null>(null),
    [search, setSearch] = useState(''),
    [saving, setSaving] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(''),
    [deleting, setDeleting] = useState(false),
    [discard, setDiscard] = useState(false);
  const current = useRef<Note | null>(null),
    revision = useRef(0),
    savedVersion = useRef<number | null>(null),
    pending = useRef<Promise<boolean> | null>(null),
    dirtyRef = useRef(false),
    locked = useRef(false),
    titleRef = useRef<HTMLInputElement>(null);
  const load = useCallback((note: Note | null) => {
    current.current = note;
    savedVersion.current = note?.updatedAt ?? null;
    dirtyRef.current = false;
    setDirty(false);
    setDraft(note);
    setError('');
    revision.current++;
  }, []);
  const flush = useCallback(async (): Promise<boolean> => {
    if (pending.current) return pending.current;
    if (!dirtyRef.current || !current.current || locked.current) return true;
    const operation = (async () => {
      setSaving(true);
      setError('');
      try {
        while (dirtyRef.current && current.current && !locked.current) {
          const snapshot = { ...current.current },
            version = revision.current;
          const parsed = noteSchema.safeParse(snapshot);
          if (!parsed.success) throw new Error(parsed.error.issues[0].message);
          const saved = (await bridge.request('note.save', {
            ...snapshot,
            expectedUpdatedAt: savedVersion.current,
          })) as Note;
          savedVersion.current = saved.updatedAt;
          if (current.current?.id === saved.id) {
            current.current = {
              ...current.current,
              createdAt: saved.createdAt,
              updatedAt: saved.updatedAt,
            };
            if (version === revision.current) {
              dirtyRef.current = false;
              setDirty(false);
              current.current = saved;
              setDraft(saved);
            }
          }
        }
        await useApp.getState().refresh();
        return true;
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : 'Your note could not be saved. Your draft is still here.',
        );
        return false;
      } finally {
        setSaving(false);
      }
    })();
    pending.current = operation;
    try {
      return await operation;
    } finally {
      pending.current = null;
    }
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void flush(), 600);
    return () => clearTimeout(timer);
  }, [draft, dirty, flush]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || pending.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && current.current) {
        event.preventDefault();
        void flush();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('keydown', keyboard);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('keydown', keyboard);
    };
  }, [flush]);
  useEffect(() => {
    if (!current.current || dirtyRef.current || pending.current) return;
    const saved = notes.find((n) => n.id === current.current!.id);
    if (!saved) load(null);
    else if (saved.updatedAt !== savedVersion.current) load(saved);
  }, [notes, load]);
  const update = (patch: Partial<Note>) => {
    if (!current.current) return;
    const next = { ...current.current, ...patch };
    current.current = next;
    revision.current++;
    dirtyRef.current = true;
    setDirty(true);
    setDraft(next);
    setError('');
  };
  const select = async (note: Note) => {
    if (await flush()) {
      // The clicked card may predate the flush; never reload stale text after saving.
      load(useApp.getState().data?.notes.find((saved) => saved.id === note.id) ?? null);
    }
  };
  const create = async (copy = false) => {
    if (!copy && !(await flush())) return;
    const now = Date.now();
    const note: Note = {
      id: crypto.randomUUID(),
      title: copy ? (current.current?.title || 'Recovered note') + ' (copy)' : 'Untitled note',
      content: copy ? (current.current?.content ?? '') : '',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    load(note);
    savedVersion.current = null;
    dirtyRef.current = true;
    setDirty(true);
    setTimeout(() => titleRef.current?.select(), 0);
    await flush();
  };
  const visible = notes.filter((n) =>
    `${n.title}\n${n.content}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const words = (draft?.content.trim().match(/\S+/g) ?? []).length;
  return (
    <>
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <span className="live-dot" /> A LITTLE ROOM TO THINK
          </div>
          <h1>
            Good ideas deserve a place<span>.</span>
          </h1>
          <p>Capture a thought. Work it through. Keep what matters close.</p>
        </div>
        <button className="button primary" disabled={saving} onClick={() => void create()}>
          <Plus size={17} />
          New note
        </button>
      </header>
      <div className="notebook-layout panel">
        <aside className="note-library">
          <div className="note-library-title">
            <div>
              <NotebookPen size={18} />
              <h2>Your notes</h2>
            </div>
            <span className="count-badge">{notes.length}</span>
          </div>
          <label className="note-search">
            <Search size={15} />
            <input
              aria-label="Search notes"
              placeholder="Find a thought…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="note-list">
            {visible.map((note) => (
              <button
                key={note.id}
                className={`note-card ${draft?.id === note.id ? 'selected' : ''}`}
                onClick={() => void select(note)}
              >
                <div>
                  <strong>{note.title}</strong>
                  {note.pinned && <Pin size={12} />}
                </div>
                <p>{note.content.trim().slice(0, 110) || 'An open page. A little possibility.'}</p>
                <span>
                  {new Date(note.updatedAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
                  <i />
                  {note.content.length.toLocaleString()} characters
                </span>
              </button>
            ))}
            {!visible.length && (
              <div className="note-list-empty">
                <FileText size={23} />
                <p>{search ? 'No notes match your search.' : 'Your thoughts, all in one place.'}</p>
              </div>
            )}
          </div>
          <div className="note-library-footer">
            <span className="status-dot" />
            Private. Local. Yours.
          </div>
        </aside>
        <section className="note-editor-area">
          {draft ? (
            <>
              <div className="note-editor-toolbar">
                <span
                  className={`note-save-status ${error ? 'note-save-error' : ''}`}
                  role="status"
                >
                  {error ? (
                    <AlertCircle size={13} />
                  ) : saving ? (
                    <Loader2 size={13} className="spin" />
                  ) : dirty ? (
                    <Save size={13} />
                  ) : (
                    <Check size={13} />
                  )}{' '}
                  {error
                    ? 'Draft not saved'
                    : saving
                      ? 'Saving on this device…'
                      : dirty
                        ? 'Unsaved changes'
                        : 'All changes saved'}
                </span>
                <div>
                  <button
                    className={`icon-button ${draft.pinned ? 'tinted' : ''}`}
                    aria-label={draft.pinned ? 'Unpin note' : 'Pin note'}
                    title={draft.pinned ? 'Unpin note' : 'Pin note'}
                    onClick={() => update({ pinned: !draft.pinned })}
                  >
                    <Pin size={16} />
                  </button>
                  <button
                    className="button note-ask"
                    disabled={saving || dirty}
                    onClick={() => onAsk(draft)}
                  >
                    <MessageCircle size={14} />
                    Ask Focus
                  </button>
                  <button
                    className="icon-button danger"
                    aria-label="Delete note"
                    title="Delete note"
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              {error && (
                <div className="note-error" role="alert">
                  <p>{error}</p>
                  <div>
                    <button onClick={() => void flush()}>Retry save</button>
                    <button onClick={() => void create(true)}>Save draft as a new note</button>
                    <button onClick={() => setDiscard(true)}>Reload saved version</button>
                  </div>
                </div>
              )}
              <div className="note-writing-surface">
                <input
                  ref={titleRef}
                  className="note-title-input"
                  aria-label="Note title"
                  maxLength={160}
                  placeholder="Give this thought a title…"
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                  onBlur={() => void flush()}
                />
                <div className="note-date">
                  <FileText size={12} />
                  Created{' '}
                  {new Date(draft.createdAt).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                  <span>·</span>Plain text, clear thinking
                </div>
                <textarea
                  className="note-body-input"
                  aria-label="Note content"
                  maxLength={100000}
                  placeholder="Let your ideas land here. A plan, a reminder, a thought worth keeping…"
                  value={draft.content}
                  onChange={(e) => update({ content: e.target.value })}
                  onBlur={() => void flush()}
                />
              </div>
              <div className="note-editor-footer">
                <span>
                  {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
                  <i />
                  {draft.content.length.toLocaleString()} / 100,000 characters
                </span>
                <span>Autosaves · Ctrl + S to save now</span>
              </div>
            </>
          ) : (
            <Empty
              icon={<NotebookPen size={30} />}
              heading="Your next idea starts here."
              body="A quiet space for plans, reflections, and the things you don’t want to forget. Saved on your device, never in the cloud."
              action={() => void create()}
              label="Write your first note"
            />
          )}
        </section>
      </div>
      <div className="notes-bottom-note">
        <MessageCircle size={15} />
        <span>
          A fresh perspective, when you need one. Open <strong>Ask Focus</strong> to think through a
          note with your local AI.
        </span>
        <span>No API fees. No automatic sharing.</span>
      </div>
      {deleting && draft && (
        <Modal
          title="Delete this note?"
          subtitle="This permanently removes the note. Copies you explicitly attached to chats remain in those conversations."
          onClose={() => setDeleting(false)}
        >
          <p className="confirm-copy">{draft.title || 'Untitled note'}</p>
          <div className="modal-footer">
            <button className="button" onClick={() => setDeleting(false)}>
              Keep note
            </button>
            <button
              className="button destructive"
              disabled={saving}
              onClick={async () => {
                if (pending.current) await pending.current;
                locked.current = true;
                try {
                  await bridge.request('note.delete', { id: draft.id });
                  load(null);
                  setDeleting(false);
                  await useApp.getState().refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not delete note');
                  setDeleting(false);
                } finally {
                  locked.current = false;
                }
              }}
            >
              Delete note
            </button>
          </div>
        </Modal>
      )}
      {discard && (
        <Modal
          title="Discard your unsaved draft?"
          subtitle="Your current unsaved edits will be replaced by the version in your local database."
          onClose={() => setDiscard(false)}
        >
          <div className="modal-footer">
            <button className="button" onClick={() => setDiscard(false)}>
              Keep editing
            </button>
            <button
              className="button destructive"
              onClick={() => {
                load(notes.find((n) => n.id === draft?.id) ?? null);
                setDiscard(false);
              }}
            >
              Discard draft
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
