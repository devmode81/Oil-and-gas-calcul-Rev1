// Pure numeric and date helpers shared by the Supabase refresh function and the web app.
// No runtime-specific APIs (Deno/Node/DOM) so the same file runs everywhere.

export type Num = number | null;

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
export const round = (x: number, d = 2) => {
  const f = 10 ** d;
  return Math.round(x * f) / f;
};

export function mean(a: number[]): number {
  if (!a.length) return NaN;
  let s = 0;
  for (const v of a) s += v;
  return s / a.length;
}

export function std(a: number[]): number {
  if (a.length < 2) return NaN;
  const m = mean(a);
  let s = 0;
  for (const v of a) s += (v - m) ** 2;
  return Math.sqrt(s / (a.length - 1));
}

export function pearson(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 5) return NaN;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; syy += y[i] * y[i]; sxy += x[i] * y[i];
  }
  const cov = sxy - (sx * sy) / n;
  const vx = sxx - (sx * sx) / n;
  const vy = syy - (sy * sy) / n;
  if (vx <= 0 || vy <= 0) return NaN;
  return cov / Math.sqrt(vx * vy);
}

function ranks(a: number[]): number[] {
  const idx = a.map((v, i) => [v, i] as [number, number]).sort((p, q) => p[0] - q[0]);
  const r = new Array<number>(a.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(x: number[], y: number[]): number {
  return pearson(ranks(x), ranks(y));
}

/** Pairs of finite values from two aligned arrays. */
export function finitePairs(x: Num[], y: Num[]): [number[], number[]] {
  const a: number[] = [], b: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const u = x[i], v = y[i];
    if (isNum(u) && isNum(v)) { a.push(u); b.push(v); }
  }
  return [a, b];
}

export function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (!values.length) return out;
  const k = 2 / (period + 1);
  let prev = values[0];
  out[0] = prev;
  for (let i = 1; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(values: number[], period = 14): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (values.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function macd(values: number[], fast = 12, slow = 26, signal = 9) {
  const f = ema(values, fast), s = ema(values, slow);
  const line = values.map((_, i) => f[i] - s[i]);
  const sig = ema(line, signal);
  const hist = line.map((v, i) => v - sig[i]);
  return { line, signal: sig, hist };
}

/** Forward-fill nulls, but only across at most `maxGap` consecutive rows. */
export function ffill(a: Num[], maxGap = Infinity): Num[] {
  const out = a.slice();
  let last: Num = null, gap = 0;
  for (let i = 0; i < out.length; i++) {
    if (isNum(out[i])) { last = out[i]; gap = 0; }
    else if (last !== null && gap < maxGap) { out[i] = last; gap++; }
    else gap++;
  }
  return out;
}

export function lastFinite(a: Num[]): { i: number; v: number } | null {
  for (let i = a.length - 1; i >= 0; i--) { const v = a[i]; if (isNum(v)) return { i, v }; }
  return null;
}

// ---------- dates (ISO yyyy-mm-dd strings, UTC based) ----------

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const parseIsoDay = (s: string) => new Date(s + 'T00:00:00Z');
export function addDays(s: string, n: number): string {
  const d = parseIsoDay(s);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDay(d);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseIsoDay(b).getTime() - parseIsoDay(a).getTime()) / 86400000);
}
/** Exchange-local calendar day (America/New_York) for a unix-seconds timestamp. */
export function nyDay(unixSec: number, gmtOffsetSec = -18000): string {
  return isoDay(new Date((unixSec + gmtOffsetSec) * 1000));
}

export function fmtNum(v: number | null | undefined, d = 2): string {
  if (!isNum(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Simple moving average; null until `p` values are available. */
export function sma(xs: number[], p: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    if (i >= p) sum -= xs[i - p];
    out.push(i >= p - 1 ? sum / p : null);
  }
  return out;
}
