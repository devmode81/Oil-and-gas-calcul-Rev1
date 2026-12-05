// Market check: after a release, did the seven core indicators (and gold) move the way the report's reading
// implies? Moves are measured from the last tick before the release to +30 minutes, +2 hours and the New York
// close, using ticks recorded every two minutes; without ticks, the release day's close-to-close change is used.
import { clamp, isNum, round } from './util.ts';
import { CORE_KEYS, type CoreKey } from './reports.ts';
import type { Dataset } from './types.ts';

export type TickField = 'gold' | 'silver' | 'dxy' | 'us10y' | 'us2y' | 'real10' | 'spx' | 'es' | 'vix';
export const TICK_FIELDS: TickField[] = ['gold', 'silver', 'dxy', 'us10y', 'us2y', 'real10', 'spx', 'es', 'vix'];
export interface Tick { t: number; src: string; v: Partial<Record<TickField, number | null>> }

/** Smallest move that counts (basis points for yields, % otherwise). */
export const MATERIAL: Record<CoreKey, number> = { us2y: 2, us10y: 2, real10: 2, be10: 1.5, dxy: 0.1, spx: 0.2, vix: 3, gold: 0.25 };
/** How much each indicator counts in the verdict. */
export const IMPORTANCE: Record<CoreKey, number> = { us2y: 2, real10: 1.5, dxy: 1.5, gold: 1.5, us10y: 1, be10: 1, spx: 0.5, vix: 0.5 };
/** Direction of a hawkish repricing, for reading the market's own verdict (0 = ambiguous, left out). */
const HAWK_DIR: Record<CoreKey, number> = { us2y: 1, us10y: 1, real10: 1, be10: 0, dxy: 1, spx: 0, vix: 0, gold: -1 };
const YIELDS = new Set<CoreKey>(['us2y', 'us10y', 'real10', 'be10']);
const DAILY_COL: Record<CoreKey, string> = { us2y: 'us2y', us10y: 'us10y', real10: 'real10', be10: 'be10', dxy: 'dxy', spx: 'spx', vix: 'vix', gold: 'gld' };

export const isYield = (k: CoreKey) => YIELDS.has(k);
export function move(k: CoreKey, a: number, b: number): number | null {
  if (YIELDS.has(k)) return round((b - a) * 100, 1);
  return a > 0 && b > 0 ? round(Math.log(b / a) * 100, 2) : null;
}

export type Mark = 'agree' | 'against' | 'flat' | 'none' | 'nodata';
export type Verdict = 'Consistent' | 'Partly consistent' | 'Mixed' | 'Inconsistent' | 'Muted' | 'As expected' | 'Bigger than implied' | 'Awaiting reaction' | 'Not tracked';

export interface ReactionCell { w30: number | null; h2: number | null; close: number | null; basis: 'intraday' | 'daily' | null }

export interface Reaction {
  status: 'untracked' | 'pending' | 'partial' | 'final';
  asOf: string;
  cells: Record<CoreKey, ReactionCell>;
  marks: Record<CoreKey, Mark>;
  window: '30m' | '2h' | 'close' | null;
  verdict: Verdict;
  text: string;
  implied: number | null;            // the market's own read, −100..100, positive = dovish (supportive for gold)
  impliedLabel: 'dovish' | 'hawkish' | 'neutral' | null;
  faded: boolean;                    // the initial move had reversed by the close
}

/** 17:00 New York on the release's New York calendar day. */
export function nyCloseMs(releaseMs: number): number {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(releaseMs));
  for (const h of [21, 22]) {
    const t = Date.parse(`${day}T${h}:00:00Z`);
    const hr = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hour12: false }).format(new Date(t)));
    if (hr % 24 === 17) return t;
  }
  return Date.parse(`${day}T22:00:00Z`);
}
const nyDay = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

function val(tk: Tick, k: CoreKey, spx: 'es' | 'spx'): number | null {
  if (k === 'be10') { const a = tk.v.us10y, b = tk.v.real10; return isNum(a) && isNum(b) ? a - b : null; }
  const x = k === 'spx' ? tk.v[spx] : tk.v[k as TickField];
  return isNum(x) ? x : null;
}

function pick(ticks: Tick[], k: CoreKey, t: number, side: 'before' | 'after', tol: number, src: string, spx: 'es' | 'spx'): number | null {
  if (side === 'before') {
    for (let i = ticks.length - 1; i >= 0; i--) {
      const tk = ticks[i];
      if (tk.t > t || tk.src !== src) continue;
      if (t - tk.t > tol) break;
      const x = val(tk, k, spx);
      if (isNum(x)) return x;
    }
  } else {
    for (const tk of ticks) {
      if (tk.t < t || tk.src !== src) continue;
      if (tk.t - t > tol) break;
      const x = val(tk, k, spx);
      if (isNum(x)) return x;
    }
  }
  return null;
}

const MIN = 60000;
const SETTLE = 8 * 60 * MIN;     // official closing yields post in the evening; the record is final after that

/** The move used for the verdict: +2 h, else +30 min, else the close. */
export function primaryMove(re: Pick<Reaction, 'cells' | 'window'>, k: CoreKey): number | null {
  const c = re.cells?.[k];
  if (!c) return null;
  return re.window === '2h' ? c.h2 ?? c.w30 ?? c.close : re.window === '30m' ? c.w30 : c.close;
}

export interface DailyInput { ds: Dataset; asOf: Record<string, string | null> }

export function computeReaction(
  expected: Record<CoreKey, -1 | 0 | 1>, releasedAt: string | null, ticks: Tick[], daily: DailyInput | null, now: Date, balanced: boolean,
): Reaction {
  const empty = Object.fromEntries(CORE_KEYS.map((k) => [k, { w30: null, h2: null, close: null, basis: null }])) as Record<CoreKey, ReactionCell>;
  const noMarks = Object.fromEntries(CORE_KEYS.map((k) => [k, 'nodata'])) as Record<CoreKey, Mark>;
  const base: Reaction = { status: 'untracked', asOf: now.toISOString(), cells: empty, marks: noMarks, window: null, verdict: 'Not tracked', text: 'Release time unknown: it came out before tracking began.', implied: null, impliedLabel: null, faded: false };
  if (!releasedAt) return base;
  const R = Date.parse(releasedAt), T = now.getTime();
  if (T < R + 30 * MIN) return { ...base, status: 'pending', verdict: 'Awaiting reaction', text: 'The first market check is 30 minutes after the release.' };

  const close = nyCloseMs(R);
  const sorted = [...ticks].sort((a, b) => a.t - b.t);
  const cells = {} as Record<CoreKey, ReactionCell>;
  for (const k of CORE_KEYS) {
    const cell: ReactionCell = { w30: null, h2: null, close: null, basis: null };
    for (const src of ['c', 'y']) {
      // equities: prefer futures (they trade before the 9:30 open), else the cash index
      for (const spx of (k === 'spx' ? ['es', 'spx'] : ['es']) as ('es' | 'spx')[]) {
        const b0 = pick(sorted, k, R - 1000, 'before', 30 * MIN, src, spx);
        if (!isNum(b0)) continue;
        const get = (t: number, side: 'before' | 'after', tol: number) => { const x = pick(sorted, k, t, side, tol, src, spx); return isNum(x) ? move(k, b0, x) : null; };
        const w30 = T >= R + 30 * MIN ? get(R + 30 * MIN, 'after', 20 * MIN) : null;
        const h2 = T >= R + 120 * MIN ? get(R + 120 * MIN, 'after', 20 * MIN) : null;
        const cl = T >= close ? get(close, 'before', 4 * 60 * MIN) : null;
        if (isNum(w30) || isNum(h2) || isNum(cl)) { Object.assign(cell, { w30, h2, close: cl, basis: 'intraday' }); break; }
      }
      if (cell.basis) break;
    }
    // close-to-close on the release day when there is no intraday close, once that day's official close is posted
    const D = nyDay(R), colId = DAILY_COL[k];
    const posted = !!daily && (k === 'be10' ? ['us10y', 'real10'].every((c) => (daily.asOf[c] ?? '') >= D) : (daily.asOf[colId] ?? '') >= D);
    if (!isNum(cell.close) && daily && posted && T >= close) {
      const ds = daily.ds;
      const i = ds.dates.indexOf(D);
      const col = ds.cols[colId];
      if (i > 0 && col && isNum(col[i]) && isNum(col[i - 1])) {
        cell.close = move(k, col[i - 1] as number, col[i] as number);
        if (!cell.basis) cell.basis = 'daily';
      }
    }
    cells[k] = cell;
  }

  const any = (f: keyof ReactionCell) => CORE_KEYS.some((k) => isNum(cells[k][f]));
  const window: Reaction['window'] = any('h2') ? '2h' : any('w30') ? '30m' : any('close') ? 'close' : null;
  const primary = (k: CoreKey) => primaryMove({ cells, window }, k);
  // a whole day carries more noise than a two-hour window, so it needs a bigger move to count
  const fromClose = (k: CoreKey) => window === 'close' || (window === '2h' && !isNum(cells[k].h2) && !isNum(cells[k].w30));
  const thr = (k: CoreKey) => MATERIAL[k] * (fromClose(k) ? 2 : window === '2h' ? 1.25 : 1);
  const complete = CORE_KEYS.every((k) => !expected[k] || isNum(primary(k)));
  const status: Reaction['status'] = T >= close + SETTLE && (complete || T >= close + 4 * 86400000) ? 'final' : 'partial';
  if (!window) {
    return { ...base, status, cells, verdict: status === 'final' ? 'Not tracked' : 'Awaiting reaction', text: status === 'final' ? 'No market data around this release.' : 'Waiting for market data after the release.' };
  }

  const marks = {} as Record<CoreKey, Mark>;
  let agree = 0, against = 0, flat = 0, tested = 0, quietW = 0, allW = 0;
  for (const k of CORE_KEYS) {
    const m = primary(k), e = expected[k], w = IMPORTANCE[k];
    if (!isNum(m)) { marks[k] = 'nodata'; continue; }
    allW += w;
    if (Math.abs(m) < thr(k)) quietW += w;
    if (!e) { marks[k] = 'none'; continue; }
    tested += w;
    if (Math.abs(m) < thr(k)) { marks[k] = 'flat'; flat += w; }
    else if (Math.sign(m) === e) { marks[k] = 'agree'; agree += w; }
    else { marks[k] = 'against'; against += w; }
  }

  // the market's own read, from the unambiguous indicators
  let iw = 0, is = 0;
  for (const k of CORE_KEYS) {
    const m = primary(k);
    if (!HAWK_DIR[k] || !isNum(m)) continue;
    iw += IMPORTANCE[k];
    is += IMPORTANCE[k] * clamp(m / (3 * thr(k)), -1, 1) * HAWK_DIR[k];
  }
  const implied = iw ? round(-100 * is / iw, 0) : null;
  const impliedLabel = !isNum(implied) ? null : implied >= 15 ? 'dovish' : implied <= -15 ? 'hawkish' : 'neutral';

  const fmtM = (k: CoreKey) => {
    const m = primary(k);
    if (!isNum(m)) return null;
    const day = window !== 'close' && fromClose(k) ? ' on the day' : '';
    return `${NAMES[k]} ${m > 0 ? '+' : m < 0 ? '−' : ''}${Math.abs(m).toFixed(YIELDS.has(k) ? 0 : k === 'vix' ? 1 : 2)}${YIELDS.has(k) ? ' bp' : '%'}${day}`;
  };
  const list = (ks: CoreKey[]) => ks.map(fmtM).filter(Boolean).join(', ');
  const key3: CoreKey[] = ['us2y', 'dxy', 'gold'];
  let verdict: Verdict, text: string;
  if (balanced) {
    if (allW && quietW / allW >= 0.5) { verdict = 'As expected'; text = `Little reaction, as expected from a balanced report: ${list(key3)}.`; }
    else { verdict = 'Bigger than implied'; text = `Markets moved more than a balanced report implies (${list(key3)}): other news, or a different read of the details.`; }
  } else if (!tested) { verdict = 'Awaiting reaction'; text = 'Waiting for market data after the release.'; }
  else {
    const net = (agree - against) / tested;
    const agreeKs = CORE_KEYS.filter((k) => marks[k] === 'agree'), againstKs = CORE_KEYS.filter((k) => marks[k] === 'against');
    if (flat / tested >= 0.6) { verdict = 'Muted'; text = `Muted reaction: the core indicators barely moved (${list(key3)}).`; }
    else if (net >= 0.5) { verdict = 'Consistent'; text = `Markets moved as the reading implies: ${list(agreeKs.slice(0, 4))}.`; }
    else if (net >= 0.15) { verdict = 'Partly consistent'; text = `Partly consistent: ${list(agreeKs.slice(0, 3))} as implied${againstKs.length ? `, but ${list(againstKs.slice(0, 2))}` : ''}.`; }
    else if (net <= -0.3) { verdict = 'Inconsistent'; text = `Markets read it the other way: ${list(againstKs.slice(0, 4))}.`; }
    else { verdict = 'Mixed'; text = `Mixed reaction: ${list(agreeKs.slice(0, 2))} as implied; ${list(againstKs.slice(0, 2))} against.`; }
  }
  const windowTxt = window === '2h' ? 'two hours after the release' : window === '30m' ? '30 minutes after the release' : 'close to close on the release day';
  text = `${text.replace(/: \./, '.')} (${windowTxt})`;

  // did the first move fade by the close?
  let faded = false;
  if (window !== 'close') for (const k of ['us2y', 'gold'] as CoreKey[]) {
    const c = cells[k];
    const first = c.h2 ?? c.w30;
    if (isNum(first) && isNum(c.close) && c.basis === 'intraday' && Math.abs(first) >= 2 * thr(k) && (Math.sign(c.close) !== Math.sign(first) || Math.abs(c.close) < Math.abs(first) / 3)) faded = true;
  }
  if (faded) text += ' The initial move had largely faded by the close.';
  return { status, asOf: now.toISOString(), cells, marks, window, verdict, text, implied, impliedLabel, faded };
}

export const NAMES: Record<CoreKey, string> = { us2y: '2Y', us10y: '10Y', real10: 'Real 10Y', be10: 'Breakeven', dxy: 'DXY', spx: 'S&P 500', vix: 'VIX', gold: 'Gold' };
