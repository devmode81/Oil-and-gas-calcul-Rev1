import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { REPORT, analyzeReport, componentSeries, stepPeriod, type SeriesMap } from '../shared/reports.ts';
import { computeReaction, nyCloseMs, type Tick } from '../shared/reactions.ts';
import { parseBeaIcs } from '../shared/parsers.ts';
import { outlookOf } from '../shared/engine.ts';
import type { CalEvent } from '../shared/types.ts';

// Real BLS data (jobs, PPI, JOLTS to Nov 2026), the calendar for the week of 1 Dec 2026, and 5-minute bars around
// the JOLTS (1 Dec, 10:00 ET) and payrolls (4 Dec, 8:30 ET) releases.
const fx = JSON.parse(readFileSync(new URL('./fixtures/reports_jobs_jolts.json', import.meta.url), 'utf8')) as { series: SeriesMap; events: CalEvent[]; ticks: Tick[] };
const now = new Date('2026-12-05T09:45:00Z');

describe('report analysis', () => {
  it('steps monthly and quarterly periods', () => {
    expect(stepPeriod('2026-01', -1)).toBe('2025-12');
    expect(stepPeriod('2026-Q1', -1)).toBe('2025-Q4');
    expect(stepPeriod('2025-11', 12)).toBe('2026-11');
  });

  it('builds component series, bridging a missing base month for y/y', () => {
    const map: SeriesMap = { X: [{ p: '2024-09', v: 100 }, { p: '2024-11', v: 102 }, { p: '2025-09', v: 103 }, { p: '2025-10', v: 104 }, { p: '2025-11', v: 105 }] };
    const yoy = componentSeries({ id: 'y', name: 'y', series: ['X'], calc: 'yoy', unit: '%', decimals: 1, hawk: 0, w: 0, note: '' }, map, 'M');
    const oct = yoy.find((p) => p.p === '2025-10')!;
    expect(oct.v).toBeCloseTo((104 / Math.sqrt(100 * 102) - 1) * 100, 6);
    const mom = componentSeries({ id: 'm', name: 'm', series: ['X'], calc: 'mom', unit: '%', decimals: 1, hawk: 0, w: 0, note: '' }, map, 'M');
    expect(mom.map((p) => p.p)).toEqual(['2025-10', '2025-11']);
  });

  it('reads the November jobs report component by component', () => {
    const a = analyzeReport(REPORT.jobs, fx.series, { events: fx.events, now })!;
    expect(a.period).toBe('2026-11');
    expect(a.releasedAt).toBe('2026-12-04T13:30:00.000Z');
    const by = Object.fromEntries(a.components.map((c) => [c.id, c]));
    expect(by.nfp.value).toBe(-6);
    expect(by.nfp.consensus).toBe(92);
    expect(by.nfp.s).toBeLessThan(0);                     // weak payrolls: dovish
    expect(by.unrate.consensus).toBe(4.1);
    expect(by.unrate.s).toBeGreaterThan(0);               // lower unemployment: hawkish
    expect(by.revision.value).toBe(-21);                  // from the calendar's previous (165k) vs revised October
    expect(by.nfp.revisionBasis).toBe('calendar');
    expect(a.score).toBeGreaterThan(0);
    expect(a.stance).toMatch(/dovish/i);
    expect(a.expected.gold).toBe(1);
    expect(a.expected.us2y).toBe(-1);
    expect(a.expected.be10).toBe(0);                      // no reliable breakeven call from a jobs report
    expect(a.takeaways.length).toBeGreaterThanOrEqual(4);
    expect(a.takeaways.join(' ')).toMatch(/revised down/);
    expect(a.history.length).toBe(12);
    expect(a.sig).toBe('2026-11|-6.000');
  });

  it('uses a stored vintage for two-month payroll revisions', () => {
    const ces = fx.series.CES0000000001;
    const before: SeriesMap = { CES0000000001: ces.slice(0, -1).map((p, i, arr) => (i >= arr.length - 2 ? { ...p, v: p.v + 30 } : p)) };
    const a = analyzeReport(REPORT.jobs, fx.series, { events: fx.events, now, before })!;
    const nfp = a.components.find((c) => c.id === 'nfp')!;
    expect(nfp.revisionBasis).toBe('vintage');
    expect(nfp.revision).toBeCloseTo(-30, 6);             // both prior levels were 30k higher before
  });

  it('reads JOLTS as hawkish when openings beat and layoffs fall', () => {
    const a = analyzeReport(REPORT.jolts, fx.series, { events: fx.events, now })!;
    expect(a.period).toBe('2026-10');
    expect(a.releasedAt).toBe('2026-12-01T15:00:00.000Z');
    expect(a.components[0].consensus).toBe(7.44);
    expect(a.score).toBeLessThan(-10);
    expect(a.expected.gold).toBe(-1);
  });
});

describe('market reaction check', () => {
  it('finds the payrolls reaction consistent with a dovish read', () => {
    const a = analyzeReport(REPORT.jobs, fx.series, { events: fx.events, now })!;
    const re = computeReaction(a.expected, a.releasedAt, fx.ticks, null, now, false);
    expect(re.window).toBe('2h');
    expect(re.cells.gold.h2!).toBeGreaterThan(1);
    expect(re.cells.dxy.h2!).toBeLessThan(0);
    expect(re.marks.gold).toBe('agree');
    expect(re.marks.us2y).toBe('nodata');                // no 2-year intraday data in the bars
    expect(re.verdict).toBe('Consistent');
    expect(re.impliedLabel).toBe('dovish');
    expect(re.status).toBe('partial');                  // stays open until the official 2Y and real-yield closes post
  });

  it('adds close-to-close moves only once the official close is posted', () => {
    const a = analyzeReport(REPORT.jobs, fx.series, { events: fx.events, now })!;
    const ds = { dates: ['2026-12-03', '2026-12-04'], cols: { us2y: [4.8, 4.7], real10: [2.1, 2.05], us10y: [5.05, 4.99], be10: [2.95, 2.94], gld: [340, 345] } };
    const pending = computeReaction(a.expected, a.releasedAt, fx.ticks, { ds, asOf: { us2y: '2026-12-03', real10: '2026-12-03', us10y: '2026-12-03' } }, now, false);
    expect(pending.cells.us2y.close).toBeNull();
    const posted = computeReaction(a.expected, a.releasedAt, fx.ticks, { ds, asOf: { us2y: '2026-12-04', real10: '2026-12-04', us10y: '2026-12-04' } }, now, false);
    expect(posted.cells.us2y).toMatchObject({ close: -10, basis: 'daily' });
    expect(posted.marks.us2y).toBe('agree');
    expect(posted.status).toBe('final');
    expect(posted.text).toMatch(/2Y −10 bp on the day/);
  });

  it('finds the JOLTS reaction consistent with a hawkish read', () => {
    const a = analyzeReport(REPORT.jolts, fx.series, { events: fx.events, now })!;
    const re = computeReaction(a.expected, a.releasedAt, fx.ticks, null, now, false);
    expect(re.verdict).toBe('Consistent');
    expect(re.impliedLabel).toBe('hawkish');
  });

  it('waits 30 minutes, flags against-moves and handles unknown release times', () => {
    const exp = { us2y: 1, us10y: 1, real10: 1, be10: 0, dxy: 1, spx: 0, vix: 0, gold: -1 } as const;
    const R = Date.parse('2026-12-04T13:30:00Z');
    expect(computeReaction(exp, new Date(R).toISOString(), fx.ticks, null, new Date(R + 10 * 60000), false).verdict).toBe('Awaiting reaction');
    expect(computeReaction(exp, null, fx.ticks, null, now, false).status).toBe('untracked');
    const re = computeReaction(exp, new Date(R).toISOString(), fx.ticks, null, now, false);   // hawkish call on a dovish move
    expect(re.verdict).toBe('Inconsistent');
    expect(re.marks.gold).toBe('against');
  });

  it('ends the reaction window at the New York close', () => {
    expect(new Date(nyCloseMs(Date.parse('2026-12-04T13:30:00Z'))).toISOString()).toBe('2026-12-04T22:00:00.000Z');
    expect(new Date(nyCloseMs(Date.parse('2026-07-02T12:30:00Z'))).toISOString()).toBe('2026-07-02T21:00:00.000Z');
  });
});

describe('outlook and schedule', () => {
  it('labels the five-step outlook', () => {
    expect(outlookOf(25).label).toBe('Bullish');
    expect(outlookOf(12)).toEqual({ label: 'Neutral, bullish lean', lean: 'bullish' });
    expect(outlookOf(3).label).toBe('Neutral');
    expect(outlookOf(-9).label).toBe('Neutral, bearish lean');
    expect(outlookOf(-20).label).toBe('Bearish');
  });

  it('parses the BEA release schedule', () => {
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261223T133000Z\r\nSUMMARY:Personal Income and Outlays\\, November 2026\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20261125T133000Z\r\nSUMMARY:GDP (Second Estimate) and Corporate Profits\\, 3rd\r\n  Quarter 2026\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const s = parseBeaIcs(ics);
    expect(s).toEqual([
      { title: 'GDP (Second Estimate) and Corporate Profits, 3rd Quarter 2026', time: '2026-11-25T13:30:00.000Z' },
      { title: 'Personal Income and Outlays, November 2026', time: '2026-12-23T13:30:00.000Z' },
    ]);
    expect(REPORT.gdp.bea!.test(s[0].title)).toBe(true);
    expect(REPORT.pce.bea!.test(s[1].title)).toBe(true);
  });
});
