import { useState } from 'react';
import {
  Plus,
  Target,
  Flag,
  CalendarDays,
  ArrowUpRight,
  Trash2,
  Pencil,
  CheckCircle2,
  Layers,
  Check,
  Link2,
} from 'lucide-react';
import { useApp } from './store';
import { CheckButton, Empty, Field, Modal, Progress, Stat } from './components';
import {
  goalSchema,
  localDate,
  shiftDate,
  type Goal,
  type State,
  type Milestone,
} from '../shared/domain';
function GoalEditor({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const { run, busy } = useApp();
  const [form, setForm] = useState<Goal>(
      goal ?? {
        id: crypto.randomUUID(),
        title: '',
        description: '',
        category: 'Personal',
        startDate: localDate(),
        deadline: shiftDate(localDate(), 90),
        target: 100,
        current: 0,
        unit: 'steps',
        status: 'active',
        createdAt: Date.now(),
      },
    ),
    [error, setError] = useState('');
  const update = <K extends keyof Goal>(key: K, value: Goal[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  return (
    <Modal
      title={goal ? 'Edit your goal' : 'Give your ambition a direction.'}
      subtitle="Big things happen one small step at a time."
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = goalSchema.safeParse(form);
          if (!parsed.success) {
            setError(parsed.error.issues[0].message);
            return;
          }
          if (await run('goal.save', parsed.data)) onClose();
        }}
      >
        <div className="form-grid">
          <Field label="Goal title" wide>
            <input
              required
              maxLength={160}
              value={form.title}
              placeholder="What do you want to achieve?"
              onChange={(e) => update('title', e.target.value)}
            />
          </Field>
          <Field label="Description" wide>
            <textarea
              value={form.description}
              placeholder="Why does this matter to you?"
              onChange={(e) => update('description', e.target.value)}
            />
          </Field>
          <Field label="Category">
            <input
              list="categories"
              value={form.category}
              onChange={(e) => update('category', e.target.value)}
            />
            <datalist id="categories">
              <option>Personal</option>
              <option>Career</option>
              <option>Learning</option>
              <option>Health</option>
              <option>Finance</option>
            </datalist>
          </Field>
          <Field label="Status">
            <select
              value={form.status}
              onChange={(e) => update('status', e.target.value as Goal['status'])}
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
          <Field label="Start date">
            <input
              required
              type="date"
              value={form.startDate}
              onChange={(e) => update('startDate', e.target.value)}
            />
          </Field>
          <Field label="Target date">
            <input
              required
              type="date"
              value={form.deadline}
              onChange={(e) => update('deadline', e.target.value)}
            />
          </Field>
          <Field label="Current progress">
            <input
              required
              type="number"
              min="0"
              step="any"
              value={form.current}
              onChange={(e) => update('current', Number(e.target.value))}
            />
          </Field>
          <Field label="Target progress">
            <input
              required
              type="number"
              min="0.01"
              step="any"
              value={form.target}
              onChange={(e) => update('target', Number(e.target.value))}
            />
          </Field>
          <Field label="Unit of measurement" wide>
            <input
              value={form.unit}
              placeholder="e.g. books, kilometers, chapters"
              onChange={(e) => update('unit', e.target.value)}
            />
          </Field>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {goal ? 'Save changes' : 'Create goal'}
            <ArrowUpRight size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
function GoalDetails({
  goal,
  data,
  onClose,
  onEdit,
}: {
  goal: Goal;
  data: State;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { run } = useApp();
  const [title, setTitle] = useState(''),
    [deletingMilestone, setDeletingMilestone] = useState<Milestone | null>(null);
  const milestones = data.milestones.filter((m) => m.goalId === goal.id),
    tasks = data.tasks.filter((t) => t.goalId === goal.id);
  if (deletingMilestone)
    return (
      <Modal
        title="Delete this milestone?"
        subtitle="This cannot be undone. Your measurable goal progress won’t be changed."
        onClose={() => setDeletingMilestone(null)}
      >
        <p className="confirm-copy">{deletingMilestone.title}</p>
        <div className="modal-footer">
          <button className="button" onClick={() => setDeletingMilestone(null)}>
            Keep milestone
          </button>
          <button
            className="button destructive"
            onClick={async () => {
              if (await run('milestone.delete', { id: deletingMilestone.id }))
                setDeletingMilestone(null);
            }}
          >
            Delete milestone
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal
      title={goal.title}
      subtitle={goal.description || 'Your path, one milestone at a time.'}
      onClose={onClose}
    >
      <div className="goal-detail-progress">
        <span>
          {goal.current} / {goal.target} {goal.unit}
        </span>
        <strong>{Math.round((goal.current / goal.target) * 100)}%</strong>
      </div>
      <Progress value={(goal.current / goal.target) * 100} />
      <div className="detail-section">
        <div className="aside-title">
          <h3>Milestones</h3>
          <span>
            {milestones.filter((m) => m.completed).length} completed ·{' '}
            {milestones.filter((m) => !m.completed).length} remaining
          </span>
        </div>
        {milestones.map((m) => (
          <div className="milestone-row" key={m.id}>
            <CheckButton
              checked={m.completed}
              label={`Complete milestone ${m.title}`}
              onClick={() => void run('milestone.save', { ...m, completed: !m.completed })}
            />
            <span className={m.completed ? 'strike' : ''}>{m.title}</span>
            <button
              className="icon-button danger"
              aria-label={`Delete milestone ${m.title}`}
              onClick={() => setDeletingMilestone(m)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <form
          className="inline-add"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              title.trim() &&
              (await run('milestone.save', {
                id: crypto.randomUUID(),
                goalId: goal.id,
                title,
                completed: false,
              }))
            )
              setTitle('');
          }}
        >
          <input
            aria-label="New milestone"
            placeholder="Define your next milestone…"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="button" title="Add milestone">
            <Plus size={17} />
          </button>
        </form>
      </div>
      <div className="detail-section">
        <h3>
          <Link2 size={16} /> Associated tasks <span className="count-badge">{tasks.length}</span>
        </h3>
        {tasks.length ? (
          tasks.map((t) => (
            <div className="linked-task" key={t.id}>
              <CheckCircle2 size={15} className={t.completed ? 'accent-text' : 'muted'} />
              <span>{t.title}</span>
              <small>{t.date}</small>
            </div>
          ))
        ) : (
          <p className="muted">Link a daily task to this goal in the task editor.</p>
        )}
      </div>
      <div className="modal-footer">
        <button className="button primary" onClick={onEdit}>
          <Pencil size={15} />
          Edit goal & progress
        </button>
      </div>
    </Modal>
  );
}
export function Goals({ data }: { data: State }) {
  const [editing, setEditing] = useState<Goal | 'new' | null>(null),
    [detail, setDetail] = useState<string | null>(null),
    [deleting, setDeleting] = useState<Goal | null>(null),
    [filter, setFilter] = useState('all');
  const { run } = useApp();
  const active = data.goals.filter((g) => g.status === 'active').length,
    completed = data.goals.filter((g) => g.status === 'completed').length;
  const selected = data.goals.find((g) => g.id === detail);
  return (
    <>
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <span className="live-dot" /> THE BIGGER PICTURE
          </div>
          <h1>
            Good things take direction<span>.</span>
          </h1>
          <p>Turn your someday into a plan. Keep your purpose in view.</p>
        </div>
        <button className="button primary" onClick={() => setEditing('new')}>
          <Plus size={17} />
          Create goal
        </button>
      </header>
      <div className="stats-grid">
        <Stat
          label="Active goals"
          value={active.toString().padStart(2, '0')}
          icon={<Target size={19} />}
          note="Your current commitments"
        />
        <Stat
          label="Completed goals"
          value={completed.toString().padStart(2, '0')}
          icon={<CheckCircle2 size={19} />}
          note="Celebrate how far you’ve come"
          color="blue"
        />
        <Stat
          label="Milestones reached"
          value={data.milestones.filter((m) => m.completed).length}
          icon={<Flag size={19} />}
          note={`Of ${data.milestones.length} milestones defined`}
          color="orange"
        />
        <Stat
          label="Linked tasks"
          value={data.tasks.filter((t) => t.goalId).length}
          icon={<Layers size={19} />}
          note="Connecting action to purpose"
          color="purple"
        />
      </div>
      <div className="section-title">
        <div>
          <h2>
            Your goals <span className="count-badge">{data.goals.length}</span>
          </h2>
          <p>Not just a destination. A reason to show up.</p>
        </div>
        <div className="segmented">
          {['all', 'active', 'completed', 'paused'].map((f) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {!data.goals.filter((g) => filter === 'all' || g.status === filter).length ? (
        <div className="panel">
          <Empty
            icon={<Target size={30} />}
            heading={
              data.goals.length
                ? 'No goals in this view.'
                : 'What does your next chapter look like?'
            }
            body="Choose something that matters to you. Give it a goal, a deadline, and a first small step."
            action={() => setEditing('new')}
            label="Create your first goal"
          />
        </div>
      ) : (
        <div className="goals-grid">
          {data.goals
            .filter((g) => filter === 'all' || g.status === filter)
            .map((g) => {
              const ms = data.milestones.filter((m) => m.goalId === g.id),
                progress = Math.round((g.current / g.target) * 100);
              return (
                <article className="panel goal-card" key={g.id}>
                  <div className="goal-card-top">
                    <div className="goal-icon">
                      <Target size={22} />
                    </div>
                    <span className={`goal-status ${g.status}`}>
                      {g.status === 'completed' ? (
                        <Check size={12} />
                      ) : (
                        <span className="status-dot" />
                      )}
                      {g.status}
                    </span>
                    <div className="goal-card-actions">
                      <button
                        className="icon-button"
                        aria-label={`Edit ${g.title}`}
                        onClick={() => setEditing(g)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-button danger"
                        aria-label={`Delete ${g.title}`}
                        onClick={() => setDeleting(g)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <span className="goal-category">{g.category}</span>
                  <button className="goal-heading" onClick={() => setDetail(g.id)}>
                    {g.title}
                    <ArrowUpRight size={19} />
                  </button>
                  <p className="goal-description">
                    {g.description || 'Every small step moves you forward.'}
                  </p>
                  <div className="goal-detail-progress">
                    <span>
                      {g.current} / {g.target} {g.unit}
                    </span>
                    <strong>{progress}%</strong>
                  </div>
                  <Progress value={progress} />
                  <div className="goal-card-footer">
                    <span>
                      <CalendarDays size={13} />
                      {new Date(`${g.deadline}T12:00:00`).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                    <button onClick={() => setDetail(g.id)}>
                      <Flag size={13} />
                      {ms.filter((m) => m.completed).length}/{ms.length} milestones
                      <ArrowUpRight size={13} />
                    </button>
                  </div>
                </article>
              );
            })}
        </div>
      )}
      {editing && (
        <GoalEditor
          goal={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {selected && !editing && (
        <GoalDetails
          goal={selected}
          data={data}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setEditing(selected);
            setDetail(null);
          }}
        />
      )}
      {deleting && (
        <Modal
          title="Delete this goal?"
          subtitle="Milestones will be removed. Associated tasks and session history will be kept, but unlinked."
          onClose={() => setDeleting(null)}
        >
          <p className="confirm-copy">{deleting.title}</p>
          <div className="modal-footer">
            <button className="button" onClick={() => setDeleting(null)}>
              Keep goal
            </button>
            <button
              className="button destructive"
              onClick={async () => {
                if (await run('goal.delete', { id: deleting.id })) setDeleting(null);
              }}
            >
              Delete goal
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
