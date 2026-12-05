import { describe, expect, it } from 'vitest';
import { monthEnds, seasonRead, seasonality } from '../shared/seasonality.ts';
import { pillarLabel, positioningPillar, surprisePillar } from '../shared/scorecard.ts';
import type { Bar, CftcRow, ReportsBundle } from '../shared/types.ts';

/** Daily bars for 2009–2026 where every January gains 5% and every other month is flat. */
function bars(): Bar[] {
  const out: Bar[] = [];
  let px = 100;
  for (let t = Date.UTC(2009, 0, 2); t < Date.UTC(2026, 11, 5); t += 86400e3) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    if (d.getUTCMonth() === 0) px *= 1.05 ** (1 / 21);
    out.push([t / 1000, px, px, px, px, 0]);
  }
  return out;
}

describe('seasonality', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const s = seasonality(monthEnds(bars()), now)!;

  it('keeps one bar per month', () => {
    const m = monthEnds(bars());
    expect(new Set(m.map((b) => new Date(b[0] * 1000).toISOString().slice(0, 7))).size).toBe(m.length);
  });

  it('measures each calendar month over the last 15 years plus this year', () => {
    expect(s.from).toBe(2011);
    expect(s.months[0].n).toBe(16);           // 2011–2026 Januaries
    expect(s.months[11].n).toBe(15);          // December 2026 is not complete
    expect(s.months[0].win).toBe(1);
    expect(s.months[0].avg).toBeGreaterThan(4);
    expect(s.months[5].avg).toBeCloseTo(0, 1);
  });

  it('reads the current month', () => {
    const r = seasonRead(s, new Date('2027-01-10T00:00:00Z'), 'Gold');
    expect(r.score).toBeGreaterThan(50);
    expect(r.text).toMatch(/rose in January in 16 of the last 16 years/);
    expect(seasonRead(s, now, 'Gold').score).toBeLessThan(0);   // a flat December loses on hit rate
  });
});

describe('scorecard pillars', () => {
  it('labels scores in five steps', () => {
    expect([60, 20, 0, -20, -60, null].map(pillarLabel)).toEqual(['Strongly bullish', 'Bullish', 'Neutral', 'Bearish', 'Strongly bearish', 'No data']);
  });

  it('weights recent releases most', () => {
    const rep = (id: string, scores: number[]) => ({ id, short: id, score: scores[scores.length - 1], history: scores.map((score, i) => ({ p: `2026-0${i + 1}`, score })) });
    const b = { reports: [rep('jobs', [-80, -80, 60]), rep('cpi', [0, 0, 40])] } as unknown as ReportsBundle;
    const p = surprisePillar(b);
    expect(p.score).toBeGreaterThan(0);       // the latest prints are dovish even though older ones were hawkish
    expect(p.detail).toMatch(/jobs dovish/);
    expect(surprisePillar(null).score).toBeNull();
  });

  it('reads fund flows, trimmed at crowded extremes', () => {
    const rows = (f: (i: number) => number): CftcRow[] => Array.from({ length: 160 }, (_, i) => ({ d: `w${i}`, long: 0, short: 0, net: f(i), oi: 1 }));
    const adding = positioningPillar(rows((i) => 1000 * Math.sin(i / 3) + (i > 155 ? 3000 * (i - 155) : 0)));
    expect(adding.score).toBeGreaterThan(0);
    expect(adding.detail).toMatch(/crowded/);
    const cutting = positioningPillar(rows((i) => 1000 * Math.sin(i / 3) - (i > 155 ? 800 * (i - 155) : 0)));
    expect(cutting.score).toBeLessThan(0);
    expect(positioningPillar([]).score).toBeNull();
  });
});
