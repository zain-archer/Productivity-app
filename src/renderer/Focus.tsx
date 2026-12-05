import { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Clock3,
  CheckCircle2,
  Flame,
  Headphones,
  ArrowUpRight,
  Settings2,
} from 'lucide-react';
import { useApp } from './store';
import {
  remaining,
  formatMinutes,
  localDate,
  type State,
  type Task,
  type Session,
} from '../shared/domain';
import { Field, Modal, Stat } from './components';
export function Focus({
  data,
  initialTask,
  onSettings,
}: {
  data: State;
  initialTask: Task | null;
  onSettings: () => void;
}) {
  const { run, busy } = useApp(),
    active = data.sessions.find((s) => s.status === 'running' || s.status === 'paused');
  const [kind, setKind] = useState<Session['kind']>('focus'),
    [taskId, setTaskId] = useState(initialTask?.id ?? ''),
    [goalId, setGoalId] = useState(initialTask?.goalId ?? ''),
    [custom, setCustom] = useState(data.preferences.focus),
    [now, setNow] = useState(Date.now()),
    [reset, setReset] = useState(false);
  useEffect(() => setCustom(data.preferences.focus), [data.preferences.focus]);
  useEffect(() => {
    const handle = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(handle);
  }, []);
  const chosenKind = active?.kind ?? kind,
    duration =
      active?.durationMs ??
      (kind === 'focus'
        ? custom >= 1 && custom <= 240
          ? custom
          : data.preferences.focus
        : data.preferences[kind]) * 60000,
    ms = active ? remaining(active, now) : duration,
    seconds = Math.ceil(ms / 1000),
    progress = 1 - ms / duration;
  const todaySessions = data.sessions.filter(
      (s) =>
        s.status === 'completed' &&
        s.kind === 'focus' &&
        localDate(new Date(s.endedAt!)) === localDate(),
    ),
    minutes = todaySessions.reduce((a, s) => a + s.durationMs / 60000, 0),
    history = data.sessions
      .filter((s) => s.status === 'completed')
      .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const currentTask = data.tasks.find((t) => t.id === (active ? active.taskId : taskId));
  return (
    <>
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <span className="live-dot" /> LESS NOISE. MORE MEANING.
          </div>
          <h1>
            This moment is yours<span>.</span>
          </h1>
          <p>One task. Your full attention. That’s where progress happens.</p>
        </div>
        <button className="button" onClick={onSettings}>
          <Settings2 size={16} />
          Timer settings
        </button>
      </header>
      <div className="focus-layout">
        <section className="panel focus-main">
          <div className="focus-topline">
            <span>
              <Headphones size={16} /> YOUR FOCUS SPACE
            </span>
            <span className="local-badge">
              <span className="status-dot" />
              {active?.status === 'running'
                ? 'Session in progress'
                : active?.status === 'paused'
                  ? 'Session paused'
                  : 'Ready when you are'}
            </span>
          </div>
          <div className="segmented timer-modes">
            {(['focus', 'short', 'long'] as const).map((k) => (
              <button
                key={k}
                disabled={!!active}
                className={chosenKind === k ? 'active' : ''}
                onClick={() => setKind(k)}
              >
                {k === 'focus' ? 'Pomodoro' : k === 'short' ? 'Short break' : 'Long break'}
              </button>
            ))}
          </div>
          <div className="timer-circle">
            <svg viewBox="0 0 320 320" aria-hidden="true">
              <circle className="timer-track" cx="160" cy="160" r="148" />
              <circle
                className="timer-progress"
                cx="160"
                cy="160"
                r="148"
                strokeDasharray={930}
                strokeDashoffset={930 * (1 - progress)}
              />
            </svg>
            <div className="timer-center">
              <span className="timer-caption">
                {chosenKind === 'focus' ? 'TIME TO FOCUS' : 'TIME TO RECHARGE'}
              </span>
              <div className="timer-digits" role="timer" aria-label="Remaining time">
                {String(Math.floor(seconds / 60)).padStart(2, '0')}
                <span>:</span>
                {String(seconds % 60).padStart(2, '0')}
              </div>
              <span className="timer-subtitle">
                {active?.status === 'paused'
                  ? 'Take a breath. Your place is saved.'
                  : active?.status === 'running'
                    ? 'You’re doing something that matters.'
                    : 'A small commitment. A meaningful step.'}
              </span>
            </div>
          </div>
          <div className="current-focus">
            <span>CURRENT FOCUS</span>
            <strong>
              {currentTask?.title ??
                (chosenKind === 'focus'
                  ? 'Make time for what matters'
                  : 'Step away and refresh your mind')}
            </strong>
          </div>
          <div className="timer-actions">
            <button
              className="button start-button primary"
              disabled={
                busy ||
                (!active &&
                  kind === 'focus' &&
                  (!Number.isFinite(custom) || custom < 1 || custom > 240))
              }
              onClick={() =>
                void (active
                  ? run(active.status === 'running' ? 'timer.pause' : 'timer.resume')
                  : run('timer.start', {
                      kind,
                      taskId: taskId || null,
                      goalId: goalId || null,
                      durationMinutes: kind === 'focus' ? custom : data.preferences[kind],
                    }))
              }
            >
              {active?.status === 'running' ? (
                <Pause size={18} />
              ) : (
                <Play size={18} fill="currentColor" />
              )}
              {active?.status === 'running'
                ? 'Pause session'
                : active?.status === 'paused'
                  ? 'Resume session'
                  : 'Start session'}
            </button>
            <button
              className="button reset-button"
              title="Reset timer"
              aria-label="Reset timer"
              disabled={!active}
              onClick={() => setReset(true)}
            >
              <RotateCcw size={19} />
            </button>
          </div>
          <div className="focus-selectors">
            <Field label="Select a task">
              <select
                disabled={!!active}
                value={active ? (active.taskId ?? '') : taskId}
                onChange={(e) => {
                  setTaskId(e.target.value);
                  const task = data.tasks.find((t) => t.id === e.target.value);
                  setGoalId(task?.goalId ?? '');
                }}
              >
                <option value="">Free focus — no task</option>
                {data.tasks
                  .filter((t) => !t.completed || t.id === taskId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Associated goal">
              <select
                disabled={!!active}
                value={active ? (active.goalId ?? '') : goalId}
                onChange={(e) => setGoalId(e.target.value)}
              >
                <option value="">No associated goal</option>
                {data.goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </Field>
            {kind === 'focus' && !active && (
              <Field label="Focus duration (minutes)">
                <input
                  aria-label="Focus duration (minutes)"
                  type="number"
                  min="1"
                  max="240"
                  value={custom}
                  onChange={(e) => setCustom(Number(e.target.value))}
                />
              </Field>
            )}
          </div>
          <div className="timer-tip">
            <span className="status-dot" />
            Your timer stays with you, even when you switch tabs or minimize.
          </div>
        </section>
        <aside className="focus-side">
          <div className="section-title">
            <h2>Today’s focus</h2>
            <span className="date-tag">
              {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </span>
          </div>
          <Stat
            label="Focused time"
            value={formatMinutes(minutes)}
            icon={<Clock3 size={19} />}
            note="Time invested in yourself"
          />
          <Stat
            label="Completed sessions"
            value={todaySessions.length.toString().padStart(2, '0')}
            icon={<CheckCircle2 size={19} />}
            note="Every session is a small win"
            color="blue"
          />
          <div className="focus-guidance">
            <Flame size={23} />
            <h3>Protect your attention.</h3>
            <p>
              Close the extra tabs. Silence your phone. You don’t need more time — just a little
              more focus.
            </p>
            <span>
              YOU’VE GOT THIS <ArrowUpRight size={13} />
            </span>
          </div>
        </aside>
      </div>
      <section className="panel session-history">
        <div className="panel-header">
          <div>
            <h2>
              Session history <span className="count-badge">{history.length}</span>
            </h2>
            <p>A record of the time you made count.</p>
          </div>
          <Clock3 size={18} />
        </div>
        {!history.length ? (
          <p className="history-empty">
            Your completed sessions will appear here. Start with one focused moment.
          </p>
        ) : (
          <div className="history-table">
            <div className="history-row table-heading">
              <span>Session</span>
              <span>Task / Goal</span>
              <span>Duration</span>
              <span>Completed</span>
            </div>
            {history.slice(0, 100).map((s) => (
              <div className="history-row" key={s.id}>
                <span>
                  <span className={`status-dot ${s.kind === 'focus' ? '' : 'blue-dot'}`} />
                  {s.kind === 'focus'
                    ? 'Focus session'
                    : s.kind === 'short'
                      ? 'Short break'
                      : 'Long break'}
                </span>
                <span>
                  {data.tasks.find((t) => t.id === s.taskId)?.title ??
                    data.goals.find((g) => g.id === s.goalId)?.title ??
                    'Personal focus'}
                </span>
                <span>{formatMinutes(s.durationMs / 60000)}</span>
                <span>
                  {new Date(s.endedAt!).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      {reset && (
        <Modal
          title="Reset your session?"
          subtitle="This session will be cancelled. Incomplete focus time won’t count towards your statistics."
          onClose={() => setReset(false)}
        >
          <div className="modal-footer">
            <button className="button" onClick={() => setReset(false)}>
              Keep going
            </button>
            <button
              className="button destructive"
              onClick={async () => {
                if (await run('timer.reset')) setReset(false);
              }}
            >
              Reset session
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
