import { assistantCommands, type Note, type ChatEvent } from './assistant';
import { z } from 'zod';
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function shiftDate(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localDate(d);
}
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) && new Date(`${s}T12:00:00`).getDate() === Number(s.slice(8)),
    'Enter a valid calendar date',
  );
const id = z.string().uuid();
const title = z.string().trim().min(1, 'A title is required').max(160);
const description = z.string().max(5000).default('');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable()
  .default(null);
export const taskSchema = z
  .object({
    id,
    title,
    description,
    date: dateSchema,
    start: time,
    end: time,
    deadline: dateSchema.nullable().default(null),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
    completed: z.boolean().default(false),
    goalId: id.nullable().default(null),
    recurring: z.boolean().default(false),
    seriesId: id.nullable().default(null),
    createdAt: z.number().finite().default(Date.now),
  })
  .refine((t) => !t.start || !t.end || t.end > t.start, {
    message: 'End time must be after start time',
    path: ['end'],
  });
export type Task = z.infer<typeof taskSchema>;
export const goalSchema = z
  .object({
    id,
    title,
    description,
    category: z.string().trim().max(60).default('Personal'),
    startDate: dateSchema,
    deadline: dateSchema,
    target: z.number().positive().max(1e9),
    current: z.number().min(0).max(1e9),
    unit: z.string().trim().max(30).default('steps'),
    status: z.enum(['active', 'completed', 'paused']).default('active'),
    createdAt: z.number().finite().default(Date.now),
  })
  .refine((g) => g.deadline >= g.startDate, {
    message: 'Deadline must be on or after the start date',
    path: ['deadline'],
  })
  .refine((g) => g.current <= g.target, {
    message: 'Progress cannot exceed target',
    path: ['current'],
  })
  .refine((g) => g.status !== 'completed' || g.current >= g.target, {
    message: 'A completed goal must have reached its measurable target',
    path: ['status'],
  });
export type Goal = z.infer<typeof goalSchema>;
export const milestoneSchema = z.object({
  id,
  goalId: id,
  title,
  completed: z.boolean().default(false),
});
export type Milestone = z.infer<typeof milestoneSchema>;
export const sessionSchema = z.object({
  id,
  taskId: id.nullable(),
  goalId: id.nullable(),
  kind: z.enum(['focus', 'short', 'long']),
  status: z.enum(['running', 'paused', 'completed', 'cancelled']),
  durationMs: z.number().positive().max(86400000),
  remainingMs: z.number().min(0),
  deadline: z.number().nullable(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
});
export type Session = z.infer<typeof sessionSchema>;
export const preferencesSchema = z.object({
  theme: z.enum(['light', 'dark']),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  focus: z.number().int().min(1).max(240),
  short: z.number().int().min(1).max(60),
  long: z.number().int().min(1).max(120),
  taskTarget: z.number().int().min(0).max(1000),
  focusTarget: z.number().int().min(0).max(1440),
  notifications: z.boolean(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaultPreferences: Preferences = {
  theme: 'light',
  accent: '#16836b',
  focus: 25,
  short: 5,
  long: 15,
  taskTarget: 0,
  focusTarget: 0,
  notifications: true,
};
export const wallpaperSchema = z.object({
  theme: z.enum(['dark', 'blue', 'white', 'green', 'custom']),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  text: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  font: z.enum(['Segoe UI', 'Georgia', 'Consolas']),
  fontSize: z.number().int().min(18).max(48),
  layout: z.enum(['left', 'center', 'right']),
  width: z.number().int().min(800).max(7680),
  height: z.number().int().min(600).max(4320),
  showTasks: z.boolean(),
  showGoal: z.boolean(),
  showQuote: z.boolean(),
  autoUpdate: z.boolean(),
  consent: z.boolean(),
});
export type WallpaperSettings = z.infer<typeof wallpaperSchema>;
export const defaultWallpaper: WallpaperSettings = {
  theme: 'dark',
  background: '#111d28',
  text: '#f4f7fa',
  accent: '#67d5b4',
  font: 'Segoe UI',
  fontSize: 26,
  layout: 'left',
  width: 1920,
  height: 1080,
  showTasks: true,
  showGoal: true,
  showQuote: true,
  autoUpdate: false,
  consent: false,
};
export const dailySchema = z.object({
  date: dateSchema,
  total: z.number().min(0),
  completed: z.number().min(0),
  minutes: z.number().min(0),
  sessions: z.number().min(0),
  percent: z.number().min(0).max(100),
  taskTarget: z.number().min(0),
  focusTarget: z.number().min(0),
});
export type Daily = z.infer<typeof dailySchema>;
export type State = {
  notes: Note[];
  tasks: Task[];
  goals: Goal[];
  milestones: Milestone[];
  sessions: Session[];
  days: Daily[];
  preferences: Preferences;
  wallpaper: WallpaperSettings;
  trackingStart: string;
  platform: string;
};
export const commands = {
  ...assistantCommands,
  state: z.object({}),
  'task.save': taskSchema,
  'task.delete': z.object({ id, series: z.boolean().default(false) }),
  'goal.save': goalSchema,
  'goal.delete': z.object({ id }),
  'milestone.save': milestoneSchema,
  'milestone.delete': z.object({ id }),
  'timer.start': z.object({
    kind: z.enum(['focus', 'short', 'long']),
    taskId: id.nullable(),
    goalId: id.nullable(),
    durationMinutes: z.number().min(1).max(240),
  }),
  'timer.pause': z.object({}),
  'timer.resume': z.object({}),
  'timer.reset': z.object({}),
  'preferences.save': preferencesSchema,
  'wallpaper.save': wallpaperSchema,
  'wallpaper.preview': wallpaperSchema,
  'wallpaper.generate': z.object({}),
  'wallpaper.apply': z.object({ consent: z.literal(true) }),
  'wallpaper.restore': z.object({}),
  'data.export': z.object({}),
  'data.import': z.object({}),
  'data.backup': z.object({}),
  'data.restore': z.object({}),
  'auth.status': z.object({}),
  'auth.setup': z.object({
    displayName: z.string().trim().min(1).max(60),
    password: z.string().min(8).max(256),
  }),
  'auth.unlock': z.object({ password: z.string().min(1).max(256) }),
  'auth.lock': z.object({}),
};
export type Command = keyof typeof commands;
export type Bridge = {
  request: (command: Command, input?: unknown) => Promise<unknown>;
  subscribe: (cb: () => void) => () => void;
  subscribeChat: (cb: (event: ChatEvent) => void) => () => void;
  subscribeVoice: (cb: (event: import('./assistant').WhisperEngineProgress) => void) => () => void;
  subscribeKokoro: (cb: (event: import('./assistant').KokoroEngineStatus) => void) => () => void;
};
export function remaining(session: Session, now = Date.now()): number {
  return session.status === 'running'
    ? Math.max(0, (session.deadline ?? now) - now)
    : session.remainingMs;
}
export function completion(
  completed: number,
  total: number,
  minutes: number,
  taskTarget = 0,
  focusTarget = 0,
): number {
  const targets: number[] = [];
  if (taskTarget > 0) targets.push(Math.min(1, completed / taskTarget));
  if (focusTarget > 0) targets.push(Math.min(1, minutes / focusTarget));
  return Math.round(
    100 *
      (targets.length
        ? targets.reduce((a, b) => a + b, 0) / targets.length
        : total > 0
          ? completed / total
          : 0),
  );
}
export function heatLevel(percent: number): number {
  return percent <= 0 ? 0 : percent < 34 ? 1 : percent < 67 ? 2 : percent < 100 ? 3 : 4;
}
export function calendar365(today = localDate()): string[] {
  return Array.from({ length: 365 }, (_, i) => shiftDate(today, i - 364));
}
export function streaks(
  days: Pick<Daily, 'date' | 'percent'>[],
  today = localDate(),
): { current: number; longest: number } {
  const done = new Set(days.filter((d) => d.percent >= 100).map((d) => d.date));
  let current = 0,
    cursor = done.has(today) ? today : shiftDate(today, -1);
  while (done.has(cursor)) {
    current++;
    cursor = shiftDate(cursor, -1);
  }
  let longest = 0,
    run = 0,
    prev = '';
  for (const d of [...done].sort()) {
    run = prev && shiftDate(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest };
}
export function formatMinutes(minutes: number): string {
  return minutes < 60
    ? `${Math.round(minutes)}m`
    : `${Math.floor(minutes / 60)}h ${Math.round(minutes % 60)}m`;
}
