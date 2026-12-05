import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/main/database';
import { Service } from '../src/main/service';
import {
  defaultPreferences,
  defaultWallpaper,
  localDate,
  shiftDate,
  type Task,
  type Goal,
} from '../src/shared/domain';
import { wallpaperSvg } from '../src/main/wallpaper';
import { renderPng } from '../src/main/rasterize';
let dir: string, store: Store, service: Service, now: number;
const wasm = path.resolve('node_modules/sql.js/dist/sql-wasm.wasm');
const task = (overrides: Partial<Task> = {}): Task => ({
  id: crypto.randomUUID(),
  title: 'Read a chapter',
  description: '',
  date: localDate(new Date(now)),
  start: '09:00',
  end: '10:00',
  deadline: null,
  priority: 'high',
  completed: false,
  goalId: null,
  recurring: false,
  seriesId: null,
  createdAt: now,
  ...overrides,
});
const goal = (): Goal => ({
  id: crypto.randomUUID(),
  title: 'Read 12 books',
  description: 'Learn every day',
  category: 'Learning',
  startDate: '2026-01-01',
  deadline: '2026-12-31',
  target: 12,
  current: 0,
  unit: 'books',
  status: 'active',
  createdAt: now,
});
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus365-'));
  now = new Date(2026, 11, 5, 12, 0).getTime();
  store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
  service = new Service(store, () => now);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
describe('SQLite migrations and task lifecycle', () => {
  it('initializes all relational tables, migrates once, and enables foreign keys', async () => {
    expect(
      store
        .rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")
        .map((r) => r.name),
    ).toEqual(
      expect.arrayContaining([
        'tasks',
        'goals',
        'milestones',
        'daily_progress',
        'sessions',
        'preferences',
        'wallpaper_settings',
        'metadata',
      ]),
    );
    expect(store.rows<{ user_version: number }>('PRAGMA user_version')[0].user_version).toBe(1);
    store.close();
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    expect(store.rows<{ foreign_keys: number }>('PRAGMA foreign_keys')[0].foreign_keys).toBe(1);
  });
  it('creates, completes, edits, moves, and deletes tasks with actual progress', async () => {
    const t = task();
    await service.execute('task.save', t);
    expect(service.state().tasks).toHaveLength(1);
    expect(service.state().days.find((d) => d.date === t.date)?.percent).toBe(0);
    await service.execute('task.save', { ...t, completed: true, title: 'Finished chapter' });
    expect(service.state().tasks[0].title).toBe('Finished chapter');
    expect(service.state().days.find((d) => d.date === t.date)?.percent).toBe(100);
    await service.execute('task.save', { ...t, date: shiftDate(t.date, 1) });
    expect(service.state().days.find((d) => d.date === t.date)?.percent).toBe(0);
    await service.execute('task.delete', { id: t.id });
    expect(service.state().tasks).toHaveLength(0);
  });
  it('upserts IDs instead of creating duplicate tasks', async () => {
    const t = task();
    await service.execute('task.save', t);
    await service.execute('task.save', t);
    expect(service.state().tasks).toHaveLength(1);
  });
  it('rejects invalid fields without changing the database', async () => {
    await expect(
      service.execute('task.save', task({ start: '12:00', end: '11:00' })),
    ).rejects.toThrow();
    expect(service.state().tasks).toHaveLength(0);
  });
  it('rejects broken goal relationships and keeps transactions intact', async () => {
    await expect(
      service.execute('task.save', task({ goalId: crypto.randomUUID() })),
    ).rejects.toThrow();
    expect(service.state().tasks).toHaveLength(0);
  });
  it('materializes recurring days once across restart', async () => {
    await service.execute('task.save', task({ recurring: true }));
    now += 3 * 86400000;
    service.refresh();
    expect(service.state().tasks).toHaveLength(4);
    service.refresh();
    expect(service.state().tasks).toHaveLength(4);
  });
  it('retains a previous valid database image', async () => {
    await service.execute('task.save', task());
    expect(
      fs
        .readFileSync(store.file + '.previous')
        .subarray(0, 16)
        .toString(),
    ).toContain('SQLite format 3');
  });
  it('refuses corrupt database files without overwriting them', async () => {
    const file = path.join(dir, 'broken.sqlite');
    fs.writeFileSync(file, 'corrupt');
    await expect(Store.open(file, wasm)).rejects.toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe('corrupt');
  });
});
describe('goals and milestones', () => {
  it('saves measurable progress and marks a reached target complete', async () => {
    const g = goal();
    await service.execute('goal.save', g);
    await service.execute('goal.save', { ...g, current: 12 });
    expect(service.state().goals[0].status).toBe('completed');
    expect(service.state().goals[0].current).toBe(12);
  });
  it('keeps associated tasks/history but cascades milestones on goal deletion', async () => {
    const g = goal();
    await service.execute('goal.save', g);
    const t = task({ goalId: g.id });
    await service.execute('task.save', t);
    await service.execute('milestone.save', {
      id: crypto.randomUUID(),
      goalId: g.id,
      title: 'First book',
      completed: true,
    });
    await service.execute('goal.delete', { id: g.id });
    expect(service.state().goals).toHaveLength(0);
    expect(service.state().milestones).toHaveLength(0);
    expect(service.state().tasks[0].goalId).toBeNull();
  });
  it('rejects a deadline before the start date', async () => {
    await expect(
      service.execute('goal.save', { ...goal(), deadline: '2025-01-01' }),
    ).rejects.toThrow();
  });
});
describe('singleton focus timer and recovery', () => {
  it('starts, pauses, resumes accurately, completes once, and saves session history', async () => {
    await service.execute('timer.start', {
      kind: 'focus',
      taskId: null,
      goalId: null,
      durationMinutes: 1,
    });
    now += 20000;
    await service.execute('timer.pause');
    expect(service.active()?.remainingMs).toBe(40000);
    now += 999000;
    await service.execute('timer.resume');
    expect(service.active()?.deadline).toBe(now + 40000);
    const complete = vi.fn();
    service.onComplete = complete;
    now += 40000;
    service.tick();
    service.tick();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(service.active()).toBeUndefined();
    expect(service.state().sessions[0].status).toBe('completed');
    expect(service.state().days.find((d) => d.date === localDate(new Date(now)))?.minutes).toBe(1);
  });
  it('rejects duplicate timers, including when the first is paused', async () => {
    const input = { kind: 'focus', taskId: null, goalId: null, durationMinutes: 25 };
    await service.execute('timer.start', input);
    await expect(service.execute('timer.start', input)).rejects.toThrow('current session');
    await service.execute('timer.pause');
    await expect(service.execute('timer.start', input)).rejects.toThrow();
  });
  it('recovers an expired running timer after closing and reopening the SQLite file', async () => {
    await service.execute('timer.start', {
      kind: 'focus',
      taskId: null,
      goalId: null,
      durationMinutes: 1,
    });
    store.close();
    now += 120000;
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    service = new Service(store, () => now);
    expect(service.state().sessions[0].status).toBe('completed');
    expect(service.state().days.find((d) => d.date === localDate(new Date(now)))?.sessions).toBe(1);
  });
  it('recovers paused timers without counting time while closed', async () => {
    await service.execute('timer.start', {
      kind: 'focus',
      taskId: null,
      goalId: null,
      durationMinutes: 1,
    });
    now += 15000;
    await service.execute('timer.pause');
    store.close();
    now += 86400000;
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    service = new Service(store, () => now);
    expect(service.active()?.status).toBe('paused');
    expect(service.active()?.remainingMs).toBe(45000);
  });
  it('does not credit cancelled sessions or breaks as focus time', async () => {
    await service.execute('timer.start', {
      kind: 'focus',
      taskId: null,
      goalId: null,
      durationMinutes: 1,
    });
    await service.execute('timer.reset');
    await service.execute('timer.start', {
      kind: 'short',
      taskId: null,
      goalId: null,
      durationMinutes: 1,
    });
    now += 60000;
    service.tick();
    expect(service.state().days.reduce((a, d) => a + d.minutes, 0)).toBe(0);
  });
});
describe('data safety and preferences', () => {
  it('persists theme, accent, tasks, wallpaper settings across restart', async () => {
    const prefs = { ...defaultPreferences, theme: 'dark', accent: '#123456' };
    await service.execute('preferences.save', prefs);
    await service.execute('wallpaper.save', {
      ...defaultWallpaper,
      layout: 'center',
      theme: 'blue',
    });
    await service.execute('task.save', task());
    store.close();
    store = await Store.open(path.join(dir, 'db.sqlite'), wasm);
    service = new Service(store, () => now);
    expect(service.preferences()).toEqual(prefs);
    expect(service.wallpaper().layout).toBe('center');
    expect(service.state().tasks).toHaveLength(1);
  });
  it('exports and imports a full relational graph transactionally', async () => {
    const g = goal();
    await service.execute('goal.save', g);
    await service.execute('task.save', task({ goalId: g.id }));
    const exported = service.exportData();
    await service.execute('goal.delete', { id: g.id });
    service.importData(exported);
    expect(service.state().goals[0].id).toBe(g.id);
    expect(service.state().tasks[0].goalId).toBe(g.id);
  });
  it('rolls back invalid imports and never partially replaces data', async () => {
    const t = task();
    await service.execute('task.save', t);
    const exported = service.exportData();
    expect(() =>
      service.importData({ ...exported, tasks: [{ ...t, goalId: crypto.randomUUID() }] }),
    ).toThrow();
    expect(service.state().tasks[0].id).toBe(t.id);
    expect(() => service.importData({ ...exported, tasks: [t, t] })).toThrow('duplicate');
  });
  it('does not enable wallpaper auto-update without consent', async () => {
    await expect(
      service.execute('wallpaper.save', { ...defaultWallpaper, autoUpdate: true }),
    ).rejects.toThrow('Permission');
    expect(service.wallpaper().autoUpdate).toBe(false);
  });
  it('preserves historical daily target configuration', async () => {
    await service.execute('preferences.save', { ...defaultPreferences, taskTarget: 4 });
    const t = task({ completed: true });
    await service.execute('task.save', t);
    expect(service.state().days.find((d) => d.date === t.date)?.percent).toBe(25);
    now += 86400000;
    service.refresh();
    await service.execute('preferences.save', { ...defaultPreferences, taskTarget: 1 });
    expect(service.state().days.find((d) => d.date === t.date)?.percent).toBe(25);
  });
});
describe('wallpaper generation', () => {
  it('escapes user content in SVG and renders real productivity numbers', async () => {
    await service.execute('goal.save', { ...goal(), title: 'Learn <script>& things' });
    const svg = wallpaperSvg(service.state(), defaultWallpaper);
    expect(svg).toContain('Learn &lt;script&gt;&amp; things');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('0% complete');
  });
  it('produces a real Full HD PNG using bundled fonts and offline WASM', async () => {
    const svg = wallpaperSvg(service.state(), defaultWallpaper);
    const png = await renderPng(
      svg,
      path.resolve('node_modules/@resvg/resvg-wasm/index_bg.wasm'),
      path.resolve('public/wallpaper-fonts'),
    );
    const buffer = Buffer.from(png);
    expect(buffer.subarray(1, 4).toString()).toBe('PNG');
    expect(buffer.readUInt32BE(16)).toBe(1920);
    expect(buffer.readUInt32BE(20)).toBe(1080);
  });
});

describe('regressions: recurrence and failed persistence', () => {
  it('keeps a recurring template when its first occurrence is deleted', async () => {
    const t = task({ recurring: true });
    await service.execute('task.save', t);
    await service.execute('task.delete', { id: t.id });
    expect(service.state().tasks).toHaveLength(0);
    service.refresh();
    expect(service.state().tasks).toHaveLength(0);
    now += 86400000;
    service.refresh();
    expect(service.state().tasks).toHaveLength(1);
    expect(service.state().tasks[0].date).toBe(shiftDate(t.date, 1));
  });
  it('does not recreate an intentionally deleted historical occurrence', async () => {
    const t = task({ recurring: true });
    await service.execute('task.save', t);
    now += 86400000;
    service.refresh();
    const occurrence = service.state().tasks.find((v) => v.date === shiftDate(t.date, 1))!;
    await service.execute('task.delete', { id: occurrence.id });
    service.refresh();
    expect(service.state().tasks).toHaveLength(1);
    now += 86400000;
    service.refresh();
    expect(service.state().tasks).toHaveLength(2);
  });
  it('stops recurrence when requested and clears deleted goal links from templates', async () => {
    const g = goal(),
      t = task({ recurring: true, goalId: g.id });
    await service.execute('goal.save', g);
    await service.execute('task.save', t);
    await service.execute('goal.delete', { id: g.id });
    now += 86400000;
    service.refresh();
    expect(service.state().tasks.every((v) => v.goalId === null)).toBe(true);
    const next = service.state().tasks.find((v) => v.date === shiftDate(t.date, 1))!;
    await service.execute('task.save', { ...next, recurring: false });
    now += 86400000;
    service.refresh();
    expect(service.state().tasks).toHaveLength(2);
  });
  it('reverts in-memory state to the saved image if atomic file replacement fails', async () => {
    const t = task();
    await service.execute('task.save', t);
    const spy = vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
      throw new Error('Simulated disk error');
    });
    try {
      await expect(service.execute('task.save', { ...t, title: 'Unsaved change' })).rejects.toThrow(
        'Simulated disk error',
      );
      expect(service.state().tasks[0].title).toBe(t.title);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('complete import validation', () => {
  it('rejects invalid recurring templates before replacing any data', async () => {
    const t = task();
    await service.execute('task.save', t);
    const exported = service.exportData();
    const template = task({
      recurring: true,
      seriesId: crypto.randomUUID(),
      goalId: crypto.randomUUID(),
    });
    expect(() =>
      service.importData({ ...exported, tasks: [], recurrenceTemplates: [template] }),
    ).toThrow('invalid recurring task template');
    expect(service.state().tasks[0].id).toBe(t.id);
  });
  it('rejects impossible tracking dates and inconsistent completed goals', async () => {
    const exported = service.exportData();
    expect(() => service.importData({ ...exported, trackingStart: '2026-02-30' })).toThrow();
    await expect(
      service.execute('goal.save', { ...goal(), status: 'completed', current: 0 }),
    ).rejects.toThrow('measurable target');
  });
});
