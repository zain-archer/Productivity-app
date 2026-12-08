import { Component, useEffect, useState, type ReactNode } from 'react';
import {
  LayoutList,
  Target,
  Timer,
  ChartNoAxesCombined,
  Settings as SettingsIcon,
  ChevronRight,
  CalendarDays,
  ShieldCheck,
  X,
  CheckCircle2,
  AlertCircle,
  Leaf,
  Command,
  PanelLeftClose,
  PanelLeftOpen,
  NotebookPen,
  MessageCircle,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { bridge, useApp } from './store';
import { Tasks } from './Tasks';
import { Goals } from './Goals';
import { Focus } from './Focus';
import { Dashboard } from './Dashboard';
import { Settings } from './Settings';
import { Notes } from './Notes';
import { ChatAssistant } from './Assistant';
import type { Note } from '../shared/assistant';
import { Progress } from './components';
import { localDate, type Task } from '../shared/domain';
const tabs = [
  {
    id: 'jarvis',
    label: 'Jarvis',
    icon: Sparkles,
    description: 'Your personal AI command center.',
  },
  {
    id: 'tasks',
    label: 'Daily Tasks',
    icon: LayoutList,
    description: 'A little structure. A lot of possibility.',
  },
  { id: 'goals', label: 'Goals', icon: Target, description: 'Keep your purpose in view.' },
  {
    id: 'focus',
    label: 'Productivity Session',
    icon: Timer,
    description: 'Your attention is your superpower.',
  },
  {
    id: 'progress',
    label: 'Progress Dashboard',
    icon: ChartNoAxesCombined,
    description: 'See how far you’ve come.',
  },
  { id: 'notes', label: 'Notes', icon: NotebookPen, description: 'A little room to think.' },
] as const;
type Tab = (typeof tabs)[number]['id'];
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('Renderer error', error);
  }
  render() {
    if (this.state.error)
      return (
        <div className="crash-screen">
          <AlertCircle size={36} />
          <h1>Let’s get you back on track.</h1>
          <p>The display encountered an error. Your saved data has not been erased.</p>
          <pre>{this.state.error.message}</pre>
          <button className="button primary" onClick={() => location.reload()}>
            Reload FOCUS 365
          </button>
        </div>
      );
    return this.props.children;
  }
}
export default function App() {
  const { data, error, message, refresh, clear } = useApp(),
    [account, setAccount] = useState<{
      configured: boolean;
      unlocked: boolean;
      displayName?: string;
    } | null>(null),
    [authName, setAuthName] = useState(''),
    [authPassword, setAuthPassword] = useState(''),
    [authBusy, setAuthBusy] = useState(false),
    [authError, setAuthError] = useState(''),
    [tab, setTab] = useState<Tab>('tasks'),
    [date, setDate] = useState(localDate()),
    [settings, setSettings] = useState<string | null>(null),
    [focusTask, setFocusTask] = useState<Task | null>(null),
    [collapsed, setCollapsed] = useState(false),
    [chatOpen, setChatOpen] = useState(false),
    [chatAttachment, setChatAttachment] = useState<{ id: string; key: number } | null>(null);
  useEffect(() => {
    if (!window.focus365) return;
    void bridge
      .request('auth.status')
      .then((status) => {
        const value = status as { configured: boolean; unlocked: boolean; displayName: string };
        setAccount(value);
        setAuthName(value.displayName);
      })
      .catch((reason) =>
        setAuthError(reason instanceof Error ? reason.message : 'Account check failed'),
      );
  }, []);
  useEffect(() => {
    if (account && !account.unlocked) return;
    void refresh();
    const unsubscribe = bridge.subscribe(() => void refresh());
    const interval = window.focus365 ? undefined : setInterval(() => void refresh(), 5000);
    const listener = (e: PromiseRejectionEvent) => {
      useApp.setState({ error: e.reason instanceof Error ? e.reason.message : String(e.reason) });
    };
    window.addEventListener('unhandledrejection', listener);
    return () => {
      unsubscribe();
      clearInterval(interval);
      window.removeEventListener('unhandledrejection', listener);
    };
  }, [refresh]);
  useEffect(() => {
    if (!data) return;
    document.documentElement.dataset.theme = data.preferences.theme;
    document.documentElement.style.setProperty('--accent', data.preferences.accent);
  }, [data?.preferences.theme, data?.preferences.accent, data]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(clear, 4500);
    return () => clearTimeout(timer);
  }, [message, clear]);
  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      const operation = account?.configured ? 'auth.unlock' : 'auth.setup';
      const result = (await bridge.request(
        operation,
        account?.configured
          ? { password: authPassword }
          : { displayName: authName, password: authPassword },
      )) as { displayName: string };
      setAuthName(result.displayName);
      setAuthPassword('');
      setAccount({ configured: true, unlocked: true });
      await refresh();
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : 'Could not sign in');
    } finally {
      setAuthBusy(false);
    }
  }
  if (window.focus365 && (!account || !account.unlocked))
    return (
      <main className="login-screen">
        <div className="login-glow" aria-hidden="true">
          <div className="jarvis-orb">
            <span className="jarvis-orb-core" />
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="login-card">
          <span className="login-brand">
            FOCUS <b>365</b>
          </span>
          <span className="login-label">YOUR PRIVATE WORKSPACE</span>
          <h1>{account?.configured ? 'Welcome back.' : 'Make this space yours.'}</h1>
          <p>
            {account?.configured
              ? 'Unlock your local workspace to continue.'
              : 'Create a local profile protected by your device’s secure credential storage.'}
          </p>
          {!account && authError && (
            <button
              className="button"
              onClick={() => {
                setAuthError('');
                void bridge
                  .request('auth.status')
                  .then((value) => {
                    const accountValue = value as {
                      configured: boolean;
                      unlocked: boolean;
                      displayName: string;
                    };
                    setAccount(accountValue);
                    setAuthName(accountValue.displayName);
                  })
                  .catch((reason) =>
                    setAuthError(reason instanceof Error ? reason.message : 'Account check failed'),
                  );
              }}
            >
              Retry account check
            </button>
          )}
          <form onSubmit={(event) => void submitAuth(event)}>
            {!account?.configured && (
              <label>
                Your name
                <input
                  autoComplete="nickname"
                  required
                  maxLength={60}
                  value={authName}
                  onChange={(event) => setAuthName(event.target.value)}
                  placeholder="Name for this device"
                />
              </label>
            )}
            <label>
              {account?.configured ? 'Password' : 'Create password'}
              <input
                autoComplete={account?.configured ? 'current-password' : 'new-password'}
                type="password"
                required
                minLength={account?.configured ? 1 : 8}
                maxLength={256}
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                placeholder={account?.configured ? 'Your local password' : 'At least 8 characters'}
              />
            </label>
            {authError && (
              <p role="alert" className="login-error">
                {authError}
              </p>
            )}
            <button className="button primary" disabled={authBusy || !account}>
              {authBusy
                ? 'Please wait…'
                : account?.configured
                  ? 'Unlock workspace'
                  : 'Create local account'}
            </button>
          </form>
          <small>
            This is an on-device account lock. Your productivity data remains stored locally and is
            not cloud-synced.
          </small>
        </div>
      </main>
    );
  if (!data)
    return (
      <div className="loading-screen">
        <div className="brand-mark">
          <Command size={28} />
        </div>
        <h1>
          FOCUS <span>365</span>
        </h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="button primary" onClick={() => void refresh()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <div className="loading-bar" />
            <p>Making space for a productive day…</p>
          </>
        )}
      </div>
    );
  const activeTab = tabs.find((t) => t.id === tab)!,
    todayDay = data.days.find((d) => d.date === localDate()),
    activeTimer = data.sessions.find((s) => s.status === 'running' || s.status === 'paused');
  const askAboutNote = (note: Note) => {
    setChatAttachment({ id: note.id, key: Date.now() });
    setChatOpen(true);
  };
  const goFocus = (task?: Task) => {
    setFocusTask(task ?? null);
    setTab('focus');
  };
  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setTab('tasks');
          }}
          aria-label="FOCUS 365 home"
        >
          <span className="brand-mark">
            <Command size={23} strokeWidth={2.2} />
          </span>
          <span className="brand-name">
            FOCUS <b>365</b>
            <small>MAKE EVERY DAY COUNT</small>
          </span>
        </a>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Main navigation">
          {tabs.map((t) => (
            <button
              key={t.id}
              title={collapsed ? t.label : undefined}
              className={`nav-item ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={19} />
              <span>{t.label}</span>
              {tab === t.id ? (
                <i />
              ) : t.id === 'focus' && activeTimer ? (
                <span className="nav-running" />
              ) : null}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="journey-mini">
            <div>
              <span className="mini-leaf">
                <Leaf size={17} />
              </span>
              <strong>A better you, daily.</strong>
            </div>
            <p>
              Not a perfect year.
              <br />A year of showing up.
            </p>
            <Progress value={todayDay?.percent ?? 0} />
            <span>
              Today’s progress<strong>{todayDay?.percent ?? 0}%</strong>
            </span>
          </div>
          <button className="nav-item settings-nav" onClick={() => setSettings('appearance')}>
            <SettingsIcon size={18} />
            <span>Settings & preferences</span>
          </button>
          <div className="profile">
            <div className="avatar">
              Y<span />
            </div>
            <div>
              <strong>{authName || 'Your personal space'}</strong>
              <span>One day at a time</span>
            </div>
            {window.focus365 ? (
              <button
                className="icon-button"
                aria-label="Lock local account"
                title="Lock workspace"
                onClick={async () => {
                  await bridge.request('auth.lock');
                  setAccount((old) => (old ? { ...old, unlocked: false } : old));
                  setAuthPassword('');
                }}
              >
                <ShieldCheck size={15} />
              </button>
            ) : (
              <ShieldCheck size={15} />
            )}
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button collapse-control"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <span>My workspace</span>
            <ChevronRight size={13} />
            <strong>{activeTab.label}</strong>
          </div>
          <div className="topbar-right">
            <button
              className={`button ask-focus-button ${chatOpen ? 'is-open' : ''}`}
              onClick={() => setChatOpen(!chatOpen)}
              aria-expanded={chatOpen}
              aria-label={chatOpen ? 'Close local assistant' : 'Open local assistant'}
            >
              <MessageCircle size={15} />
              Ask Focus<span>LOCAL AI</span>
            </button>
            <span className="offline-indicator">
              <span className="status-dot" />
              All changes saved locally
            </span>
            <i />
            <CalendarDays size={15} />
            <span>
              {new Date().toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
            <button
              className="topbar-avatar"
              title="Open preferences"
              onClick={() => setSettings('appearance')}
            >
              Y
            </button>
          </div>
        </div>
        <main className="main-content">
          {tab === 'jarvis' && (
            <section className="jarvis-home" aria-labelledby="jarvis-title">
              <div className="jarvis-eyebrow">
                <span className="status-dot" /> YOUR PERSONAL COMMAND CENTER
              </div>
              <div className="jarvis-hero">
                <div className="jarvis-orb-wrap" aria-hidden="true">
                  <div className="jarvis-orb">
                    <span className="jarvis-orb-core" />
                    <i />
                    <i />
                    <i />
                  </div>
                  <div className="jarvis-orbit orbit-one" />
                  <div className="jarvis-orbit orbit-two" />
                </div>
                <div className="jarvis-intro">
                  <span className="jarvis-kicker">FOCUS 365 · INTELLIGENCE</span>
                  <h1 id="jarvis-title">
                    A clearer mind.
                    <br />
                    <em>A more intentional day.</em>
                  </h1>
                  <p>
                    Your private AI workspace, connected to your notes and daily rhythm. Ask Focus
                    is powered by your selected local model.
                  </p>
                  <button
                    className="button primary jarvis-launch"
                    onClick={() => setChatOpen(true)}
                  >
                    <MessageCircle size={16} /> Open Ask Focus <ArrowUpRight size={14} />
                  </button>
                  <span className="jarvis-local-note">
                    <ShieldCheck size={13} /> On-device assistant · Your data stays on this device
                  </span>
                </div>
              </div>
              <div className="jarvis-status-row">
                <article className="jarvis-stat">
                  <span>FOR TODAY</span>
                  <strong>{data.tasks.filter((task) => task.date === localDate()).length}</strong>
                  <small>tasks on your list</small>
                  <button onClick={() => setTab('tasks')}>
                    View tasks <ArrowUpRight size={12} />
                  </button>
                </article>
                <article className="jarvis-stat">
                  <span>YOUR DIRECTION</span>
                  <strong>{data.goals.filter((goal) => goal.status === 'active').length}</strong>
                  <small>active goals</small>
                  <button onClick={() => setTab('goals')}>
                    Explore goals <ArrowUpRight size={12} />
                  </button>
                </article>
                <article className="jarvis-stat">
                  <span>FOCUS RHYTHM</span>
                  <strong>{activeTimer ? 'In session' : 'Ready'}</strong>
                  <small>
                    {activeTimer ? 'A focus timer is running' : 'Make room for deep work'}
                  </small>
                  <button onClick={() => setTab('focus')}>
                    {activeTimer ? 'Return to session' : 'Start a session'}{' '}
                    <ArrowUpRight size={12} />
                  </button>
                </article>
              </div>
              <div className="jarvis-capability-note">
                <Sparkles size={15} />
                <span>
                  <strong>Built for thoughtful assistance.</strong> Jarvis currently opens the same
                  Ask Focus conversations and local AI. It does not yet take actions on your behalf
                  or connect to third-party services.
                </span>
              </div>
            </section>
          )}
          {tab === 'tasks' && (
            <Tasks
              data={data}
              date={date}
              setDate={setDate}
              onFocus={goFocus}
              onGoals={() => setTab('goals')}
            />
          )}
          {tab === 'goals' && <Goals data={data} />}
          {tab === 'focus' && (
            <Focus data={data} initialTask={focusTask} onSettings={() => setSettings('focus')} />
          )}
          {tab === 'progress' && (
            <Dashboard
              data={data}
              onDate={(d) => {
                setDate(d);
                setTab('tasks');
              }}
            />
          )}
          <div hidden={tab !== 'notes'}>
            <Notes notes={data.notes} onAsk={askAboutNote} />
          </div>
          <footer className="app-footer">
            <span>
              <span className="footer-brand">FOCUS 365</span>
              <span className="footer-dot">·</span>Build a life you don’t need a break from.
            </span>
            <span>
              <Leaf size={12} />A little better, every day.
            </span>
          </footer>
        </main>
      </div>
      <ChatAssistant
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        notes={data.notes}
        attachment={chatAttachment}
      />
      {settings && <Settings data={data} initial={settings} onClose={() => setSettings(null)} />}
      {(error || message) && (
        <div className={`toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>
          {error ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
          <span>{error || message}</span>
          <button className="icon-button" aria-label="Dismiss notification" onClick={clear}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
