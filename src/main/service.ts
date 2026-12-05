import { voiceSettingsSchema, defaultVoiceSettings } from '../shared/voice';
import { Notebook } from './notebook';
import {
  noteSchema,
  conversationSchema,
  chatMessageSchema,
  assistantSettingsSchema,
  defaultAssistantSettings,
  type Note,
} from '../shared/assistant';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Store } from './database';
import {
  commands,
  completion,
  localDate,
  shiftDate,
  defaultPreferences,
  defaultWallpaper,
  taskSchema,
  dateSchema,
  goalSchema,
  milestoneSchema,
  sessionSchema,
  dailySchema,
  preferencesSchema,
  wallpaperSchema,
  type Command,
  type Task,
  type Goal,
  type Milestone,
  type Session,
  type Daily,
  type State,
  type Preferences,
  type WallpaperSettings,
} from '../shared/domain';
import { wallpaperSvg } from './wallpaper';
const importedSchema = z.object({
  format: z.literal('focus365'),
  version: z.union([z.literal(1), z.literal(2)]),
  notes: z.array(noteSchema).max(10000).default([]),
  conversations: z.array(conversationSchema).max(10000).default([]),
  messages: z.array(chatMessageSchema).max(100000).default([]),
  assistantSettings: assistantSettingsSchema.default(defaultAssistantSettings),
  voiceSettings: voiceSettingsSchema.default(defaultVoiceSettings),
  tasks: z.array(taskSchema).max(200000),
  goals: z.array(goalSchema).max(20000),
  milestones: z.array(milestoneSchema).max(100000),
  sessions: z.array(sessionSchema).max(200000),
  days: z.array(dailySchema).max(50000),
  preferences: preferencesSchema,
  wallpaper: wallpaperSchema,
  trackingStart: dateSchema,
  recurrenceExclusions: z.array(z.string().max(60)).max(200000).default([]),
  recurrenceTemplates: z.array(taskSchema).max(10000).default([]),
});
export class Service {
  onChange: (scope?: 'notes') => void = () => {};
  onComplete: (session: Session) => void = () => {};
  public notebook: Notebook;
  beforeImport: () => void = () => {};
  private lastDate = '';
  constructor(
    public store: Store,
    private now: () => number = Date.now,
  ) {
    this.notebook = new Notebook(store, now);
    this.refresh();
  }
  private rows<T>(table: 'tasks' | 'goals' | 'milestones' | 'sessions' | 'daily_progress'): T[] {
    return this.store.rows<T>(`SELECT * FROM ${table}`).map((row) => {
      const r = { ...row } as Record<string, unknown>;
      for (const key of table === 'tasks'
        ? ['completed', 'recurring']
        : table === 'milestones'
          ? ['completed']
          : [])
        if (key in r) r[key] = Boolean(r[key]);
      return r as T;
    });
  }
  private save(
    table: 'tasks' | 'goals' | 'milestones' | 'sessions' | 'daily_progress',
    value: object,
  ) {
    const keys = Object.keys(value),
      vals = Object.values(value).map((v) => (typeof v === 'boolean' ? Number(v) : v)) as (
        string | number | null
      )[];
    const primary = table === 'daily_progress' ? 'date' : 'id';
    this.store.run(
      `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')}) ON CONFLICT(${primary}) DO UPDATE SET ${keys
        .filter((k) => k !== primary)
        .map((k) => `${k}=excluded.${k}`)
        .join(',')}`,
      vals,
    );
  }
  preferences() {
    return this.store.get<Preferences>('preferences', 'settings', defaultPreferences);
  }
  wallpaper() {
    return this.store.get<WallpaperSettings>('wallpaper_settings', 'settings', defaultWallpaper);
  }
  private today() {
    return localDate(new Date(this.now()));
  }
  private materialize() {
    const today = this.today(),
      all = this.rows<Task>('tasks');
    const saved = this.store.get<Task[]>('metadata', 'recurrenceTemplates', []);
    const series = new Map<string, Task>(
      saved.filter((t) => t.seriesId).map((t) => [t.seriesId!, t]),
    );
    for (const task of all.filter((t) => t.recurring && t.seriesId)) {
      if (!series.has(task.seriesId!)) series.set(task.seriesId!, task);
    }
    this.store.put('metadata', 'recurrenceTemplates', [...series.values()]);
    for (const [seriesId, last] of series) {
      const existing = new Set(all.filter((t) => t.seriesId === seriesId).map((t) => t.date));
      const exclusions = this.store.get<string[]>('metadata', 'recurrenceExclusions', []);
      for (
        let date =
          shiftDate(last.date, 1) < shiftDate(today, -364)
            ? shiftDate(today, -364)
            : shiftDate(last.date, 1);
        date <= today;
        date = shiftDate(date, 1)
      ) {
        if (!existing.has(date) && !exclusions.includes(`${seriesId}:${date}`))
          this.save('tasks', {
            ...last,
            id: randomUUID(),
            date,
            completed: false,
            createdAt: this.now(),
          });
      }
    }
  }
  private recalculate() {
    const tasks = this.rows<Task>('tasks'),
      sessions = this.rows<Session>('sessions').filter(
        (s) => s.status === 'completed' && s.kind === 'focus',
      ),
      old = new Map(this.rows<Daily>('daily_progress').map((d) => [d.date, d])),
      dates = new Set([
        ...tasks.map((t) => t.date),
        ...sessions.map((s) => localDate(new Date(s.endedAt!))),
        ...old.keys(),
        this.today(),
      ]),
      prefs = this.preferences();
    for (const date of dates) {
      const ts = tasks.filter((t) => t.date === date),
        ss = sessions.filter((s) => localDate(new Date(s.endedAt!)) === date),
        past = old.get(date),
        taskTarget =
          date === this.today() ? prefs.taskTarget : (past?.taskTarget ?? prefs.taskTarget),
        focusTarget =
          date === this.today() ? prefs.focusTarget : (past?.focusTarget ?? prefs.focusTarget),
        minutes = ss.reduce((a, s) => a + s.durationMs / 60000, 0),
        completed = ts.filter((t) => t.completed).length;
      this.save('daily_progress', {
        date,
        total: ts.length,
        completed,
        minutes,
        sessions: ss.length,
        percent: completion(completed, ts.length, minutes, taskTarget, focusTarget),
        taskTarget,
        focusTarget,
      });
    }
  }
  refresh() {
    this.store.transaction(() => {
      this.materialize();
      this.recalculate();
    });
    this.lastDate = this.today();
    this.tick();
  }
  state(): State {
    if (this.lastDate !== this.today()) this.refresh();
    return {
      notes: this.notebook.notes(),
      tasks: this.rows<Task>('tasks'),
      goals: this.rows<Goal>('goals'),
      milestones: this.rows<Milestone>('milestones'),
      sessions: this.rows<Session>('sessions'),
      days: this.rows<Daily>('daily_progress'),
      preferences: this.preferences(),
      wallpaper: this.wallpaper(),
      trackingStart: this.store.get('metadata', 'trackingStart', this.today()),
      platform: process.platform,
    };
  }
  active() {
    return this.rows<Session>('sessions').find(
      (s) => s.status === 'running' || s.status === 'paused',
    );
  }
  tick() {
    if (this.lastDate !== this.today()) {
      this.refresh();
      this.onChange();
      return;
    }
    const s = this.active();
    if (s?.status === 'running' && s.deadline !== null && s.deadline <= this.now()) {
      this.store.transaction(() => {
        this.save('sessions', { ...s, status: 'completed', remainingMs: 0, endedAt: s.deadline });
        this.recalculate();
      });
      this.onChange();
      this.onComplete(s);
    }
  }
  async execute(command: Command, input: unknown = {}): Promise<unknown> {
    if (!Object.hasOwn(commands, command)) throw new Error('Unknown command');
    const value = commands[command].parse(input);
    this.tick();
    if (command === 'state') return this.state();
    if (command === 'note.save') {
      const result = this.notebook.saveNote(value as Note & { expectedUpdatedAt: number | null });
      this.onChange('notes');
      return result;
    }
    if (command === 'note.delete') {
      this.notebook.deleteNote((value as { id: string }).id);
      this.onChange('notes');
      return { message: 'Note deleted' };
    }
    if (command === 'wallpaper.preview')
      return wallpaperSvg(this.state(), value as WallpaperSettings);
    this.store.transaction(() => {
      switch (command) {
        case 'task.save': {
          const task = value as Task;
          const prior = this.rows<Task>('tasks').find((t) => t.id === task.id);
          if (prior?.seriesId && prior.date !== task.date) {
            const exclusions = this.store.get<string[]>('metadata', 'recurrenceExclusions', []);
            this.store.put('metadata', 'recurrenceExclusions', [
              ...new Set([...exclusions, `${prior.seriesId}:${prior.date}`]),
            ]);
          }
          if (prior?.recurring && !task.recurring && prior.seriesId)
            this.store.run('UPDATE tasks SET recurring=0 WHERE seriesId=?', [prior.seriesId]);
          const saved = {
            ...task,
            seriesId: task.recurring ? (task.seriesId ?? task.id) : task.seriesId,
          };
          this.save('tasks', saved);
          const templates = this.store
            .get<Task[]>('metadata', 'recurrenceTemplates', [])
            .filter((t) => t.seriesId !== saved.seriesId);
          if (task.recurring) templates.push(saved);
          this.store.put('metadata', 'recurrenceTemplates', templates);
          break;
        }
        case 'task.delete': {
          const { id, series } = value as { id: string; series: boolean };
          const task = this.rows<Task>('tasks').find((t) => t.id === id);
          if (series && task?.seriesId) {
            this.store.run('DELETE FROM tasks WHERE seriesId=?', [task.seriesId]);
            this.store.put(
              'metadata',
              'recurrenceTemplates',
              this.store
                .get<Task[]>('metadata', 'recurrenceTemplates', [])
                .filter((t) => t.seriesId !== task.seriesId),
            );
          } else {
            if (task?.seriesId) {
              const exclusions = this.store.get<string[]>('metadata', 'recurrenceExclusions', []);
              this.store.put('metadata', 'recurrenceExclusions', [
                ...new Set([...exclusions, `${task.seriesId}:${task.date}`]),
              ]);
            }
            this.store.run('DELETE FROM tasks WHERE id=?', [id]);
          }
          break;
        }
        case 'goal.save': {
          const goal = value as Goal;
          this.save('goals', {
            ...goal,
            status: goal.current >= goal.target ? 'completed' : goal.status,
          });
          break;
        }
        case 'goal.delete': {
          const id = (value as { id: string }).id;
          this.store.run('DELETE FROM goals WHERE id=?', [id]);
          this.store.put(
            'metadata',
            'recurrenceTemplates',
            this.store
              .get<Task[]>('metadata', 'recurrenceTemplates', [])
              .map((t) => (t.goalId === id ? { ...t, goalId: null } : t)),
          );
          break;
        }
        case 'milestone.save':
          this.save('milestones', value);
          break;
        case 'milestone.delete':
          this.store.run('DELETE FROM milestones WHERE id=?', [(value as { id: string }).id]);
          break;
        case 'preferences.save':
          this.store.put('preferences', 'settings', value);
          break;
        case 'wallpaper.save': {
          const settings = value as WallpaperSettings;
          if (settings.autoUpdate && !settings.consent)
            throw new Error(
              'Permission is required before automatic wallpaper updates can be enabled',
            );
          this.store.put('wallpaper_settings', 'settings', settings);
          break;
        }
        case 'timer.start': {
          if (this.active())
            throw new Error('Finish or reset the current session before starting another one');
          const v = value as {
            kind: Session['kind'];
            taskId: string | null;
            goalId: string | null;
            durationMinutes: number;
          };
          const durationMs = v.durationMinutes * 60000;
          this.save('sessions', {
            id: randomUUID(),
            kind: v.kind,
            taskId: v.taskId,
            goalId: v.goalId,
            status: 'running',
            durationMs,
            remainingMs: durationMs,
            deadline: this.now() + durationMs,
            startedAt: this.now(),
            endedAt: null,
          });
          break;
        }
        case 'timer.pause': {
          const s = this.active();
          if (!s || s.status !== 'running') throw new Error('No running session');
          this.save('sessions', {
            ...s,
            status: 'paused',
            remainingMs: Math.max(0, s.deadline! - this.now()),
            deadline: null,
          });
          break;
        }
        case 'timer.resume': {
          const s = this.active();
          if (!s || s.status !== 'paused') throw new Error('No paused session');
          this.save('sessions', { ...s, status: 'running', deadline: this.now() + s.remainingMs });
          break;
        }
        case 'timer.reset': {
          const s = this.active();
          if (s)
            this.save('sessions', {
              ...s,
              status: 'cancelled',
              endedAt: this.now(),
              deadline: null,
              remainingMs:
                s.status === 'running' ? Math.max(0, s.deadline! - this.now()) : s.remainingMs,
            });
          break;
        }
        default:
          throw new Error('This operation requires the desktop application');
      }
      this.recalculate();
    });
    this.onChange();
    return this.state();
  }
  exportData() {
    const s = this.state();
    return {
      format: 'focus365',
      version: 2,
      notes: s.notes,
      conversations: this.notebook.conversations(),
      messages: this.store.rows('SELECT * FROM chat_messages ORDER BY createdAt,rowid'),
      assistantSettings: this.notebook.settings(),
      voiceSettings: voiceSettingsSchema.parse(
        this.store.get('preferences', 'voice', defaultVoiceSettings),
      ),
      tasks: s.tasks,
      goals: s.goals,
      milestones: s.milestones,
      sessions: s.sessions,
      days: s.days,
      preferences: s.preferences,
      wallpaper: s.wallpaper,
      trackingStart: s.trackingStart,
      recurrenceExclusions: this.store.get<string[]>('metadata', 'recurrenceExclusions', []),
      recurrenceTemplates: this.store.get<Task[]>('metadata', 'recurrenceTemplates', []),
    };
  }
  importData(raw: unknown) {
    this.beforeImport();
    const data = importedSchema.parse(raw);
    const unique = (rows: { id: string }[]) => {
      if (new Set(rows.map((r) => r.id)).size !== rows.length)
        throw new Error('Import contains duplicate identifiers');
    };
    [
      data.tasks,
      data.goals,
      data.milestones,
      data.sessions,
      data.notes,
      data.conversations,
      data.messages,
    ].forEach(unique);
    if (data.sessions.filter((s) => s.status === 'running' || s.status === 'paused').length > 1)
      throw new Error('Import contains more than one active timer');
    for (const s of data.sessions) {
      if (
        s.remainingMs > s.durationMs ||
        (s.status === 'running' && s.deadline === null) ||
        (s.status === 'completed' && s.endedAt === null)
      )
        throw new Error('Import contains an invalid session');
    }
    const goalIds = new Set(data.goals.map((g) => g.id));
    const seriesIds = new Set<string>();
    for (const template of data.recurrenceTemplates) {
      if (
        !template.recurring ||
        !template.seriesId ||
        seriesIds.has(template.seriesId) ||
        (template.goalId && !goalIds.has(template.goalId))
      )
        throw new Error('Import contains an invalid recurring task template');
      seriesIds.add(template.seriesId);
    }
    this.store.transaction(() => {
      for (const table of [
        'chat_messages',
        'conversations',
        'notes',
        'sessions',
        'milestones',
        'tasks',
        'goals',
        'daily_progress',
      ])
        this.store.run(`DELETE FROM ${table}`);
      for (const note of data.notes) this.notebook.insertNote(note);
      for (const conversation of data.conversations) this.notebook.insertConversation(conversation);
      for (const message of data.messages)
        this.notebook.insertMessage(
          message.status === 'streaming'
            ? { ...message, status: 'interrupted', error: 'Imported reply was unfinished.' }
            : message,
        );
      this.store.put('preferences', 'assistant', data.assistantSettings);
      this.store.put('preferences', 'voice', data.voiceSettings);
      for (const goal of data.goals) this.save('goals', goal);
      for (const task of data.tasks) this.save('tasks', task);
      for (const milestone of data.milestones) this.save('milestones', milestone);
      for (const session of data.sessions) this.save('sessions', session);
      for (const day of data.days) this.save('daily_progress', day);
      this.store.put('preferences', 'settings', data.preferences);
      this.store.put('wallpaper_settings', 'settings', {
        ...data.wallpaper,
        autoUpdate: false,
        consent: false,
      });
      this.store.put('metadata', 'trackingStart', data.trackingStart);
      this.store.put('metadata', 'recurrenceExclusions', data.recurrenceExclusions);
      this.store.put('metadata', 'recurrenceTemplates', data.recurrenceTemplates);
      this.recalculate();
    });
    this.refresh();
    this.onChange();
  }
}
