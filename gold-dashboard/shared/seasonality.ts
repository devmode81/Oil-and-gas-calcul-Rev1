// Seasonality: how each calendar month has gone for the metal over the last 15 complete years, from month-end futures
// closes (the last daily close of each month).
import { isNum, round } from './util.ts';
import type { Bar } from './types.ts';

export interface MonthStat { m: number; avg: number; median: number; win: number; n: number; best: number; worst: number }
export interface SeasonMetal { from: number; to: number; months: MonthStat[]; path: number[] }
export interface SeasonRead { score: number; month: MonthStat; next: MonthStat; text: string }

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Daily (or monthly) bars, in time order → per-month return statistics over the last `years` complete years. */
export function seasonality(bars: Bar[], now: Date, years = 15): SeasonMetal | null {
  // one close per (year, month), keyed in UTC; the current month is incomplete and excluded
  const close = new Map<string, number>();
  for (const b of bars) {
    const d = new Date(b[0] * 1000 + 12 * 3600e3);
    if (isNum(b[4]) && b[4] > 0) close.set(`${d.getUTCFullYear()}-${d.getUTCMonth()}`, b[4]);
  }
  const lastYear = now.getUTCFullYear() - 1, firstYear = lastYear - years + 1;
  const rets: number[][] = Array.from({ length: 12 }, () => []);
  // the last `years` complete years, plus the completed months of the current year
  for (let y = firstYear; y <= now.getUTCFullYear(); y++) {
    for (let m = 0; m < 12; m++) {
      if (y === now.getUTCFullYear() && m >= now.getUTCMonth()) break;
      const cur = close.get(`${y}-${m}`), prev = close.get(m === 0 ? `${y - 1}-11` : `${y}-${m - 1}`);
      if (isNum(cur) && isNum(prev)) rets[m].push((cur / prev - 1) * 100);
    }
  }
  if (rets.some((r) => r.length < 5)) return null;
  const months: MonthStat[] = rets.map((r, m) => {
    const s = [...r].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return {
      m, n: r.length,
      avg: round(r.reduce((a, b) => a + b, 0) / r.length, 2),
      median: round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2, 2),
      win: round(r.filter((x) => x > 0).length / r.length, 3),
      best: round(s[s.length - 1], 2), worst: round(s[0], 2),
    };
  });
  // the average year: cumulative average return through the months
  let cum = 0;
  const path = months.map((x) => (cum = round(cum + x.avg, 2)));
  return { from: firstYear, to: lastYear, months, path };
}

/** Reading for the current month: average and hit rate combined into −100..100. */
export function seasonRead(s: SeasonMetal, now: Date, name: string): SeasonRead {
  const month = s.months[now.getUTCMonth()], next = s.months[(now.getUTCMonth() + 1) % 12];
  const all = s.months.map((x) => x.avg);
  const sd = Math.sqrt(all.reduce((a, b) => a + b * b, 0) / all.length) || 1;
  const score = Math.max(-100, Math.min(100, Math.round(50 * (month.avg / sd) + 100 * (month.win - 0.5))));
  const up = Math.round(month.win * month.n);
  const text = `${name} rose in ${MONTH_NAMES[month.m]} in ${up} of the last ${month.n} years, by ${month.avg > 0 ? '+' : ''}${month.avg.toFixed(1)}% on average.`;
  return { score, month, next, text };
}

/** Keep only the last bar of each calendar month (for caching long daily history compactly). */
export function monthEnds(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const d = new Date(b[0] * 1000), last = out[out.length - 1];
    if (last) {
      const l = new Date(last[0] * 1000);
      if (l.getUTCFullYear() === d.getUTCFullYear() && l.getUTCMonth() === d.getUTCMonth()) { out[out.length - 1] = b; continue; }
    }
    out.push(b);
  }
  return out;
}
