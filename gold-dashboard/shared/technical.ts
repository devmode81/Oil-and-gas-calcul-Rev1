// Technical momentum context (kept separate from the fundamental score, as the brief requires).
// Uses the trader's own toolkit: EMA 9/20/50, the 200-period simple moving average (MA 200), RSI(14) and MACD(12,26,9)
// on 1H, 4H, Daily and Weekly.
import { ema, isNum, macd, round, rsi, sma } from './util.ts';
import type { Bar, CalEvent, EventRisk, TechFrame, TechSummary } from './types.ts';

/** Group bars into buckets of `hours` (aligned to UTC), e.g. 1H → 4H. */
export function resampleHours(bars: Bar[], hours: number): Bar[] {
  const out: Bar[] = [];
  const span = hours * 3600;
  for (const b of bars) {
    const key = Math.floor(b[0] / span) * span;
    const last = out[out.length - 1];
    if (last && last[0] === key) {
      last[2] = Math.max(last[2], b[2]); last[3] = Math.min(last[3], b[3]); last[4] = b[4]; last[5] += b[5];
    } else out.push([key, b[1], b[2], b[3], b[4], b[5]]);
  }
  return out;
}

/** Daily bars → weekly (weeks starting Monday). */
export function resampleWeekly(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const d = new Date(b[0] * 1000);
    const dow = (d.getUTCDay() + 6) % 7;
    const key = Math.floor(b[0] / 86400 - dow) * 86400;
    const last = out[out.length - 1];
    if (last && last[0] === key) {
      last[2] = Math.max(last[2], b[2]); last[3] = Math.min(last[3], b[3]); last[4] = b[4]; last[5] += b[5];
    } else out.push([key, b[1], b[2], b[3], b[4], b[5]]);
  }
  return out;
}

export function frame(tf: TechFrame['tf'], bars: Bar[]): TechFrame {
  const closes = bars.map((b) => b[4]);
  const n = closes.length;
  if (n < 30) return { tf, close: n ? closes[n - 1] : null, ema9: null, ema20: null, ema50: null, ma200: null, rsi: null, macdHist: null, state: 'unknown', score: 0 };
  const e9 = ema(closes, 9)[n - 1], e20 = ema(closes, 20)[n - 1], e50 = ema(closes, 50)[n - 1];
  const e200 = n >= 200 ? sma(closes, 200)[n - 1] : null;
  const r = rsi(closes, 14)[n - 1];
  const mh = macd(closes).hist[n - 1];
  const c = closes[n - 1];
  let score = 0;
  score += c > e20 ? 1 : -1;
  score += c > e50 ? 1 : -1;
  score += e20 > e50 ? 1 : -1;
  if (isNum(e200)) score += e50 > e200 ? 1 : -1;
  score += mh > 0 ? 1 : -1;
  const max = isNum(e200) ? 5 : 4;
  const state: TechFrame['state'] = score >= max - 1 ? 'up' : score <= -(max - 1) ? 'down' : 'range';
  const dp = c > 100 ? 2 : 3;
  return {
    tf, close: round(c, dp), ema9: round(e9, dp), ema20: round(e20, dp), ema50: round(e50, dp), ma200: isNum(e200) ? round(e200, dp) : null,
    rsi: isNum(r) ? round(r, 1) : null, macdHist: isNum(mh) ? round(mh, 3) : null, state, score,
  };
}

export function technicalSummary(h1: Bar[], d1: Bar[]): TechSummary {
  const frames = [frame('1H', h1), frame('4H', resampleHours(h1, 4)), frame('D', d1), frame('W', resampleWeekly(d1))];
  const weights: Record<string, number> = { '1H': 0.15, '4H': 0.25, D: 0.4, W: 0.2 };
  let s = 0, w = 0;
  for (const f of frames) if (f.state !== 'unknown') { s += weights[f.tf] * (f.score / 5); w += weights[f.tf]; }
  const score = w ? round((100 * s) / w, 0) : 0;
  const state: TechSummary['state'] = !w ? 'unknown' : score >= 40 ? 'up' : score <= -40 ? 'down' : 'range';
  const d = frames[2], hr = frames[0];
  const notes: string[] = [];
  if (d.state === 'up' && hr.state === 'down') notes.push('Daily uptrend with an intraday pullback');
  else if (d.state === 'down' && hr.state === 'up') notes.push('Daily downtrend with an intraday bounce');
  else if (state === 'up') notes.push('Trend aligned higher across timeframes');
  else if (state === 'down') notes.push('Trend aligned lower across timeframes');
  else notes.push('Mixed trend across timeframes');
  if (isNum(d.rsi) && d.rsi >= 70) notes.push('daily RSI overbought');
  if (isNum(d.rsi) && d.rsi <= 30) notes.push('daily RSI oversold');
  return { frames, score, state, note: notes.join('; ') + '.' };
}

// ---------- event risk ----------

export function eventRisk(events: CalEvent[], fomc: { start: string; end: string }[], now: Date): EventRisk {
  const t = now.getTime();
  const upcoming = events
    .filter((e) => (e.country === 'USD' || e.kind === 'fomc') && (e.impact === 'High' || e.kind === 'fomc'))
    .map((e) => ({ e, at: Date.parse(e.time) }))
    .filter((x) => Number.isFinite(x.at) && x.at >= t - 30 * 60000)
    .sort((a, b) => a.at - b.at);
  const nextFomc = fomc.map((f) => ({ f, at: Date.parse(f.end + 'T19:00:00Z') })).filter((x) => x.at >= t - 3 * 3600000).sort((a, b) => a.at - b.at)[0];
  const hrs = (at: number) => (at - t) / 3600000;
  const fomcHrs = nextFomc ? hrs(nextFomc.at) : Infinity;
  const fomcEvent: CalEvent | null = nextFomc
    ? { id: 'fomc', title: 'FOMC rate decision', country: 'USD', time: new Date(nextFomc.at).toISOString(), impact: 'High', forecast: '', previous: '', kind: 'fomc' }
    : null;
  const data = upcoming[0]?.e ?? null;
  const next = data && (!fomcEvent || Date.parse(data.time) <= nextFomc!.at) ? data : fomcEvent;
  if (fomcHrs <= 48) return { level: 'High', reason: `FOMC decision ${fomcHrs <= 24 ? 'within 24 hours' : 'within two days'}`, next };
  if (data && hrs(Date.parse(data.time)) <= 24) return { level: 'High', reason: `${data.title} within 24 hours`, next };
  if (data && hrs(Date.parse(data.time)) <= 72) return { level: 'Elevated', reason: `${data.title} in the next three days`, next };
  if (fomcHrs <= 7 * 24) return { level: 'Elevated', reason: 'FOMC decision within a week', next };
  return { level: 'Low', reason: 'No high-impact US releases in the next three days', next };
}
