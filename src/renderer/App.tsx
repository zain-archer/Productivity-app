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
    [tab, setTab] = useState<Tab>('tasks'),
    [date, setDate] = useState(localDate()),
    [settings, setSettings] = useState<string | null>(null),
    [focusTask, setFocusTask] = useState<Task | null>(null),
    [collapsed, setCollapsed] = useState(false),
    [chatOpen, setChatOpen] = useState(false),
    [chatAttachment, setChatAttachment] = useState<{ id: string; key: number } | null>(null);
  useEffect(() => {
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
              <strong>Your personal space</strong>
              <span>One day at a time</span>
            </div>
            <ShieldCheck size={15} />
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
