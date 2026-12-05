import { aiLevel } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import {
  bucketOf,
  type DailyPosition,
  DailySchedule,
  dayNumberAt,
  dayStartMs,
  EVAL_BUCKETS,
  loadDailySeed,
  utcDate,
  WEEKDAY_RAMP,
  weekdayOf,
} from './schedule';

const synthetic = (perBucket: number): DailyPosition[] =>
  EVAL_BUCKETS.flatMap((b) =>
    Array.from({ length: perBucket }, (_, i) => ({
      id: `b${b.bucket}-${String(i).padStart(3, '0')}`,
      fen: `fen ${b.bucket} ${i}`,
      color: 'white' as const,
      eval: b.minCp,
      bucket: b.bucket,
    })),
  );

describe('days', () => {
  it('numbers UTC days from launch', () => {
    expect(dayNumberAt(Date.UTC(2026, 11, 1))).toBe(1);
    expect(dayNumberAt(Date.UTC(2026, 11, 1, 23, 59, 59, 999))).toBe(1);
    expect(dayNumberAt(Date.UTC(2026, 11, 31, 0, 0))).toBe(31);
    expect(utcDate(dayStartMs(31))).toBe('2026-12-31');
    expect(weekdayOf(1)).toBe(1); // 1 December 2026 is a Tuesday
    expect(weekdayOf(7)).toBe(0);
  });

  it('buckets evals and drops what is outside', () => {
    expect(bucketOf(149)).toBeNull();
    expect(bucketOf(150)).toBe(0);
    expect(bucketOf(EVAL_BUCKETS[1]!.minCp)).toBe(1);
    expect(bucketOf(1200)).toBe(EVAL_BUCKETS.length - 1);
    expect(bucketOf(1201)).toBeNull();
  });
});

describe('WEEKDAY_RAMP', () => {
  it('goes from a big edge and a weak computer on Monday to a small edge and a stronger one on Sunday', () => {
    expect(WEEKDAY_RAMP.map((r) => r.weekday)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    for (let i = 1; i < 7; i++) {
      const [prev, cur] = [WEEKDAY_RAMP[i - 1]!, WEEKDAY_RAMP[i]!];
      expect(cur.level).toBeGreaterThanOrEqual(prev.level);
      expect(Math.max(...cur.buckets)).toBeLessThanOrEqual(Math.max(...prev.buckets));
      expect(Math.min(...cur.buckets)).toBeLessThanOrEqual(Math.min(...prev.buckets));
    }
    expect(Math.min(...WEEKDAY_RAMP[0]!.buckets)).toBeGreaterThan(Math.max(...WEEKDAY_RAMP[6]!.buckets));
    expect(WEEKDAY_RAMP[6]!.level).toBeGreaterThan(WEEKDAY_RAMP[0]!.level);
  });

  it('only uses computer levels that sometimes play a weaker move, so a normal player can win', () => {
    for (const ramp of WEEKDAY_RAMP) expect(aiLevel(ramp.level).multipv).toBeGreaterThan(1);
  });
});

describe('DailySchedule', () => {
  it('picks the same position for a day on any server, from the weekday buckets', () => {
    const pool = synthetic(5);
    const a = new DailySchedule(pool);
    const b = new DailySchedule([...pool].reverse());
    for (let day = 1; day <= 60; day++) {
      const pick = a.forDay(day);
      expect(b.forDay(day).position.id).toBe(pick.position.id);
      const ramp = WEEKDAY_RAMP[weekdayOf(day)]!;
      expect(ramp.buckets).toContain(pick.position.bucket);
      expect(pick).toMatchObject({ number: day, date: utcDate(dayStartMs(day)), weekday: weekdayOf(day), level: ramp.level });
    }
  });

  it('repeats nothing until a weekday pool is used up, then reshuffles', () => {
    const s = new DailySchedule(synthetic(4));
    // Thursday draws from one bucket of 4 positions: 4 Thursdays cover all, the next 4 again.
    const thursdays = Array.from({ length: 8 }, (_, i) => s.forDay(3 + i * 7).position.id);
    expect(new Set(thursdays.slice(0, 4)).size).toBe(4);
    expect(new Set(thursdays.slice(4)).size).toBe(4);
    expect([...thursdays.slice(4)].sort()).toEqual([...thursdays.slice(0, 4)].sort());
  });

  it('refuses a seed that leaves a weekday empty', () => {
    expect(() => new DailySchedule(synthetic(1).filter((p) => p.bucket !== 0))).toThrow('Sunday');
  });

  it('works on the bundled seed, with every weekday stocked for two years', () => {
    const seed = loadDailySeed();
    expect(new DailySchedule(seed).forDay(7).position.bucket).toBe(WEEKDAY_RAMP[0]!.buckets[0]);
    for (const ramp of WEEKDAY_RAMP) expect(seed.filter((p) => ramp.buckets.includes(p.bucket)).length).toBeGreaterThanOrEqual(100);
    for (const p of seed) expect(bucketOf(p.eval)).toBe(p.bucket);
  });
});
