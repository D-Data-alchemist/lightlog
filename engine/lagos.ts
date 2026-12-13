/** Days and clock times in Africa/Lagos: always one hour ahead of UTC, with no summer time. */
import type { Interval } from "./supply.ts";

const OFFSET = 3_600_000;
export const DAY = 86_400_000;

/** "2026-12-13" */
export const lagosDay = (ms: number) => new Date(ms + OFFSET).toISOString().slice(0, 10);
export const dayStart = (day: string) => Date.parse(`${day}T00:00:00+01:00`);
/** "18:05" */
export const lagosTime = (ms: number) => new Date(ms + OFFSET).toISOString().slice(11, 16);
/** "2026-12-13T18:05:00+01:00" */
export const lagosStamp = (ms: number) =>
  `${new Date(ms + OFFSET).toISOString().slice(0, 19)}+01:00`;

export type DailyHours = {
  day: string;
  onMs: number;
  offMs: number;
  unknownMs: number;
  /** Average over the known time. Null when nothing is known. */
  confidence: number | null;
};

/** Split intervals at midnight in Lagos and add them up. */
export function dailyHours(intervals: Interval[]): DailyHours[] {
  const days = new Map<string, DailyHours & { weight: number }>();
  for (const interval of intervals) {
    for (let start = interval.start; start < interval.end; ) {
      const day = lagosDay(start);
      const end = Math.min(interval.end, dayStart(day) + DAY);
      const row = days.get(day) ?? { day, onMs: 0, offMs: 0, unknownMs: 0, confidence: null, weight: 0 };
      row[`${interval.state}Ms`] += end - start;
      row.weight += (end - start) * interval.confidence;
      days.set(day, row);
      start = end;
    }
  }
  return [...days.values()].map(({ weight, ...row }) => {
    const known = row.onMs + row.offMs;
    return { ...row, confidence: known ? Math.round(weight / known) : null };
  });
}
