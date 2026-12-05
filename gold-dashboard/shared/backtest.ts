// Historical replay of the model (look-ahead safe: official series lagged to their publication time),
// with the statistics the History page shows. Pure functions so the browser can re-run them with custom weights.
import { BIAS_THRESHOLD, HORIZONS, MODELS, Z_LOOKBACK, type GroupDef, type HorizonId, type Metal } from './registry.ts';
import { compositeSeries, groupSeries, dailyReturns, type GroupSeries } from './engine.ts';
import { finitePairs, isNum, pearson, round, spearman, std, type Num } from './util.ts';
import type { BacktestMetal, BacktestStats, Dataset, RegimeSeries } from './types.ts';

export function forwardReturns(px: Num[], h: number): Num[] {
  return px.map((v, i) => {
    const w = px[i + h];
    return isNum(v) && isNum(w) && v > 0 && w > 0 ? round(100 * Math.log(w / v), 3) : null;
  });
}

export function computeStats(score: Num[], fwd: Num[], groups: Record<string, Num[]>): BacktestStats {
  const [s, f] = finitePairs(score, fwd);
  const sd = std(f);
  let nBull = 0, nBear = 0, nNeutral = 0, upBull = 0, dnBear = 0, up = 0, sBull = 0, sBear = 0, sNeu = 0, missed = 0;
  for (let i = 0; i < s.length; i++) {
    if (f[i] > 0) up++;
    if (s[i] >= BIAS_THRESHOLD) { nBull++; sBull += f[i]; if (f[i] > 0) upBull++; }
    else if (s[i] <= -BIAS_THRESHOLD) { nBear++; sBear += f[i]; if (f[i] < 0) dnBear++; }
    else { nNeutral++; sNeu += f[i]; if (isNum(sd) && Math.abs(f[i]) > sd) missed++; }
  }
  const groupIC: Record<string, number | null> = {};
  for (const [g, arr] of Object.entries(groups)) {
    const [x, y] = finitePairs(arr, fwd);
    const ic = x.length > 30 ? spearman(x, y) : NaN;
    groupIC[g] = isNum(ic) ? round(ic, 3) : null;
  }
  const ic = s.length > 30 ? spearman(s, f) : NaN;
  const r = (a: number, b: number, d = 3) => (b ? round(a / b, d) : null);
  return {
    n: s.length, ic: isNum(ic) ? round(ic, 3) : null,
    hitBull: r(upBull, nBull), hitBear: r(dnBear, nBear), baseUp: r(up, s.length),
    nBull, nBear, nNeutral,
    avgBull: r(sBull, nBull, 2), avgBear: r(sBear, nBear, 2), avgNeutral: r(sNeu, nNeutral, 2),
    falsePos: nBull - upBull, falseNeg: nBear - dnBear, missed,
    groupIC,
  };
}

/** Rebuild GroupSeries objects from compact per-group score arrays (coverage = 1 where data exists). */
export function groupSeriesFromScores(model: GroupDef[], groups: Record<string, Num[]>): Record<string, GroupSeries> {
  const out: Record<string, GroupSeries> = {};
  for (const g of model) {
    const score = groups[g.id] ?? [];
    out[g.id] = { score, coverage: score.map((v) => (isNum(v) ? 1 : 0)), memberZ: {} };
  }
  return out;
}

/** Recompute the composite history for custom group weights (used by the in-browser weight lab). */
export function rescore(metal: Metal, groups: Record<string, Num[]>, weights: Record<string, number>): Num[] {
  const model = MODELS[metal];
  const n = Object.values(groups)[0]?.length ?? 0;
  const gs = groupSeriesFromScores(model, groups);
  return compositeSeries(model, gs, n, weights).map((v) => (isNum(v) ? round(v, 1) : null));
}

export function runBacktest(lagged: Dataset, metal: Metal, priceId: string, keep = 1000): BacktestMetal {
  const model = MODELS[metal];
  const n = lagged.dates.length;
  const start = Math.max(Z_LOOKBACK + 25, n - keep);
  const px = lagged.cols[priceId] ?? [];
  const cut = <T,>(a: T[]) => a.slice(start);
  const score = {} as Record<HorizonId, Num[]>;
  const groups = {} as Record<HorizonId, Record<string, Num[]>>;
  const fwd = {} as Record<HorizonId, Num[]>;
  const stats = {} as Record<HorizonId, BacktestStats>;
  for (const hz of HORIZONS) {
    const gsRaw: Record<string, GroupSeries> = {};
    for (const g of model) gsRaw[g.id] = groupSeries(lagged, g, hz.h);
    // coverage = 1 where present, matching what the browser can reproduce
    const compact: Record<string, Num[]> = {};
    for (const g of model) compact[g.id] = cut(gsRaw[g.id].score).map((v) => (isNum(v) ? round(v, 3) : null));
    const gs = groupSeriesFromScores(model, compact);
    const sc = compositeSeries(model, gs, n - start).map((v) => (isNum(v) ? round(v, 1) : null));
    score[hz.id] = sc;
    groups[hz.id] = compact;
    fwd[hz.id] = cut(forwardReturns(px, hz.h));
    stats[hz.id] = computeStats(sc, fwd[hz.id], compact);
  }
  return {
    dates: cut(lagged.dates), price: cut(px).map((v) => (isNum(v) ? round(v, 2) : null)),
    score, groups, fwd, stats,
    weights: Object.fromEntries(model.map((g) => [g.id, g.weight])),
  };
}

/** Rolling correlation of daily gold returns with daily changes in the main drivers. */
export function regimeSeries(ds: Dataset, priceId = 'gld', window = 120, step = 5, keep = 750): RegimeSeries {
  const n = ds.dates.length;
  const g = dailyReturns(ds.cols[priceId] ?? []);
  const diff = (id: string, log: boolean): Num[] => {
    const a = ds.cols[id] ?? [];
    return a.map((v, i) => {
      const p = a[i - 1];
      if (!isNum(v) || !isNum(p)) return null;
      return log ? (p > 0 && v > 0 ? Math.log(v / p) : null) : v - p;
    });
  };
  const drivers: Record<string, Num[]> = {
    real10: diff('real10', false), dxy: diff('dxy', true), us2y: diff('us2y', false),
    be10: diff('be10', false), spx: diff('spx', true), oil: diff('oil', true),
  };
  const dates: string[] = [];
  const corr: Record<string, Num[]> = Object.fromEntries(Object.keys(drivers).map((k) => [k, [] as Num[]]));
  for (let i = Math.max(window, n - keep); i < n; i += step) {
    dates.push(ds.dates[i]);
    for (const [k, d] of Object.entries(drivers)) {
      const [x, y] = finitePairs(d.slice(i - window + 1, i + 1), g.slice(i - window + 1, i + 1));
      const c = x.length >= 60 ? pearson(x, y) : NaN;
      corr[k].push(isNum(c) ? round(c, 3) : null);
    }
  }
  return { dates, corr };
}
