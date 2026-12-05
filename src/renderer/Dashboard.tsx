import { useMemo, useState } from 'react';
import {
  Activity,
  Target,
  CheckCheck,
  Clock3,
  Flame,
  Trophy,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { BarChart, Bar, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import {
  calendar365,
  formatMinutes,
  heatLevel,
  localDate,
  shiftDate,
  streaks,
  type State,
  type Daily,
} from '../shared/domain';
import { Progress, Stat } from './components';
export function Dashboard({ data, onDate }: { data: State; onDate: (date: string) => void }) {
  const today = localDate(),
    dates = calendar365(today),
    byDate = useMemo(() => new Map(data.days.map((d) => [d.date, d])), [data.days]),
    [selected, setSelected] = useState(today);
  const blank = (date: string): Daily => ({
      date,
      total: 0,
      completed: 0,
      minutes: 0,
      sessions: 0,
      percent: 0,
      taskTarget: 0,
      focusTarget: 0,
    }),
    day = byDate.get(selected) ?? blank(selected),
    streak = streaks(data.days, today),
    todayData = byDate.get(today) ?? blank(today);
  const weekly = Array.from(
      { length: 7 },
      (_, i) => byDate.get(shiftDate(today, i - 6)) ?? blank(shiftDate(today, i - 6)),
    ),
    monthly = Array.from(
      { length: new Date().getDate() },
      (_, i) => byDate.get(shiftDate(today, i - new Date().getDate() + 1)) ?? blank(''),
    );
  const average = (days: Daily[]) =>
      Math.round(days.reduce((a, d) => a + d.percent, 0) / days.length),
    totalMinutes = data.days.reduce((a, d) => a + d.minutes, 0),
    trackingElapsed = Math.max(
      0,
      Math.floor(
        (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${data.trackingStart}T12:00:00Z`)) /
          86400000,
      ),
    ),
    padding = (new Date(`${dates[0]}T12:00:00`).getDay() + 6) % 7;
  return (
    <>
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <span className="live-dot" /> A LITTLE BETTER, EVERY DAY
          </div>
          <h1>
            Your effort, made visible<span>.</span>
          </h1>
          <p>Consistency isn’t a single big moment. It’s all the little ones that add up.</p>
        </div>
        <span className="tracking-badge">
          <CalendarDays size={16} />
          Day {Math.min(365, trackingElapsed + 1)} of your journey
        </span>
      </header>
      <div className="stats-grid">
        <Stat
          label="Tasks completed"
          value={data.tasks.filter((t) => t.completed).length}
          icon={<CheckCheck size={19} />}
          note="Real work. Real progress."
        />
        <Stat
          label="Total focus time"
          value={formatMinutes(totalMinutes)}
          icon={<Clock3 size={19} />}
          note="Completed focus sessions only"
          color="blue"
        />
        <Stat
          label="Current streak"
          value={
            <>
              {streak.current}
              <small> days</small>
            </>
          }
          icon={<Flame size={19} />}
          note="Days with 100% completion"
          color="orange"
        />
        <Stat
          label="Longest streak"
          value={
            <>
              {streak.longest}
              <small> days</small>
            </>
          }
          icon={<Trophy size={19} />}
          note="Your personal best"
          color="purple"
        />
      </div>
      <section className="panel contribution-panel">
        <div className="panel-header">
          <div>
            <h2>
              A year of showing up <span className="subtle-badge">365 DAYS</span>
            </h2>
            <p>Small squares. A bigger story. Every day is a chance to begin again.</p>
          </div>
          <span className="activity-tag">
            <span className="status-dot" />
            {dates.filter((d) => (byDate.get(d)?.percent ?? 0) > 0).length} active days
          </span>
        </div>
        <div className="heatmap-scroll">
          <div
            className="heatmap-months"
            style={{
              gridTemplateColumns: `repeat(${Math.ceil((dates.length + padding) / 7)}, minmax(0, 1fr))`,
            }}
          >
            {dates.map((d, i) =>
              i === 0 || d.slice(5, 7) !== dates[i - 1].slice(5, 7) ? (
                <span key={d} style={{ gridColumn: Math.floor((i + padding) / 7) + 1 }}>
                  {new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short' })}
                </span>
              ) : null,
            )}
          </div>
          <div className="heatmap-with-labels">
            <div className="heatmap-weekdays">
              <span>Mon</span>
              <span>Wed</span>
              <span>Fri</span>
            </div>
            <div className="heatmap-grid" role="group" aria-label="365-day contribution graph">
              {Array.from({ length: padding }, (_, i) => (
                <i key={`pad-${i}`} />
              ))}
              {dates.map((date) => {
                const d = byDate.get(date) ?? blank(date);
                return (
                  <button
                    key={date}
                    className={`heat-cell heat-${heatLevel(d.percent)} ${selected === date ? 'selected' : ''}`}
                    aria-label={`${date}: ${d.percent}% complete, ${d.completed} of ${d.total} tasks, ${Math.round(d.minutes)} focused minutes, ${d.sessions} sessions`}
                    title={`${new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · ${d.percent}% · ${d.completed}/${d.total} tasks · ${Math.round(d.minutes)} min · ${d.sessions} sessions`}
                    onClick={() => setSelected(date)}
                  />
                );
              })}
            </div>
          </div>
          <div className="heatmap-bottom">
            <span>
              Showing{' '}
              {new Date(`${dates[0]}T12:00:00`).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}{' '}
              – today
            </span>
            <div>
              Less
              {[0, 1, 2, 3, 4].map((n) => (
                <i key={n} className={`heat-cell heat-${n}`} />
              ))}
              More
            </div>
          </div>
        </div>
        <div className="day-detail">
          <div className="day-detail-date">
            <div className="stat-icon green">
              <CalendarDays size={19} />
            </div>
            <div>
              <strong>
                {new Date(`${selected}T12:00:00`).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </strong>
              <span>
                {day.percent === 100
                  ? 'A day well spent. Nice work.'
                  : day.percent > 0
                    ? 'Every step forward counts.'
                    : 'A fresh page in your story.'}
              </span>
            </div>
          </div>
          <div className="day-detail-numbers">
            <span>
              <strong>
                {day.completed}/{day.total}
              </strong>{' '}
              tasks
            </span>
            <span>
              <strong>{day.percent}%</strong> completion
            </span>
            <span>
              <strong>{formatMinutes(day.minutes)}</strong> focus
            </span>
            <span>
              <strong>{day.sessions}</strong> sessions
            </span>
          </div>
          <div className="day-nav">
            <button
              className="icon-button"
              aria-label="Previous activity date"
              onClick={() => setSelected(shiftDate(selected, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-button"
              aria-label="Next activity date"
              disabled={selected >= today}
              onClick={() => setSelected(shiftDate(selected, 1))}
            >
              <ChevronRight size={16} />
            </button>
            <button className="text-link" onClick={() => onDate(selected)}>
              View day
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </section>
      <div className="dashboard-bottom">
        <section className="panel weekly-chart">
          <div className="panel-header">
            <div>
              <h2>Your weekly rhythm</h2>
              <p>Daily completion over the last seven days.</p>
            </div>
            <TrendingUp size={19} />
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekly.map((d) => ({
                  ...d,
                  label: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', {
                    weekday: 'short',
                  }),
                }))}
                margin={{ top: 16, right: 16, left: -22, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                  dy={8}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 10 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--accent-soft)' }}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(v) => [`${v}%`, 'Completion']}
                />
                <Bar dataKey="percent" fill="var(--accent)" radius={[5, 5, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-summary">
            <span>
              Weekly completion<strong>{average(weekly)}%</strong>
            </span>
            <span>
              Monthly completion<strong>{average(monthly)}%</strong>
            </span>
          </div>
        </section>
        <section className="panel journey-card">
          <div className="panel-header">
            <div>
              <h2>The bigger picture</h2>
              <p>Your 365-day journey, at a glance.</p>
            </div>
            <Activity size={18} />
          </div>
          <div className="journey-stats">
            <div>
              <Target size={17} />
              <span>Active goals</span>
              <strong>{data.goals.filter((g) => g.status === 'active').length}</strong>
            </div>
            <div>
              <CheckCheck size={17} />
              <span>Completed goals</span>
              <strong>{data.goals.filter((g) => g.status === 'completed').length}</strong>
            </div>
            <div>
              <TrendingUp size={17} />
              <span>Today’s completion</span>
              <strong>{todayData.percent}%</strong>
            </div>
            <div>
              <CalendarDays size={17} />
              <span>Days remaining</span>
              <strong>{Math.max(0, 365 - trackingElapsed - 1)}</strong>
            </div>
          </div>
          <Progress value={Math.min(100, ((trackingElapsed + 1) / 365) * 100)} />
          <p className="completion-note">
            <strong>How completion works</strong>
            {data.preferences.taskTarget || data.preferences.focusTarget
              ? `The average capped attainment of your daily targets: ${data.preferences.taskTarget ? `${data.preferences.taskTarget} tasks` : ''}${data.preferences.taskTarget && data.preferences.focusTarget ? ' + ' : ''}${data.preferences.focusTarget ? `${data.preferences.focusTarget} focused minutes` : ''}.`
              : 'Completed tasks ÷ scheduled tasks. A day with no tasks is 0%.'}{' '}
            Weekly and monthly averages include inactive calendar days. Only 100% days build your
            streak.
          </p>
        </section>
      </div>
    </>
  );
}
