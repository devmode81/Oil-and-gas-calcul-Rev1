// Pure orchestration: parsed inputs → published bundles. The Supabase function does I/O and caching around this.
import { buildDataset, laggedDataset, overlayLive, type RawInputs } from './dataset.ts';
import { assess } from './engine.ts';
import { buildReadings, makeDescriber, spotReading, whyMoving } from './readings.ts';
import { buildNarrative } from './narrative.ts';
import { eventRisk, technicalSummary } from './technical.ts';
import { regimeSeries, runBacktest } from './backtest.ts';
import { INDICATORS } from './registry.ts';
import { isNum, isoDay, round, type Num } from './util.ts';
import type { Bar, CalEvent, DailyBundle, Dataset, IndicatorReading, LiveBundle, LiveQuote, NewsItem, PrevReading } from './types.ts';

/** New York calendar day and weekday for a Date (handles DST via Intl). */
export function nyClock(now: Date): { day: string; dow: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day: `${get('year')}-${get('month')}-${get('day')}`, dow, hour: Number(get('hour')) % 24 };
}

/** Metals trade Sunday 18:00 to Friday 17:00 New York time (with a daily one-hour break we ignore). */
export function metalsOpen(now: Date): boolean {
  const { dow, hour } = nyClock(now);
  if (dow === 6) return false;
  if (dow === 0) return hour >= 18;
  if (dow === 5) return hour < 17;
  return true;
}

/** Latest observation date per indicator, from the raw sources (before alignment/forward-fill). */
export function rawAsOf(raw: RawInputs): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const lastFinite = (dates: string[], vals: (number | null)[]) => { for (let i = vals.length - 1; i >= 0; i--) if (isNum(vals[i])) return dates[i]; return null; };
  for (const d of INDICATORS) if (d.yahoo && raw.yahoo[d.yahoo]) out[d.id] = lastFinite(raw.yahoo[d.yahoo].dates, raw.yahoo[d.yahoo].close);
  const tre = (rows: RawInputs['nominal'], key: string) => { for (let i = rows.length - 1; i >= 0; i--) if (isNum(rows[i].vals[key])) return rows[i].date; return null; };
  out.us2y = tre(raw.nominal, '2YR'); out.us5y = tre(raw.nominal, '5YR'); out.us10y = tre(raw.nominal, '10YR');
  out.real5 = tre(raw.real, '5YR'); out.real10 = tre(raw.real, '10YR');
  out.effr = raw.effr.length ? raw.effr[raw.effr.length - 1].date : null;
  out.epu = raw.epu.length ? raw.epu[raw.epu.length - 1].date : null;
  out.cftcGold = raw.cftcGold.length ? raw.cftcGold[raw.cftcGold.length - 1].date : null;
  out.cftcSilver = raw.cftcSilver.length ? raw.cftcSilver[raw.cftcSilver.length - 1].date : null;
  const min = (...ids: string[]) => { const v = ids.map((i) => out[i]).filter(Boolean) as string[]; return v.length === ids.length ? v.sort()[0] : null; };
  out.be10 = min('us10y', 'real10'); out.be5 = min('us5y', 'real5'); out.fwd5y5y = min('be10', 'be5');
  out.policy = min('us2y', 'effr'); out.curve = min('us10y', 'us2y'); out.credit = min('hyg', 'ief');
  out.gsr = min('gc', 'si'); out.cuau = min('copper', 'gc');
  return out;
}

/** Compact a dataset for caching (rounded, trimmed to `keep` rows). */
export function compactDataset(ds: Dataset, keep = 1400): Dataset {
  const start = Math.max(0, ds.dates.length - keep);
  const cols: Record<string, Num[]> = {};
  for (const [k, v] of Object.entries(ds.cols)) cols[k] = v.slice(start).map((x) => (isNum(x) ? round(x, 6) : null));
  return { dates: ds.dates.slice(start), cols };
}

export function buildBase(raw: RawInputs): { ds: Dataset; asOf: Record<string, string | null> } {
  return { ds: compactDataset(buildDataset(raw)), asOf: rawAsOf(raw) };
}

const SHOW_SERIES = INDICATORS.map((d) => d.id).filter((id) => !['gold', 'silver'].includes(id)).concat(['be5', 'real5']);

export function buildDaily(base: Dataset, now: Date): DailyBundle {
  const lag = laggedDataset(base);
  const keep = 520;
  const start = Math.max(0, base.dates.length - keep);
  const series: Record<string, Num[]> = {};
  for (const id of SHOW_SERIES) if (base.cols[id]) series[id] = base.cols[id].slice(start).map((x) => (isNum(x) ? round(x, 5) : null));
  return {
    v: 1, generatedAt: now.toISOString(),
    dates: base.dates.slice(start), series,
    backtest: {
      gold: runBacktest(lag, 'gold', 'gld'),
      silver: runBacktest(lag, 'silver', 'slv'),
      note: 'Signals use only data public at each close: Treasury, fed funds and uncertainty data lagged one day; CFTC positions from their Friday release.',
    },
    regime: regimeSeries(base),
  };
}

export interface LiveInputs {
  base: Dataset;
  asOf: Record<string, string | null>;
  quotes: Record<string, LiveQuote>;
  calendar: CalEvent[];
  fomc: { start: string; end: string; sep: boolean }[];
  news: NewsItem[];
  prev: PrevReading | null;
  bars: { gold: { h1: Bar[]; d1: Bar[] }; silver: { h1: Bar[]; d1: Bar[] } };
  health: LiveBundle['health'];
  release?: string | null;    // one-line read of the latest official release, when recent
}

export function buildLive(inp: LiveInputs, now: Date): LiveBundle {
  const clock = nyClock(now);
  const { ds, liveDay, liveIds } = overlayLive(inp.base, inp.quotes, inp.asOf, clock.day);
  const readings: Record<string, IndicatorReading> = buildReadings(ds, liveIds, liveDay, inp.asOf, clock.day);
  const weekend = !metalsOpen(now);
  const gold = spotReading('gold', inp.quotes['XAU='], readings.gld, weekend);
  const silver = spotReading('silver', inp.quotes['XAG='], readings.slv, weekend);
  if (gold) readings.gold = gold;
  if (silver) readings.silver = silver;
  if (gold?.value && silver?.value) {
    readings.gsr = { ...(readings.gsr ?? { id: 'gsr', d5: null, d20: null, spark: [], asOf: null, live: false, stale: false, prev: null, d1: null }), value: round(gold.value / silver.value, 2), live: true, asOf: gold.asOf, stale: false } as IndicatorReading;
  }

  const fresh: Record<string, boolean> = {};
  for (const [id, r] of Object.entries(readings)) fresh[id] = !r.stale;
  const describe = makeDescriber(ds);
  const goldA = assess(ds, 'gold', { fresh, describe, priceId: 'gld' }, gold?.value ?? null, gold?.d1 ?? null);
  const silverA = assess(ds, 'silver', { fresh, describe, priceId: 'slv' }, silver?.value ?? null, silver?.d1 ?? null);
  const tech = { gold: technicalSummary(inp.bars.gold.h1, inp.bars.gold.d1), silver: technicalSummary(inp.bars.silver.h1, inp.bars.silver.d1) };
  const ev = eventRisk(inp.calendar, inp.fomc, now);
  const why = whyMoving(ds, readings);

  // keep only what the page uses
  const indicators: Record<string, IndicatorReading> = {};
  for (const id of [...INDICATORS.map((d) => d.id), 'be5', 'real5']) if (readings[id]) indicators[id] = readings[id];

  const upcoming = inp.calendar.filter((e) => Date.parse(e.time) >= now.getTime() - 7 * 86400000);
  return {
    v: 1, generatedAt: now.toISOString(), marketOpen: !weekend,
    indicators, gold: goldA, silver: silverA, technical: tech, eventRisk: ev,
    calendar: upcoming, news: inp.news.slice(0, 30), why,
    narrative: {
      gold: buildNarrative('gold', goldA, ds, readings, tech.gold, ev, inp.prev, inp.release ?? null),
      silver: buildNarrative('silver', silverA, ds, readings, tech.silver, ev, inp.prev, inp.release ?? null),
    },
    previous: inp.prev, health: inp.health,
  };
}

export const todayUtc = () => isoDay(new Date());
