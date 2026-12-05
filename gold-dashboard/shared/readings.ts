// Turns the aligned dataset into display readings and plain-English descriptions.
import { IND, INDICATORS } from './registry.ts';
import { daysBetween, isNum, round, type Num } from './util.ts';
import { zChangeSeries, zLevelSeries } from './engine.ts';
import type { Dataset, IndicatorReading, LiveQuote, WhyMoving } from './types.ts';

const WEEKLY = new Set(['cftcGold', 'cftcSilver']);

function lastIdx(a: Num[] | undefined, upto?: number): number {
  if (!a) return -1;
  for (let i = Math.min(upto ?? a.length - 1, a.length - 1); i >= 0; i--) if (isNum(a[i])) return i;
  return -1;
}

export function change(id: string, a: Num, b: Num): number | null {
  if (!isNum(a) || !isNum(b)) return null;
  const kind = IND[id]?.chg ?? 'abs';
  if (kind === 'log') return a > 0 ? round(((b / a) - 1) * 100, 3) : null;
  return round(b - a, 4);
}

export function buildReadings(ds: Dataset, liveIds: Set<string>, liveDay: string | null, asOfRaw: Record<string, string | null>, today: string): Record<string, IndicatorReading> {
  const out: Record<string, IndicatorReading> = {};
  const n = ds.dates.length;
  const ids = new Set([...INDICATORS.map((d) => d.id), ...Object.keys(ds.cols)]);
  for (const id of ids) {
    const a = ds.cols[id];
    if (!a) continue;
    const i = lastIdx(a);
    if (i < 0) continue;
    const v = a[i];
    const p = i > 0 ? a[lastIdx(a, i - 1)] ?? null : null;
    const at = (k: number) => (i - k >= 0 ? a[i - k] : null);
    const live = liveIds.has(id) && ds.dates[i] === liveDay;
    const asOf = live ? liveDay : asOfRaw[id] ?? ds.dates[i];
    const allowance = WEEKLY.has(id) ? 11 : id === 'epu' ? 7 : 5;
    const stale = !asOf || daysBetween(asOf, today) > allowance;
    out[id] = {
      id, value: isNum(v) ? round(v, 6) : null, prev: isNum(p) ? round(p, 6) : null,
      d1: change(id, p, v), d5: change(id, at(5), v), d20: change(id, at(20), v),
      asOf, live, stale,
      spark: a.slice(Math.max(0, n - 90)).map((x) => (isNum(x) ? round(x, 5) : null)),
    };
  }
  return out;
}

/** Spot gold/silver reading from the live quote, using the spot-tracking ETF for multi-day changes. */
export function spotReading(id: 'gold' | 'silver', q: LiveQuote | undefined, etf: IndicatorReading | undefined, weekend: boolean): IndicatorReading | null {
  if (!q) return null;
  let prev = q.prev;
  if ((!isNum(prev) || prev === q.last || weekend) && etf && isNum(etf.d1)) prev = q.last / (1 + etf.d1 / 100);
  const scale = etf?.value ? q.last / etf.value : null;
  return {
    id, value: q.last, prev: isNum(prev) ? round(prev, 3) : null,
    d1: isNum(prev) ? round((q.last / prev - 1) * 100, 3) : null,
    d5: etf?.d5 ?? null, d20: etf?.d20 ?? null,
    asOf: q.day, live: true, stale: false,
    spark: scale ? etf!.spark.map((x) => (isNum(x) ? round(x * scale, 2) : null)) : [],
  };
}

// ---------- plain-English descriptions ----------

const fmtChange = (id: string, v: number | null, span: string): string => {
  if (!isNum(v)) return '';
  const def = IND[id];
  if (def?.chg === 'log') return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(Math.abs(v) < 1 ? 2 : 1)}% ${span}`;
  if (def?.unit === '%') return `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(0)} bp ${span}`;
  if (def?.unit === 'k') return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}k contracts ${span}`;
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(def?.decimals ?? 2)} ${span}`;
};

export function makeDescriber(ds: Dataset) {
  return (id: string, h: number): string => {
    const def = IND[id];
    const a = ds.cols[id];
    const name = def?.name ?? id;
    if (!a) return name;
    const i = lastIdx(a);
    if (i < 0) return name;
    const v = a[i] as number;
    if (id === 'policy') return `2-year yield ${v >= 0 ? 'above' : 'below'} fed funds by ${Math.abs(v * 100).toFixed(0)} bp (${v < -0.15 ? 'market pricing cuts' : v > 0.15 ? 'market pricing hikes' : 'no clear rate move priced'})`;
    if (id === 'epu') {
      const z = zLevelSeries(a, 252, 20)[i];
      return `Policy uncertainty ${isNum(z) ? (z > 0.75 ? 'elevated' : z < -0.75 ? 'subdued' : 'near normal') : ''} vs the past year`;
    }
    if (id === 'gsr') return `Gold/silver ratio at ${v.toFixed(1)}${v > 80 ? ' (silver historically cheap)' : v < 60 ? ' (silver historically rich)' : ''}`;
    const span = h === 1 ? 'today' : `over ${h} days`;
    const ch = change(id, i - h >= 0 ? a[i - h] : null, v);
    return `${name} ${fmtChange(id, ch, span)}`.trim();
  };
}

// ---------- "Why is Gold moving?" (today) ----------

export function whyMoving(ds: Dataset, readings: Record<string, IndicatorReading>): WhyMoving {
  const g = readings.gold;
  const goldPct = g?.d1 ?? null;
  const goldMove = g && isNum(g.value) && isNum(g.prev) ? round(g.value - g.prev, 2) : null;
  const pct = (id: string) => readings[id]?.d1 ?? null;
  const cross = [
    { ccy: 'EUR', pct: isNum(goldPct) && isNum(pct('eurusd')) ? round(goldPct - (pct('eurusd') as number), 2) : null },
    { ccy: 'JPY', pct: isNum(goldPct) && isNum(pct('usdjpy')) ? round(goldPct + (pct('usdjpy') as number), 2) : null },
    { ccy: 'CNY', pct: isNum(goldPct) && isNum(pct('usdcnh')) ? round(goldPct + (pct('usdcnh') as number), 2) : null },
  ];
  const consistent: string[] = [], against: string[] = [];
  const checks: [string, 1 | -1][] = [['real10', -1], ['dxy', -1], ['us2y', -1], ['be10', 1], ['vix', 1], ['spx', -1], ['oil', 1], ['usdcnh', -1]];
  const n = ds.dates.length - 1;
  const goldDir = isNum(goldPct) ? Math.sign(goldPct) : 0;
  for (const [id, dir] of checks) {
    const z = zChangeSeries(ds.cols[id] ?? [], 1, IND[id]?.chg ?? 'abs')[n];
    if (!isNum(z) || Math.abs(z) < 0.75 || !goldDir) continue;
    const r = readings[id];
    const txt = `${IND[id]?.short ?? id} ${fmtChange(id, r?.d1 ?? null, '').trim()}`;
    (Math.sign(z) * dir === goldDir ? consistent : against).push(txt);
  }
  let headline: string, detail = '';
  if (!isNum(goldPct)) headline = 'Live gold price unavailable';
  else if (Math.abs(goldPct) < 0.15) headline = `Gold is little changed today (${goldPct >= 0 ? '+' : ''}${goldPct.toFixed(2)}%)`;
  else {
    const dirWord = goldPct > 0 ? 'higher' : 'lower';
    headline = `Gold is ${dirWord} today (${goldPct > 0 ? '+' : ''}${goldPct.toFixed(2)}%${isNum(goldMove) ? `, ${goldMove > 0 ? '+' : '−'}$${Math.abs(goldMove).toFixed(0)}` : ''})`;
    if (consistent.length) headline += `, in line with ${consistent.slice(0, 2).join(' and ')}`;
    const others = cross.filter((c) => isNum(c.pct)).map((c) => c.pct as number);
    if (others.length) {
      const sameDir = others.filter((p) => Math.sign(p) === Math.sign(goldPct) && Math.abs(p) >= Math.abs(goldPct) * 0.4).length;
      detail = sameDir === others.length
        ? `Gold is also ${dirWord} in euro, yen and yuan terms, which points to demand for gold itself rather than only a dollar move.`
        : sameDir === 0
          ? `In euro, yen and yuan terms gold is roughly flat or ${goldPct > 0 ? 'lower' : 'higher'}, so today's move looks mostly like a dollar story.`
          : `The move is only partly mirrored in other currencies: a mix of dollar and gold-specific drivers.`;
    }
    if (against.length) detail += ` Not every driver agrees: ${against.slice(0, 2).join(', ')}.`;
  }
  return { goldPct, goldMove, crossCcy: cross, consistent, against, headline, detail: detail.trim() };
}
