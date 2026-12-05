import { describe, it, expect } from 'vitest';
import {
  calendar365,
  completion,
  dateSchema,
  heatLevel,
  localDate,
  remaining,
  shiftDate,
  streaks,
  taskSchema,
  type Session,
} from '../src/shared/domain';
const session: Session = {
  id: crypto.randomUUID(),
  taskId: null,
  goalId: null,
  kind: 'focus',
  status: 'running',
  durationMs: 60000,
  remainingMs: 30000,
  deadline: 90000,
  startedAt: 30000,
  endedAt: null,
};
describe('calendar and validation', () => {
  it('uses local calendar days across month/year boundaries', () => {
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(localDate(new Date(2026, 11, 5, 0, 2))).toBe('2026-12-05');
  });
  it('returns exactly 365 unique days including today', () => {
    const dates = calendar365('2026-12-05');
    expect(dates).toHaveLength(365);
    expect(new Set(dates).size).toBe(365);
    expect(dates.at(-1)).toBe('2026-12-05');
    expect(dates[0]).toBe('2025-12-06');
  });
  it.each(['2026-02-30', '2026-13-01', 'not-a-date', '2026-1-1'])(
    'rejects invalid date %s',
    (date) => expect(dateSchema.safeParse(date).success).toBe(false),
  );
  it('rejects negative task duration and empty titles', () => {
    const base = {
      id: crypto.randomUUID(),
      title: 'Read',
      date: '2026-12-05',
      start: '18:00',
      end: '17:00',
    };
    expect(taskSchema.safeParse(base).success).toBe(false);
    expect(taskSchema.safeParse({ ...base, start: '16:00' }).success).toBe(true);
    expect(taskSchema.safeParse({ ...base, title: '   ' }).success).toBe(false);
  });
});
describe('transparent daily progress', () => {
  it('never rewards simply opening the application', () => expect(completion(0, 0, 0)).toBe(0));
  it.each([
    [0, 4, 0],
    [1, 4, 25],
    [2, 4, 50],
    [3, 4, 75],
    [4, 4, 100],
  ])('calculates %s of %s tasks', (done, total, expected) =>
    expect(completion(done, total, 0)).toBe(expected),
  );
  it('averages explicit targets and caps each at 100%', () => {
    expect(completion(2, 3, 0, 4, 60)).toBe(25);
    expect(completion(10, 10, 30, 4, 60)).toBe(75);
    expect(completion(0, 0, 60, 0, 60)).toBe(100);
  });
  it.each([
    [0, 0],
    [1, 1],
    [25, 1],
    [34, 2],
    [50, 2],
    [67, 3],
    [99, 3],
    [100, 4],
  ])('maps %s percent to heatmap level %s', (percent, level) =>
    expect(heatLevel(percent)).toBe(level),
  );
});
describe('consistency streaks', () => {
  it('does not erase yesterday’s streak for an unfinished today', () =>
    expect(
      streaks(
        [
          { date: '2026-12-03', percent: 100 },
          { date: '2026-12-04', percent: 100 },
          { date: '2026-12-05', percent: 50 },
        ],
        '2026-12-05',
      ),
    ).toEqual({ current: 2, longest: 2 }));
  it('requires full completion and calculates separated runs', () =>
    expect(
      streaks(
        [
          { date: '2026-12-01', percent: 100 },
          { date: '2026-12-02', percent: 100 },
          { date: '2026-12-03', percent: 99 },
          { date: '2026-12-05', percent: 100 },
        ],
        '2026-12-05',
      ),
    ).toEqual({ current: 1, longest: 2 }));
  it('returns zero for empty activity', () =>
    expect(streaks([])).toEqual({ current: 0, longest: 0 }));
});
describe('timestamp timer', () => {
  it('uses absolute timestamps, clamps at zero', () => {
    expect(remaining(session, 50000)).toBe(40000);
    expect(remaining(session, 100000)).toBe(0);
  });
  it('does not decrement a paused timer', () =>
    expect(remaining({ ...session, status: 'paused' }, 999999)).toBe(30000));
});
