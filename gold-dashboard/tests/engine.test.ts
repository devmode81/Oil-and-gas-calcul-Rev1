import { describe, expect, it } from 'vitest';
import { deriveColumns, overlayLive, laggedDataset } from '../shared/dataset.ts';
import { zChangeSeries, overlapDiscount, assessHorizon, groupSeries } from '../shared/engine.ts';
import { runBacktest, rescore, computeStats } from '../shared/backtest.ts';
import { frame } from '../shared/technical.ts';
import { buildReleases } from '../shared/macro.ts';
import { buildDaily, buildLive } from '../shared/pipeline.ts';
import { makeDescriber } from '../shared/readings.ts';
import { GOLD_MODEL } from '../shared/registry.ts';
import { isNum, type Num } from '../shared/util.ts';
import type { Bar, Dataset } from '../shared/types.ts';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

/** Synthetic market where gold falls when real yields and the dollar rise. */
function synthetic(n = 1300, seed = 7, tail?: { real: number; dxy: number }): Dataset {
  const r = rng(seed);
  const dates: string[] = [];
  const d = new Date(Date.UTC(2021, 0, 4));
  while (dates.length < n) { const w = d.getUTCDay(); if (w > 0 && w < 6) dates.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  const cols: Record<string, Num[]> = {};
  const series = (id: string) => (cols[id] = new Array(n).fill(null));
  for (const id of ['real10', 'real5', 'us10y', 'us5y', 'us2y', 'effr', 'dxy', 'usdcnh', 'vix', 'spx', 'hyg', 'ief', 'epu', 'cftcGold', 'cftcSilver', 'oil', 'copper', 'tan', 'gc', 'si', 'gld', 'slv', 'move', 'eurusd', 'usdjpy']) series(id);
  let real = 1.5, be = 2.3, two = 4.0, dxy = 100, gold = 1800, silver = 24, vix = 16, spx = 4000, oil = 70, cu = 4, cnh = 6.9;
  for (let i = 0; i < n; i++) {
    let dReal = 0.05 * gauss(r), dDxy = 0.004 * gauss(r);
    if (tail && i >= n - 5) { dReal = tail.real / 5; dDxy = tail.dxy / 5; }
    real += dReal; be += 0.02 * gauss(r); two += 0.04 * gauss(r) + 0.3 * dReal;
    dxy *= Math.exp(dDxy);
    const gRet = -0.12 * dReal - 0.8 * dDxy + 0.006 * gauss(r);
    gold *= Math.exp(gRet); silver *= Math.exp(1.4 * gRet + 0.008 * gauss(r));
    vix = Math.max(9, vix * Math.exp(0.05 * gauss(r))); spx *= Math.exp(0.01 * gauss(r));
    oil *= Math.exp(0.02 * gauss(r)); cu *= Math.exp(0.012 * gauss(r)); cnh *= Math.exp(0.002 * gauss(r));
    cols.real10[i] = real; cols.real5[i] = real - 0.2; cols.us10y[i] = real + be; cols.us5y[i] = real - 0.2 + be - 0.1;
    cols.us2y[i] = two; cols.effr[i] = 4.0; cols.dxy[i] = dxy; cols.usdcnh[i] = cnh; cols.vix[i] = vix; cols.spx[i] = spx;
    cols.hyg[i] = 75 * Math.exp(0.003 * gauss(r)); cols.ief[i] = 95; cols.epu[i] = 120 + 30 * gauss(r);
    cols.cftcGold[i] = 150 + 10 * Math.sin(i / 40); cols.cftcSilver[i] = 30 + 5 * Math.sin(i / 50);
    cols.oil[i] = oil; cols.copper[i] = cu; cols.tan[i] = 40; cols.gc[i] = gold * 1.01; cols.si[i] = silver * 1.01;
    cols.gld[i] = gold / 10.8; cols.slv[i] = silver * 0.9; cols.move[i] = 90; cols.eurusd[i] = 1.08; cols.usdjpy[i] = 150;
  }
  deriveColumns(cols, n);
  return { dates, cols };
}

describe('engine', () => {
  it('z-scores are scaled to typical moves', () => {
    const ds = synthetic();
    const z = zChangeSeries(ds.cols.real10, 5, 'abs').filter(isNum) as number[];
    const rms = Math.sqrt(z.reduce((s, v) => s + v * v, 0) / z.length);
    expect(rms).toBeGreaterThan(0.8);
    expect(rms).toBeLessThan(1.25);
  });

  it('falling real yields and dollar → bullish gold; rising → bearish', () => {
    const fresh = new Proxy({}, { get: () => true }) as Record<string, boolean>;
    const bull = synthetic(1300, 11, { real: -0.4, dxy: -0.025 });
    const a = assessHorizon(bull, 'gold', 'short', { fresh, describe: makeDescriber(bull), priceId: 'gld' });
    expect(a.score).toBeGreaterThan(20);
    expect(a.bias).toBe('bullish');
    expect(a.supportive[0].id === 'real10' || a.supportive[0].id === 'dxy').toBe(true);
    const contribSum = a.groups.flatMap((g) => g.members).reduce((s, m) => s + m.contrib, 0);
    expect(Math.abs(contribSum - a.score)).toBeLessThan(2);

    const bear = synthetic(1300, 11, { real: 0.4, dxy: 0.025 });
    const b = assessHorizon(bear, 'gold', 'short', { fresh, describe: makeDescriber(bear), priceId: 'gld' });
    expect(b.bias).toBe('bearish');
    expect(b.confidence).toBeGreaterThan(0);
    expect(b.confidence).toBeLessThanOrEqual(100);
  });

  it('confidence cannot be High while the price moves against the call', () => {
    const fresh = new Proxy({}, { get: () => true }) as Record<string, boolean>;
    const ds = synthetic(1300, 11, { real: 0.4, dxy: 0.025 });
    const n = ds.dates.length;
    for (let i = n - 5; i < n; i++) ds.cols.gld[i] = (ds.cols.gld[n - 6] as number) * (1 + 0.012 * (i - n + 6));   // gold rallies ~6% into a bearish read
    const a = assessHorizon(ds, 'gold', 'short', { fresh, describe: makeDescriber(ds), priceId: 'gld' });
    expect(a.bias).toBe('bearish');
    expect(a.confParts.confirmation).toBeLessThanOrEqual(0.3);
    expect(a.confidence).toBeLessThan(70);
    expect(a.confLabel).not.toBe('High');
  });

  it('overlap discount shares weight between groups that move together', () => {
    const same = Array.from({ length: 300 }, (_, i) => Math.sin(i / 7));
    const other = Array.from({ length: 300 }, (_, i) => Math.cos(i / 3.1));
    const scores: Record<string, Num[]> = { realYields: same, usd: same.map((v) => v * 0.9), fed: other, inflation: other.map((v) => -v), risk: other.map((v, i) => (i % 2 ? v : -v)) };
    const ov = overlapDiscount(GOLD_MODEL, scores, 299);
    expect(ov.mult.realYields).toBeLessThan(0.7);
    expect(ov.mult.usd).toBeLessThan(0.7);
    expect(ov.pairs.realYields[0].with).toBe('usd');
  });

  it('backtest finds the planted relationship without look-ahead', () => {
    const ds = synthetic(1300, 3);
    const bt = runBacktest(laggedDataset(ds), 'gold', 'gld');
    expect(bt.dates.length).toBeGreaterThan(900);
    // contemporaneous relationship only: forward IC should be near zero, never strongly positive by construction
    expect(Math.abs(bt.stats.short.ic ?? 0)).toBeLessThan(0.15);
    const re = rescore('gold', bt.groups.short, { realYields: 50, usd: 50, fed: 0, inflation: 0, risk: 0 });
    expect(re.length).toBe(bt.dates.length);
    const st = computeStats(re, bt.fwd.short, bt.groups.short);
    expect(st.n).toBeGreaterThan(800);
  });

  it('live overlay splices Treasury yields by change and appends a new day', () => {
    const ds = synthetic(400, 5);
    const lastDay = ds.dates[ds.dates.length - 1];
    const next = new Date(lastDay + 'T00:00:00Z'); do next.setUTCDate(next.getUTCDate() + 1); while ([0, 6].includes(next.getUTCDay()));
    const day = next.toISOString().slice(0, 10);
    const lastReal = ds.cols.real10[ds.cols.real10.length - 1] as number;
    const { ds: out, liveIds } = overlayLive(ds, {
      US10YTIP: { last: 2.0, prev: 1.9, time: null, day },     // different basis, +10 bp today
      '.DXY': { last: 101.5, prev: 101, time: null, day },
    });
    expect(out.dates[out.dates.length - 1]).toBe(day);
    expect(out.cols.real10[out.dates.length - 1]).toBeCloseTo(lastReal + 0.1, 6);
    expect(out.cols.dxy[out.dates.length - 1]).toBe(101.5);
    expect(liveIds.has('real10')).toBe(true);
    expect(isNum(out.cols.be10[out.dates.length - 1])).toBe(true);
  });

  it('weekend ticks map to Friday and lagging official yields still get the live change', () => {
    const ds = synthetic(400, 5);
    const n = ds.dates.length;
    const lastDay = ds.dates[n - 1];                       // a weekday
    const official = ds.dates[n - 2];                      // official yield published one day behind
    ds.cols.us10y[n - 1] = ds.cols.us10y[n - 2];           // forward-filled onto the last row
    const sat = new Date(lastDay + 'T12:00:00Z'); while (sat.getUTCDay() !== 6) sat.setUTCDate(sat.getUTCDate() + 1);
    const satDay = sat.toISOString().slice(0, 10);
    const { ds: out, liveDay } = overlayLive(ds, {
      'XAU=': { last: 1, prev: 1, time: null, day: satDay },
      US10Y: { last: 4.5, prev: 4.6, time: null, day: lastDay },
    }, { us10y: official }, satDay);
    expect(out.dates.length).toBe(n);
    expect(liveDay <= lastDay).toBe(true);
    expect(out.cols.us10y[n - 1]).toBeCloseTo((ds.cols.us10y[n - 2] as number) - 0.1, 6);
  });

  it('technical frame recognises a clean uptrend', () => {
    const bars: Bar[] = Array.from({ length: 260 }, (_, i) => { const c = 100 + i * 0.5 + Math.sin(i) * 0.3; return [i * 86400, c, c + 1, c - 1, c, 1000]; });
    const f = frame('D', bars);
    expect(f.state).toBe('up');
    expect(f.ema50! < f.ema20!).toBe(true);
  });
});

describe('macro releases', () => {
  it('computes payroll changes, m/m and y/y and matches the calendar forecast', () => {
    const pts = Array.from({ length: 30 }, (_, i) => {
      const y = 2024 + Math.floor((i + 5) / 12), m = ((i + 5) % 12) + 1;
      return { p: `${y}-${String(m).padStart(2, '0')}`, v: 158000 + i * 100 };
    });
    const last = pts[pts.length - 1].p;
    const views = buildReleases({ CES0000000001: pts, CUSR0000SA0: pts.map((p, i) => ({ p: p.p, v: 300 + i })) }, [
      { id: 'x', title: 'Non-Farm Employment Change', country: 'USD', time: '2026-12-04T08:30:00-05:00', impact: 'High', forecast: '92K', previous: '', kind: 'data' },
    ], new Date('2026-12-05T12:00:00Z'));
    const nfp = views.find((v) => v.id === 'nfp')!;
    expect(nfp.latest).toMatchObject({ period: last, value: 100 });
    if (last === '2026-11') expect(nfp.surprise).toMatchObject({ forecast: '92K', diff: 8 });
    const cpi = views.find((v) => v.id === 'cpi')!;
    expect(cpi.latest!.value).toBeCloseTo(((300 + 29) / (300 + 17) - 1) * 100, 1);
  });
});

describe('pipeline', () => {
  it('builds complete live and daily bundles', () => {
    const base = synthetic(1300, 21);
    const now = new Date('2026-12-04T15:00:00Z');
    const h1: Bar[] = Array.from({ length: 600 }, (_, i) => [1_790_000_000 + i * 3600, 100, 101, 99, 100 + Math.sin(i / 20), 10]);
    const d1: Bar[] = Array.from({ length: 400 }, (_, i) => [1_760_000_000 + i * 86400, 100, 101, 99, 100 + i * 0.1, 10]);
    const day = base.dates[base.dates.length - 1];
    const live = buildLive({
      base, asOf: {}, quotes: { 'XAU=': { last: 3800, prev: 3760, time: null, day }, 'XAG=': { last: 46, prev: 45.5, time: null, day } },
      calendar: [], fomc: [{ start: '2026-12-08', end: '2026-12-09', sep: true }], news: [], prev: null,
      bars: { gold: { h1, d1 }, silver: { h1, d1 } }, health: {},
    }, now);
    expect(live.gold.horizons.short.groups.length).toBe(5);
    expect(live.gold.horizons.short.outlook.label).toMatch(/Bullish|Bearish|Neutral/);
    expect(live.narrative.gold.feeders).toBeInstanceOf(Array);
    expect(live.silver.horizons.short.groups.length).toBe(7);
    expect(live.narrative.gold.headline).toMatch(/^Gold: /);
    expect(live.eventRisk.level).not.toBe('Low');
    expect(live.indicators.gold.value).toBe(3800);
    expect(live.indicators.gsr.value).toBeCloseTo(82.61, 1);
    expect(JSON.stringify(live)).not.toMatch(/NaN|Infinity/);
    const daily = buildDaily(base, now);
    expect(daily.backtest.gold.dates.length).toBeGreaterThan(500);
    expect(daily.regime.dates.length).toBeGreaterThan(50);
    expect(JSON.stringify(daily)).not.toMatch(/NaN|Infinity/);
    expect(groupSeries(base, GOLD_MODEL[0], 5).score.length).toBe(base.dates.length);
  });
});
