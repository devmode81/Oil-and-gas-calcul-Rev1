// Builds one aligned daily table (US trading days) from all sources, plus derived series.
import { ffill, isNum, type Num, addDays } from './util.ts';
import type { Dataset, LiveQuote } from './types.ts';
import type { CotRow, EffrRow, TreasuryRow, YahooDaily } from './parsers.ts';
import { INDICATORS } from './registry.ts';

export interface RawInputs {
  yahoo: Record<string, YahooDaily>;          // keyed by Yahoo symbol
  nominal: TreasuryRow[];
  real: TreasuryRow[];
  effr: EffrRow[];
  epu: { date: string; v: number }[];
  cftcGold: CotRow[];
  cftcSilver: CotRow[];
}

/** Publication lag (in trading rows) applied in backtests so a signal only uses data that was public at the close. */
export const PUBLICATION_LAG: Record<string, number> = {
  real10: 1, real5: 1, us2y: 1, us5y: 1, us10y: 1, effr: 1, epu: 1,
  be10: 1, be5: 1, fwd5y5y: 1, policy: 1, curve: 1,
  cftcGold: 1, cftcSilver: 1,   // on top of the Tuesday→Friday release shift below
};

/** Align (date,value) pairs onto master dates: value of the latest source date ≤ master date. */
export function alignAsOf(master: string[], srcDates: string[], srcVals: Num[], maxStaleDays = 10): Num[] {
  const out: Num[] = new Array(master.length).fill(null);
  let j = -1;
  for (let i = 0; i < master.length; i++) {
    while (j + 1 < srcDates.length && srcDates[j + 1] <= master[i]) j++;
    if (j < 0) continue;
    // skip forward over missing values to the most recent finite one
    let k = j;
    while (k >= 0 && !isNum(srcVals[k])) k--;
    if (k < 0) continue;
    const ageDays = (Date.parse(master[i]) - Date.parse(srcDates[k])) / 86400000;
    if (ageDays <= maxStaleDays) out[i] = srcVals[k];
  }
  return out;
}

const shiftDate = (d: string, days: number) => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
};

export function buildDataset(raw: RawInputs, masterSymbol = 'GLD'): Dataset {
  const master = raw.yahoo[masterSymbol]?.dates ?? [];
  const cols: Record<string, Num[]> = {};

  for (const def of INDICATORS) {
    if (!def.yahoo) continue;
    const y = raw.yahoo[def.yahoo];
    if (!y) continue;
    cols[def.id] = alignAsOf(master, y.dates, y.close, 6);
  }

  const tre = (rows: TreasuryRow[], key: string) =>
    alignAsOf(master, rows.map((r) => r.date), rows.map((r) => (isNum(r.vals[key]) ? r.vals[key] : null)), 6);
  cols.us2y = tre(raw.nominal, '2YR');
  cols.us5y = tre(raw.nominal, '5YR');
  cols.us10y = tre(raw.nominal, '10YR');
  cols.real5 = tre(raw.real, '5YR');
  cols.real10 = tre(raw.real, '10YR');
  cols.effr = alignAsOf(master, raw.effr.map((r) => r.date), raw.effr.map((r) => r.rate), 6);
  cols.epu = alignAsOf(master, raw.epu.map((r) => r.date), raw.epu.map((r) => r.v), 6);

  // CFTC: positions as of Tuesday, released Friday afternoon → usable from Friday's date.
  const cot = (rows: CotRow[]) => alignAsOf(master, rows.map((r) => shiftDate(r.date, 3)), rows.map((r) => (r.long - r.short) / 1000), 12);
  cols.cftcGold = cot(raw.cftcGold);
  cols.cftcSilver = cot(raw.cftcSilver);

  deriveColumns(cols, master.length);
  return { dates: master, cols };
}

/** Derived series computed row by row from base columns (also used after live overlay). */
export function deriveColumns(cols: Record<string, Num[]>, n: number) {
  const g = (id: string, i: number) => (cols[id] ? cols[id][i] : null);
  const make = (f: (i: number) => number | null) => Array.from({ length: n }, (_, i) => { const v = f(i); return isNum(v) ? v : null; });
  const both = (a: Num, b: Num, f: (x: number, y: number) => number) => (isNum(a) && isNum(b) ? f(a, b) : null);
  cols.be10 = make((i) => both(g('us10y', i), g('real10', i), (a, b) => a - b));
  cols.be5 = make((i) => both(g('us5y', i), g('real5', i), (a, b) => a - b));
  cols.fwd5y5y = make((i) => both(cols.be10[i], cols.be5[i], (a, b) => 2 * a - b));
  cols.policy = make((i) => both(g('us2y', i), g('effr', i), (a, b) => a - b));
  cols.curve = make((i) => both(g('us10y', i), g('us2y', i), (a, b) => a - b));
  cols.credit = make((i) => both(g('hyg', i), g('ief', i), (a, b) => a / b));
  cols.gsr = make((i) => both(g('gc', i), g('si', i), (a, b) => a / b));
  cols.cuau = make((i) => both(g('copper', i), g('gc', i), (a, b) => a / b));
  // sparse series get a short forward fill so weekly data spans the week
  cols.cftcGold = ffill(cols.cftcGold ?? new Array(n).fill(null), 12);
  cols.cftcSilver = ffill(cols.cftcSilver ?? new Array(n).fill(null), 12);
}

/** Copy of the dataset with publication lags applied (for look-ahead-free backtests). */
export function laggedDataset(ds: Dataset): Dataset {
  const cols: Record<string, Num[]> = {};
  for (const [id, arr] of Object.entries(ds.cols)) {
    const lag = PUBLICATION_LAG[id] ?? 0;
    cols[id] = lag ? [...new Array(lag).fill(null), ...arr.slice(0, arr.length - lag)] : arr;
  }
  return { dates: ds.dates, cols };
}

// ---------- live overlay ----------

/** CNBC symbol → indicator id for live overlays. */
export function liveSymbolMap(): Record<string, string> {
  const m: Record<string, string> = {};
  for (const d of INDICATORS) if (d.cnbc) m[d.cnbc] = d.id;
  return m;
}

const SPLICE_BY_CHANGE = new Set(['real10', 'us2y', 'us5y', 'us10y']); // official level + live intraday change

/**
 * Overlay live quotes onto the dataset's latest row (or append a new row for a new trading day).
 * Treasury-curve series keep the official level basis and add the live day's change, so the different
 * methodologies of the two feeds never show up as a fake move.
 */
/** Map a quote's day onto a trading day: never after `today`, and weekend ticks belong to Friday. */
export function tradingDay(day: string, today?: string): string {
  let d = today && day > today ? today : day;
  const dow = new Date(d + 'T12:00:00Z').getUTCDay();
  if (dow === 6) d = addDays(d, -1);
  else if (dow === 0) d = addDays(d, -2);
  return d;
}

export function overlayLive(
  ds: Dataset,
  rawQuotes: Record<string, LiveQuote>,
  asOf: Record<string, string | null> = {},   // latest official observation per series
  today?: string,
): { ds: Dataset; liveDay: string | null; liveIds: Set<string> } {
  const map = liveSymbolMap();
  const liveIds = new Set<string>();
  const quotes: Record<string, LiveQuote> = {};
  for (const [sym, q] of Object.entries(rawQuotes)) quotes[sym] = q.day ? { ...q, day: tradingDay(q.day, today) } : q;
  let liveDay: string | null = null;
  for (const [sym, q] of Object.entries(quotes)) if (map[sym] && q.day && (!liveDay || q.day > liveDay)) liveDay = q.day;
  if (!liveDay || !ds.dates.length) return { ds, liveDay, liveIds };

  const dates = ds.dates.slice();
  const cols: Record<string, Num[]> = {};
  for (const [k, v] of Object.entries(ds.cols)) cols[k] = v.slice();
  const last = dates.length - 1;
  let row = last;
  if (liveDay > dates[last]) {
    dates.push(liveDay);
    for (const k of Object.keys(cols)) cols[k].push(null);
    row = last + 1;
  }
  for (const [sym, q] of Object.entries(quotes)) {
    const id = map[sym];
    if (!id || !cols[id] || q.day !== liveDay) continue;
    let v: number | null = q.last;
    if (SPLICE_BY_CHANGE.has(id)) {
      // latest official print: keep it if it is for the live day, otherwise add the live day's change to it
      const official = asOf[id] ?? null;
      let base: number | null = null;
      for (let i = row - 1; i >= 0; i--) {
        const x = cols[id][i];
        if (isNum(x) && (!official || dates[i] <= official)) { base = x; break; }
      }
      if (official && official >= liveDay) v = ds.cols[id][row] ?? v;
      else if (isNum(base) && isNum(q.prev)) v = base + (q.last - q.prev);
    }
    cols[id][row] = v;
    liveIds.add(id);
  }
  // carry forward slow series onto a freshly appended row
  if (row > last) for (const k of Object.keys(cols)) if (!isNum(cols[k][row])) cols[k][row] = cols[k][last];
  deriveColumns(cols, dates.length);
  for (const d of ['be10', 'policy', 'curve', 'credit']) liveIds.add(d);
  return { ds: { dates, cols }, liveDay, liveIds };
}
