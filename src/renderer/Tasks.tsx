import { useMemo, useState } from 'react';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  List,
  Clock3,
  Search,
  SlidersHorizontal,
  CheckCheck,
  Flag,
  Repeat2,
  Target,
  Trash2,
  Pencil,
  ArrowRight,
  Sun,
  CheckCircle2,
  LayoutList,
} from 'lucide-react';
import { useApp } from './store';
import { CheckButton, Empty, Field, Modal, Progress, Stat } from './components';
import { localDate, shiftDate, taskSchema, type Task, type State } from '../shared/domain';
export function TaskEditor({
  task,
  date,
  onClose,
}: {
  task?: Task;
  date: string;
  onClose: () => void;
}) {
  const { data, run, busy } = useApp();
  const [form, setForm] = useState<Task>(
    task ?? {
      id: crypto.randomUUID(),
      title: '',
      description: '',
      date,
      start: null,
      end: null,
      deadline: null,
      priority: 'medium',
      completed: false,
      goalId: null,
      recurring: false,
      seriesId: null,
      createdAt: Date.now(),
    },
  );
  const [error, setError] = useState('');
  const update = <K extends keyof Task>(key: K, value: Task[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  return (
    <Modal
      title={task ? 'Edit task' : 'A little closer to your goals.'}
      subtitle={
        task ? 'Make your plan work for you.' : 'Add a task and give your day some direction.'
      }
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = taskSchema.safeParse(form);
          if (!parsed.success) {
            setError(parsed.error.issues[0].message);
            return;
          }
          if (await run('task.save', parsed.data)) onClose();
        }}
      >
        <div className="form-grid">
          <Field label="Task title" wide>
            <input
              autoFocus
              required
              maxLength={160}
              placeholder="What would you like to accomplish?"
              value={form.title}
              onChange={(e) => update('title', e.target.value)}
            />
          </Field>
          <Field label="Description" wide>
            <textarea
              placeholder="Add a little context…"
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
            />
          </Field>
          <Field label="Date">
            <input
              required
              type="date"
              value={form.date}
              onChange={(e) => update('date', e.target.value)}
            />
          </Field>
          <Field label="Priority">
            <select
              value={form.priority}
              onChange={(e) => update('priority', e.target.value as Task['priority'])}
            >
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
          </Field>
          <Field label="Start time">
            <input
              type="time"
              value={form.start ?? ''}
              onChange={(e) => update('start', e.target.value || null)}
            />
          </Field>
          <Field label="End time">
            <input
              type="time"
              value={form.end ?? ''}
              onChange={(e) => update('end', e.target.value || null)}
            />
          </Field>
          <Field label="Linked goal">
            <select
              value={form.goalId ?? ''}
              onChange={(e) => update('goalId', e.target.value || null)}
            >
              <option value="">No linked goal</option>
              {data?.goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Deadline (optional)">
            <input
              type="date"
              value={form.deadline ?? ''}
              onChange={(e) => update('deadline', e.target.value || null)}
            />
          </Field>
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.recurring}
            onChange={(e) => update('recurring', e.target.checked)}
          />
          <Repeat2 size={16} /> Repeat every day from this date
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            <Plus size={16} />
            {task ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Tasks({
  data,
  date,
  setDate,
  onFocus,
  onGoals,
}: {
  data: State;
  date: string;
  setDate: (date: string) => void;
  onFocus: (task?: Task) => void;
  onGoals: () => void;
}) {
  const { run } = useApp();
  const [editing, setEditing] = useState<Task | 'new' | null>(null),
    [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [view, setView] = useState<'list' | 'timeline'>('list'),
    [deleting, setDeleting] = useState<Task | null>(null),
    [priority, setPriority] = useState(false);
  const today = localDate(),
    tasks = data.tasks.filter((t) => t.date === date),
    done = tasks.filter((t) => t.completed).length,
    percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const visible = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            (filter === 'all' || (filter === 'completed' ? t.completed : !t.completed)) &&
            t.title.toLowerCase().includes(search.toLowerCase()) &&
            (!priority || t.priority === 'high'),
        )
        .sort(
          (a, b) =>
            (view === 'list' ? Number(a.completed) - Number(b.completed) : 0) ||
            (a.start ?? '99').localeCompare(b.start ?? '99') ||
            a.createdAt - b.createdAt,
        ),
    [tasks, filter, search, priority, view],
  );
  const activeGoals = data.goals.filter((g) => g.status === 'active');
  return (
    <>
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <span className="live-dot" /> YOUR DAILY COMMAND CENTER
          </div>
          <h1>
            Small steps. Meaningful progress<span>.</span>
          </h1>
          <p>Make space for what matters. Let’s make today count.</p>
        </div>
        <button className="button primary" onClick={() => setEditing('new')}>
          <Plus size={17} />
          Add task
        </button>
      </header>
      <div className="stats-grid">
        <Stat
          label="Total tasks"
          value={tasks.length.toString().padStart(2, '0')}
          icon={<LayoutList size={19} />}
          note="Your plan for the day"
        />
        <Stat
          label="Completed"
          value={done.toString().padStart(2, '0')}
          icon={<CheckCheck size={19} />}
          note={
            <>
              <span className="status-dot" />
              One step closer
            </>
          }
          color="blue"
        />
        <Stat
          label="Remaining"
          value={(tasks.length - done).toString().padStart(2, '0')}
          icon={<Clock3 size={19} />}
          note="One task at a time"
          color="orange"
        />
        <Stat
          label="Daily progress"
          value={
            <>
              {percent}
              <small>%</small>
            </>
          }
          icon={<Target size={19} />}
          note={<Progress value={percent} />}
          color="purple"
        />
      </div>
      <div className="tasks-layout">
        <section className="panel schedule-panel">
          <div className="panel-header">
            <div>
              <h2>
                Your daily plan <span className="count-badge">{tasks.length}</span>
              </h2>
              <p>A clear day starts with a clear plan.</p>
            </div>
            <div className="segmented icon-segment">
              <button
                title="List view"
                aria-label="List view"
                className={view === 'list' ? 'active' : ''}
                onClick={() => setView('list')}
              >
                <List size={17} />
              </button>
              <button
                title="Timeline view"
                aria-label="Timeline view"
                className={view === 'timeline' ? 'active' : ''}
                onClick={() => setView('timeline')}
              >
                <Clock3 size={17} />
              </button>
            </div>
          </div>
          <div className="calendar-header">
            <div className="calendar-title">
              <CalendarDays size={18} />
              <strong>
                {new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })}
              </strong>
              <input
                type="date"
                aria-label="Choose schedule date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
            </div>
            <div className="calendar-controls">
              <button className="today-button" onClick={() => setDate(today)}>
                Today
              </button>
              <button
                className="icon-button"
                aria-label="Previous week"
                onClick={() => setDate(shiftDate(date, -7))}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                className="icon-button"
                aria-label="Next week"
                onClick={() => setDate(shiftDate(date, 7))}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          <div className="week-strip">
            {Array.from({ length: 7 }, (_, i) => {
              const d = shiftDate(date, i - ((new Date(`${date}T12:00:00`).getDay() + 6) % 7));
              return (
                <button
                  key={d}
                  className={`${d === date ? 'selected' : ''} ${d === today ? 'is-today' : ''}`}
                  onClick={() => setDate(d)}
                >
                  <span>
                    {new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                  <strong>{Number(d.slice(-2))}</strong>
                  <i className={data.tasks.some((t) => t.date === d) ? 'has-tasks' : ''} />
                </button>
              );
            })}
          </div>
          <div className="task-toolbar">
            <div className="task-filters">
              {['all', 'pending', 'completed'].map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={filter === f ? 'active' : ''}
                >
                  {f === 'all' ? 'All tasks' : f[0].toUpperCase() + f.slice(1)}
                  <span>
                    {f === 'all' ? tasks.length : f === 'pending' ? tasks.length - done : done}
                  </span>
                </button>
              ))}
            </div>
            <div className="task-tools">
              <label className="search-box">
                <Search size={15} />
                <input
                  placeholder="Search tasks…"
                  aria-label="Search tasks"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button
                className={`icon-button ${priority ? 'tinted' : ''}`}
                title="Toggle high priority filter"
                aria-label="Filter high priority"
                aria-pressed={priority}
                onClick={() => setPriority(!priority)}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
          </div>
          <div className={`task-list ${view === 'timeline' ? 'timeline-view' : ''}`}>
            {visible.length === 0 ? (
              <Empty
                icon={<CheckCircle2 size={28} />}
                heading={tasks.length ? 'A little breathing room.' : 'A fresh day. A clear mind.'}
                body={
                  tasks.length
                    ? 'No tasks match this view. Try a different filter.'
                    : 'Your next step starts here. Add your first task and make it a meaningful one.'
                }
                action={tasks.length ? undefined : () => setEditing('new')}
                label="Add your first task"
              />
            ) : (
              visible.map((task) => (
                <div key={task.id} className={`task-row ${task.completed ? 'is-complete' : ''}`}>
                  {view === 'timeline' && (
                    <span className="timeline-time">{task.start ?? 'Anytime'}</span>
                  )}
                  <CheckButton
                    checked={task.completed}
                    label={`${task.completed ? 'Reopen' : 'Complete'} ${task.title}`}
                    onClick={() => void run('task.save', { ...task, completed: !task.completed })}
                  />
                  <div className="task-content">
                    <button className="task-title" onClick={() => setEditing(task)}>
                      {task.title}
                      {task.recurring && <Repeat2 size={13} />}
                    </button>
                    {task.description && <p>{task.description}</p>}
                    <div className="task-meta">
                      {task.start && (
                        <span>
                          <Clock3 size={12} />
                          {task.start}
                          {task.end && ` – ${task.end}`}
                        </span>
                      )}
                      {task.goalId && (
                        <span className="goal-label">
                          <Target size={12} />
                          {data.goals.find((g) => g.id === task.goalId)?.title}
                        </span>
                      )}
                      {task.deadline && <span>Due {task.deadline}</span>}
                    </div>
                  </div>
                  <span className={`priority priority-${task.priority}`}>
                    <Flag size={11} />
                    {task.priority}
                  </span>
                  <div className="row-actions">
                    <button
                      className="icon-button"
                      title="Focus on task"
                      aria-label={`Focus on ${task.title}`}
                      onClick={() => onFocus(task)}
                    >
                      <Clock3 size={15} />
                    </button>
                    <button
                      className="icon-button"
                      title="Edit task"
                      aria-label={`Edit ${task.title}`}
                      onClick={() => setEditing(task)}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      className="icon-button danger"
                      title="Delete task"
                      aria-label={`Delete ${task.title}`}
                      onClick={() => setDeleting(task)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <button className="add-task-row" onClick={() => setEditing('new')}>
            <Plus size={17} />
            Add a new task<span>Make your next move</span>
          </button>
          <div className="list-footer">
            <span>
              <span className="status-dot" />
              {date === today
                ? 'Today'
                : new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}{' '}
              · {done} of {tasks.length} tasks completed
            </span>
            <span>Progress, not perfection.</span>
          </div>
        </section>
        <aside className="daily-aside">
          <div className="focus-invitation">
            <div className="aside-eyebrow">
              <span className="tiny-spark">✧</span> A LITTLE FOCUS GOES A LONG WAY
            </div>
            <div className="mini-timer">
              <Clock3 size={33} strokeWidth={1.3} />
            </div>
            <h2>One thing at a time.</h2>
            <p>
              Turn down the noise.
              <br />
              Give your next task your full attention.
            </p>
            <button className="button primary" onClick={() => onFocus()}>
              Start a focus session
              <ArrowRight size={16} />
            </button>
            <span className="focus-footnote">25 minutes. Just you and your goal.</span>
          </div>
          <div className="panel goals-glance">
            <div className="aside-title">
              <h3>Eyes on the bigger picture</h3>
              <Target size={17} />
            </div>
            <p>Today’s effort. Tomorrow’s progress.</p>
            {activeGoals.slice(0, 3).map((g) => (
              <button className="glance-goal" key={g.id} onClick={onGoals}>
                <div>
                  <span>{g.title}</span>
                  <strong>{Math.round((g.current / g.target) * 100)}%</strong>
                </div>
                <Progress value={(g.current / g.target) * 100} />
              </button>
            ))}
            {!activeGoals.length && (
              <div className="glance-empty">
                <span>What are you working towards?</span>
                <button className="text-link" onClick={onGoals}>
                  Set your first goal <ArrowRight size={14} />
                </button>
              </div>
            )}
            {activeGoals.length > 0 && (
              <button className="text-link" onClick={onGoals}>
                View all goals
                <ArrowRight size={14} />
              </button>
            )}
          </div>
          <div className="quote-card">
            <Sun size={21} />
            <blockquote>
              “You don’t have to be extreme.
              <br />
              Just consistent.”
            </blockquote>
            <span>YOUR DAILY REMINDER</span>
          </div>
        </aside>
      </div>
      {editing && (
        <TaskEditor
          task={editing === 'new' ? undefined : editing}
          date={date}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Modal
          title="Delete this task?"
          subtitle="This will remove the task and recalculate this day’s progress."
          onClose={() => setDeleting(null)}
        >
          <p className="confirm-copy">{deleting.title}</p>
          <div className="modal-footer">
            <button className="button" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            {deleting.seriesId && (
              <button
                className="button destructive"
                onClick={async () => {
                  if (await run('task.delete', { id: deleting.id, series: true }))
                    setDeleting(null);
                }}
              >
                Delete entire series
              </button>
            )}
            <button
              className="button destructive"
              onClick={async () => {
                if (await run('task.delete', { id: deleting.id })) setDeleting(null);
              }}
            >
              Delete task
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
