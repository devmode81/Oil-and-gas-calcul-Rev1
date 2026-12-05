// Supabase Edge Function: fetches sources, caches them in the isolated `gold` schema, runs the shared
// engine and publishes JSON bundles to the public `gold-dashboard` storage bucket.
// Invoked by pg_cron: ?task=live (every 2 min), ?task=reports (every 5 min), ?task=daily (every 30 min), ?task=macro (every 6 h).
// ?task=schedule (hourly) rebuilds the year-ahead release calendar.
// ?task=backfill fills recent intraday ticks from bars after a gap (also triggered automatically by reports).
import postgres from 'npm:postgres@3.4.5';
import {
  classifyHeadline, isNoiseHeadline, parseBeaIcs, parseBls, parseCftc, parseCnbc, parseDbnomicsMulti, parseEffr, parseEpu, parseFomc,
  parseForexFactory, parseRss, parseTreasuryCsv, parseYahooBars, parseYahooSpark,
  type CotRow, type EffrRow, type MonthlyPoint, type TreasuryRow, type YahooDaily,
} from '../../../shared/parsers.ts';
import { buildBase, buildDaily, buildLive, metalsOpen, nyClock } from '../../../shared/pipeline.ts';
import { buildReleases, effrMonthly, mergeCalendar } from '../../../shared/macro.ts';
import { INDICATORS } from '../../../shared/registry.ts';
import { CORE_KEYS, REPORT, REPORTS, analyzeReport, periodName, type ReportCore, type ReportDef, type ReportId, type ScheduleItem, type SeriesMap } from '../../../shared/reports.ts';
import { computeReaction, primaryMove, TICK_FIELDS, type Reaction, type Tick } from '../../../shared/reactions.ts';
import { isNum, round } from '../../../shared/util.ts';
import { monthEnds, seasonality } from '../../../shared/seasonality.ts';
import { buildScorecard } from '../../../shared/scorecard.ts';
import {
  blsEstimates, buildSchedule, claimsEvents, fedEvents, fromPublished, ismEvents, parseIcs, parseScheduleRows,
  type Agency, type RawItem, type ScheduleBundle, type SchedEvent, type SourceStatus,
} from '../../../shared/schedule.ts';
import type { Bar, CalEvent, DailyBundle, Dataset, HistoryBundle, LiveBundle, LiveQuote, MacroBundle, NewsItem, PrevReading, ReportAnalysis, ReportsBundle, Snapshot, TrackRow } from '../../../shared/types.ts';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const KEY = Deno.env.get('GOLD_REFRESH_KEY') ?? '';
const BUCKET = 'gold-dashboard';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MIN = 60_000, HOUR = 60 * MIN;

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, idle_timeout: 5, connect_timeout: 10 });

type Health = LiveBundle['health'];
const health: Health = {};
const errors: string[] = [];

// ---------- helpers ----------

async function http(url: string, init: RequestInit = {}, tries = 2, timeout = 20000): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { 'User-Agent': UA, Accept: '*/*', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(timeout) });
      if (r.ok) return r;
      last = new Error(`HTTP ${r.status}`);
      await r.body?.cancel();
      if (r.status === 404) break;
    } catch (e) { last = e; }
    await new Promise((s) => setTimeout(s, 600 * (i + 1)));
  }
  throw last instanceof Error ? last : new Error(String(last));
}

async function cacheGet<T>(keys: string[]): Promise<Record<string, { at: number; v: T }>> {
  const rows = await sql`select key, extract(epoch from fetched_at) * 1000 as at, payload from gold.cache where key in ${sql(keys)}`;
  return Object.fromEntries(rows.map((r: any) => [r.key, { at: Number(r.at), v: r.payload as T }]));
}

async function cachePut(key: string, v: unknown) {
  await sql`insert into gold.cache (key, fetched_at, payload) values (${key}, now(), ${sql.json(v as any)})
            on conflict (key) do update set fetched_at = excluded.fetched_at, payload = excluded.payload`;
}

/** Return a fresh cached value, or load and store it; on failure fall back to the stale copy. */
async function cached<T>(key: string, ttl: number, source: string, load: () => Promise<T>, valid: (v: T) => boolean = () => true): Promise<T | null> {
  const got = await cacheGet<any>([key, `${key}~fail`]);
  const c = got[key] as { at: number; v: T } | undefined, fail = got[`${key}~fail`] as { at: number; v: { msg: string } } | undefined;
  if (c && Date.now() - c.at < ttl) { health[source] ??= { ok: true, at: new Date(c.at).toISOString() }; return c.v; }
  // after a failure, keep serving the last good copy and wait before asking the source again (min(ttl, 10 min)),
  // so a source that is refusing us is not asked again on every two-minute run
  if (c && fail && fail.at > c.at && Date.now() - fail.at < Math.min(ttl, 10 * MIN)) {
    health[source] = { ok: false, at: new Date(c.at).toISOString(), note: fail.v.msg.slice(0, 240) };
    return c.v;
  }
  try {
    const v = await load();
    if (!valid(v)) throw new Error('empty or invalid response');
    await cachePut(key, v);
    health[source] = { ok: true, at: new Date().toISOString() };
    return v;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push(`${source}: ${msg}`);
    health[source] = { ok: false, at: c ? new Date(c.at).toISOString() : null, note: msg.slice(0, 240) };
    if (c) await cachePut(`${key}~fail`, { msg });
    return c ? c.v : null;
  }
}

async function upload(path: string, obj: unknown, maxAge = 15) {
  const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SERVICE}`, apikey: SERVICE, 'Content-Type': 'application/json', 'x-upsert': 'true', 'cache-control': `max-age=${maxAge}` },
    body: JSON.stringify(obj),
  });
  if (!r.ok) throw new Error(`upload ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  await r.body?.cancel();
}

const roundBars = (bars: Bar[], dp: number): Bar[] => bars.map((b) => [b[0], round(b[1], dp), round(b[2], dp), round(b[3], dp), round(b[4], dp), Math.round(b[5])]);

// ---------- daily task: histories → base dataset, backtest, regime ----------

const YAHOO_SYMS = INDICATORS.filter((d) => d.yahoo).map((d) => d.yahoo!);

async function loadYahooDaily(): Promise<Record<string, YahooDaily>> {
  const out: Record<string, YahooDaily> = {};
  for (let i = 0; i < YAHOO_SYMS.length; i += 10) {
    const batch = YAHOO_SYMS.slice(i, i + 10).map(encodeURIComponent).join(',');
    const r = await http(`https://query1.finance.yahoo.com/v7/finance/spark?symbols=${batch}&range=5y&interval=1d`);
    const parsed = parseYahooSpark(await r.json());
    for (const [s, v] of Object.entries(parsed)) out[s] = { ...v, close: v.close.map((x) => (isNum(x) ? round(x, 5) : null)) };
  }
  if (!out.GLD) throw new Error('GLD missing from Yahoo response');
  return out;
}

async function loadTreasury(kind: 'nominal' | 'real'): Promise<TreasuryRow[]> {
  const y = new Date().getUTCFullYear();
  const type = kind === 'nominal' ? 'daily_treasury_yield_curve' : 'daily_treasury_real_yield_curve';
  const rows: TreasuryRow[] = [];
  for (let yr = y - 5; yr <= y; yr++) {
    const ttl = yr === y ? 25 * MIN : 7 * 24 * HOUR;
    const v = await cached<TreasuryRow[]>(`tre_${kind}_${yr}`, ttl, `Treasury ${kind} yields`, async () => {
      const r = await http(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${yr}/all?type=${type}&field_tdr_date_value=${yr}&page&_format=csv`);
      return parseTreasuryCsv(await r.text());
    }, (x) => x.length > 0);
    if (v) rows.push(...v);
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
}

const fiveYearsAgo = () => `${new Date().getUTCFullYear() - 5}-01-01`;

async function loadEffr() {
  return cached<EffrRow[]>('effr', 3 * HOUR, 'NY Fed rates', async () => {
    const r = await http(`https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=${fiveYearsAgo()}&endDate=${new Date().toISOString().slice(0, 10)}`);
    return parseEffr(await r.json());
  }, (x) => x.length > 100);
}

async function loadCot(code: string, name: string) {
  return cached<CotRow[]>(`cftc_${code}`, 6 * HOUR, 'CFTC positioning', async () => {
    const r = await http(`https://publicreporting.cftc.gov/resource/72hh-3qpy.json?$limit=320&$order=report_date_as_yyyy_mm_dd%20DESC&cftc_contract_market_code=${code}&$select=report_date_as_yyyy_mm_dd,m_money_positions_long_all,m_money_positions_short_all,open_interest_all`);
    return parseCftc(await r.json());
  }, (x) => x.length > 20);
}

async function daily(now: Date) {
  const [yahoo, nominal, real, effr, epu, cg, cs] = await Promise.all([
    cached('yahoo_daily', 25 * MIN, 'Market history', loadYahooDaily),
    loadTreasury('nominal'),
    loadTreasury('real'),
    loadEffr(),
    cached<{ date: string; v: number }[]>('epu', 6 * HOUR, 'Policy uncertainty', async () => {
      const r = await http('https://www.policyuncertainty.com/media/All_Daily_Policy_Data.csv');
      return parseEpu(await r.text(), fiveYearsAgo());
    }, (x) => x.length > 100),
    loadCot('088691', 'gold'),
    loadCot('084691', 'silver'),
  ]);
  if (!yahoo) throw new Error('no market history available');
  const base = buildBase({ yahoo, nominal, real, effr: effr ?? [], epu: epu ?? [], cftcGold: cg ?? [], cftcSilver: cs ?? [] });
  await cachePut('base', base);
  // monthly futures history for seasonality, refreshed daily
  const monthly = await cached<{ gold: Bar[]; silver: Bar[] }>('monthly_hist', 24 * HOUR, 'Monthly history', async () => {
    const get = async (s: string) => monthEnds(parseYahooBars(await (await http(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=20y&interval=1d`)).json()).bars);
    const [gold, silver] = await Promise.all([get('GC=F'), get('SI=F')]);
    return { gold, silver };
  }, (x) => x.gold.length > 150 && x.silver.length > 150);
  const bundle = buildDaily(base.ds, now);
  bundle.seasonality = { gold: monthly ? seasonality(monthly.gold, now) : null, silver: monthly ? seasonality(monthly.silver, now) : null };
  await upload('data/daily.json', bundle, 300);
  return base;
}

// ---------- macro task: official releases, FOMC calendar, positioning ----------

async function macro(now: Date) {
  const cal = (await cacheGet<CalEvent[]>(['calendar_store'])).calendar_store?.v ?? [];
  const { groups } = await loadGroups(cal, await loadSchedule(), now);
  const series: Record<string, MonthlyPoint[]> = {};
  for (const g of Object.values(groups)) if (g) Object.assign(series, g.series);
  const effr = await loadEffr();
  if (effr) series.EFFR = effrMonthly(effr);
  const fomc = await cached<ReturnType<typeof parseFomc>>('fomc', 24 * HOUR, 'FOMC calendar', async () => {
    const r = await http('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm');
    return parseFomc(await r.text());
  }, (x) => x.length >= 8);
  const [cg, cs] = await Promise.all([loadCot('088691', 'gold'), loadCot('084691', 'silver')]);
  const cot = (rows: CotRow[] | null) => (rows ?? []).slice(-156).map((r) => ({ d: r.date, long: r.long, short: r.short, net: r.long - r.short, oi: r.oi }));
  const last = effr?.[effr.length - 1];
  const bundle: MacroBundle = {
    v: 1, generatedAt: now.toISOString(),
    releases: buildReleases(series, cal, now),
    cftc: { gold: cot(cg), silver: cot(cs) },
    fomc: fomc ?? [],
    target: last && isNum(last.lo) && isNum(last.hi) ? { lo: last.lo, hi: last.hi } : null,
  };
  await upload('data/macro.json', bundle, 300);
  await sql`delete from gold.runs where ran_at < now() - interval '7 days'`;
}

/** The scorecard for both metals, from the files the other tasks publish (the same inputs the page uses). */
async function scorecards(live: LiveBundle, now: Date): Promise<LiveBundle['scorecard']> {
  const pub = async <T,>(f: string): Promise<T | null> => {
    try {
      const r = await fetch(`${SB_URL}/storage/v1/object/public/${BUCKET}/data/${f}`, { signal: AbortSignal.timeout(8000) });
      return r.ok ? (await r.json()) as T : (await r.body?.cancel(), null);
    } catch { return null; }
  };
  const [reports, macroB, dailyB] = await Promise.all([pub<ReportsBundle>('reports.json'), pub<MacroBundle>('macro.json'), pub<DailyBundle>('daily.json')]);
  const one = (metal: 'gold' | 'silver') => buildScorecard({ live, reports, cftc: macroB?.cftc[metal], season: dailyB?.seasonality?.[metal], metal, now });
  return { gold: one('gold'), silver: one('silver') };
}

/** Drop health entries for sources the function no longer reads: retired names, and any entry not refreshed for 3 days. */
const RETIRED_SOURCES = ['Economic calendar (next week)'];
function pruneHealth(h: Health, now: Date): Health {
  const out: Health = {};
  for (const [k, v] of Object.entries(h)) {
    if (RETIRED_SOURCES.includes(k)) continue;
    const seen = (v as { seen?: string }).seen;
    if (seen && now.getTime() - Date.parse(seen) > 3 * 24 * HOUR) continue;
    out[k] = v;
  }
  for (const k of Object.keys(health)) if (out[k]) out[k] = { ...out[k], seen: now.toISOString() };
  return out;
}

// ---------- live task: quotes, charts, calendar, news → assessment ----------

const CNBC_SYMS = [...INDICATORS.filter((d) => d.cnbc).map((d) => d.cnbc!), '@SP.1'];   // S&P futures trade before the 9:30 open

async function loadQuotes(): Promise<Record<string, LiveQuote>> {
  const out: Record<string, LiveQuote> = {};
  for (let i = 0; i < CNBC_SYMS.length; i += 12) {
    const syms = CNBC_SYMS.slice(i, i + 12).map(encodeURIComponent).join('%7C');
    const r = await http(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${syms}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`);
    Object.assign(out, parseCnbc(await r.json()));
  }
  if (!out['XAU=']) throw new Error('spot gold missing');
  return out;
}

async function loadBars(sym: string, range: string, interval: string, dp: number): Promise<Bar[]> {
  const r = await http(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}`);
  return roundBars(parseYahooBars(await r.json()).bars, dp);
}

const NEWS_QUERIES = [
  'gold prices when:1d', 'bullion when:1d', 'silver prices when:1d', 'Federal Reserve rates when:1d',
  'Treasury yields dollar when:1d', '"central bank" gold OR "gold ETF" OR "gold demand" when:3d',
];
// second source, used when Google News returns too little (it has started refusing some requests from cloud hosts)
const BING_QUERIES = ['gold prices', 'silver prices', 'Federal Reserve interest rates', 'Treasury yields dollar', 'central bank gold buying'];
const NEWS_MAX_AGE = 3 * 24 * HOUR;

/** Fetch feeds with staggered starts (gentler on the source than a burst); returns the items and a note on failed feeds. */
async function readFeeds(name: string, urls: string[]): Promise<{ items: Omit<NewsItem, 'channel'>[]; failed: string[] }> {
  const res = await Promise.all(urls.map(async (u, i) => {
    await new Promise((s) => setTimeout(s, 300 * i));
    try {
      const got = parseRss(await (await http(u, {}, 1, 8000)).text());
      return got.length ? { got, err: null } : { got, err: 'empty' };
    } catch (e) { return { got: [], err: e instanceof Error ? e.message : String(e) }; }
  }));
  const errs = res.map((r) => r.err).filter((x): x is string => !!x);
  return {
    items: res.flatMap((r) => r.got),
    failed: errs.length ? [`${name}: ${errs.length}/${urls.length} feeds failed (${[...new Set(errs)].join(', ')})`] : [],
  };
}

async function loadNews(): Promise<NewsItem[]> {
  const google = await readFeeds('Google News', NEWS_QUERIES.map((q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`));
  let raw = google.items, notes = google.failed;
  if (raw.length < 8) {
    const bing = await readFeeds('Bing News', BING_QUERIES.map((q) => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-US`));
    raw = raw.concat(bing.items);
    notes = notes.concat(bing.failed);
  }
  const all: NewsItem[] = [];
  const seen = new Set<string>();
  const cutoff = Date.now() - NEWS_MAX_AGE;
  for (const it of raw) {
    const k = it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 70);
    if (seen.has(k) || isNoiseHeadline(it.title) || Date.parse(it.time) < cutoff) continue;
    seen.add(k);
    all.push({ ...it, channel: classifyHeadline(it.title) });
  }
  if (!all.length) throw new Error(`no headlines${notes.length ? ': ' + notes.join('; ') : ''}`);
  return all.sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 40);
}

async function live(now: Date) {
  let base = (await cacheGet<{ ds: Dataset; asOf: Record<string, string | null> }>(['base'])).base?.v;
  if (!base) base = await daily(now);

  const quotes = await cached<Record<string, LiveQuote>>('quotes', 50 * 1000, 'Live quotes', loadQuotes);
  const bars = async (metal: 'gold' | 'silver', sym: string, dp: number) => ({
    m15: (await cached<Bar[]>(`bars_${metal}_m15`, 100 * 1000, 'Intraday charts', () => loadBars(sym, '5d', '15m', dp), (x) => x.length > 20)) ?? [],
    h1: (await cached<Bar[]>(`bars_${metal}_h1`, 10 * MIN, 'Intraday charts', () => loadBars(sym, '3mo', '60m', dp), (x) => x.length > 100)) ?? [],
    d1: (await cached<Bar[]>(`bars_${metal}_d1`, 60 * MIN, 'Daily charts', () => loadBars(sym, '2y', '1d', dp), (x) => x.length > 100)) ?? [],
  });
  const [gBars, sBars] = await Promise.all([bars('gold', 'GC=F', 2), bars('silver', 'SI=F', 3)]);

  const week = await cached<CalEvent[]>('ff_week', 30 * MIN, 'Economic calendar', async () => {
    const r = await http('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    return parseForexFactory(await r.json());
  }, (x) => x.length > 0);
  const store = (await cacheGet<CalEvent[]>(['calendar_store'])).calendar_store?.v ?? [];
  const calendar = mergeCalendar(store, week ?? [], now);
  if (week) await cachePut('calendar_store', calendar);

  const news = (await cached<NewsItem[]>('news', 10 * MIN, 'Headlines', loadNews)) ?? [];
  let fomc = (await cacheGet<ReturnType<typeof parseFomc>>(['fomc'])).fomc?.v;
  if (!fomc) {
    fomc = await cached('fomc', 24 * HOUR, 'FOMC calendar', async () => parseFomc(await (await http('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm')).text()), (x) => x.length >= 8) ?? [];
  }

  // compare with yesterday's reading; until a day of history exists, with the earliest one at least two hours old
  const prevRow = (await sql`select taken_at, gold_price, gold_score, gold_bias, silver_score, silver_bias from gold.snapshots
                             where taken_at <= now() - interval '20 hours' order by taken_at desc limit 1`)[0]
    ?? (await sql`select taken_at, gold_price, gold_score, gold_bias, silver_score, silver_bias from gold.snapshots
                  where taken_at <= now() - interval '2 hours' order by taken_at asc limit 1`)[0];
  const prev: PrevReading | null = prevRow ? {
    at: new Date(prevRow.taken_at).toISOString(), goldScore: Number(prevRow.gold_score), goldBias: prevRow.gold_bias,
    silverScore: isNum(Number(prevRow.silver_score)) ? Number(prevRow.silver_score) : null, silverBias: prevRow.silver_bias ?? null,
    goldPrice: isNum(Number(prevRow.gold_price)) ? Number(prevRow.gold_price) : null,
  } : null;

  // merge health from slower tasks so the page can show one status
  const stored = (await cacheGet<Health>(['health'])).health?.v ?? {};
  const mergedHealth = pruneHealth({ ...stored, ...health }, now);
  await cachePut('health', mergedHealth);

  if (!quotes) throw new Error('no live quotes and no cached quotes');
  const brief = (await cacheGet<{ text: string | null }>(['release_brief'])).release_brief?.v?.text ?? null;
  const bundle = buildLive({
    base: base.ds, asOf: base.asOf, quotes, calendar, fomc, news, prev,
    bars: { gold: { h1: gBars.h1, d1: gBars.d1 }, silver: { h1: sBars.h1, d1: sBars.d1 } },
    health: mergedHealth, release: brief,
  }, now);
  bundle.scorecard = await scorecards(bundle, now);
  await recordTick(quotes, now);
  await upload('data/live.json', bundle, 15);
  await upload('data/charts.json', { v: 1, generatedAt: now.toISOString(), gold: gBars, silver: sBars }, 30);

  // snapshot every ~30 minutes for history and validation
  const lastSnap = (await sql`select taken_at from gold.snapshots order by taken_at desc limit 1`)[0];
  if (!lastSnap || now.getTime() - new Date(lastSnap.taken_at).getTime() > 29 * MIN) {
    const g = bundle.gold.horizons.short, s = bundle.silver.horizons.short;
    await sql`insert into gold.snapshots (taken_at, gold_price, silver_price, gold_score, gold_bias, gold_conf, silver_score, silver_bias, silver_conf, tech_score, event_risk, detail)
      values (${now}, ${bundle.gold.price}, ${bundle.silver.price}, ${g.score}, ${g.bias}, ${g.confidence}, ${s.score}, ${s.bias}, ${s.confidence},
              ${bundle.technical.gold.score}, ${bundle.eventRisk.level},
              ${sql.json({ gold: g.groups.map((x) => [x.id, x.score]), silver: s.groups.map((x) => [x.id, x.score]), medium: [bundle.gold.horizons.medium.score, bundle.silver.horizons.medium.score] } as any)})`;
    const rows = await sql`select taken_at, gold_price, silver_price, gold_score, gold_bias, gold_conf, silver_score, silver_bias, silver_conf, tech_score, event_risk
                           from gold.snapshots order by taken_at desc limit 3000`;
    const snaps: Snapshot[] = rows.reverse().map((r: any) => ({
      t: new Date(r.taken_at).toISOString(), gp: r.gold_price === null ? null : Number(r.gold_price), sp: r.silver_price === null ? null : Number(r.silver_price),
      gs: Number(r.gold_score), gb: r.gold_bias, gc: Number(r.gold_conf), ss: Number(r.silver_score), sb: r.silver_bias, sc: Number(r.silver_conf),
      tech: Number(r.tech_score), ev: r.event_risk,
    }));
    const hist: HistoryBundle = { v: 1, generatedAt: now.toISOString(), snapshots: snaps };
    await upload('data/history.json', hist, 120);
  }
}

// ---------- official releases: report groups, analysis, market reaction ----------

interface GroupPayload {
  series: SeriesMap;
  latest: string;
  hash: string;
  before: SeriesMap | null;        // the vintage seen before the latest release (for revisions)
  beforeHash: string | null;
  rel: number | null;              // the release this copy was fetched after
}

const tail = (m: SeriesMap, n = 8): SeriesMap => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.slice(-n)]));
const groupHash = (m: SeriesMap) => JSON.stringify(Object.keys(m).sort().map((k) => m[k].slice(-3).map((p) => [p.p, p.v])));

async function loadSchedule(): Promise<ScheduleItem[]> {
  return (await cached<ScheduleItem[]>('bea_schedule', 24 * HOUR, 'BEA schedule', async () => {
    const r = await http('https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics');
    return parseBeaIcs(await r.text());
  }, (x) => x.length > 20)) ?? [];
}

async function fetchGroup(def: ReportDef, now: Date): Promise<SeriesMap> {
  if (def.source === 'BLS') {
    const y = now.getUTCFullYear();
    const r = await http('https://api.bls.gov/publicAPI/v1/timeseries/data/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesid: def.series, startyear: String(y - 4), endyear: String(y) }),
    }, 2, 30000);
    const j = await r.json();
    if (j.status !== 'REQUEST_SUCCEEDED') throw new Error(`BLS: ${j.status} ${(j.message ?? []).join(' ').slice(0, 120)}`);
    return parseBls(j);
  }
  const ids = def.series.map((x) => `BEA/${x}`).join(',');
  const r = await http(`https://api.db.nomics.world/v22/series?series_ids=${ids}&observations=1`, {}, 2, 30000);
  return parseDbnomicsMulti(await r.json(), def.freq === 'Q' ? 40 : 96);
}

/** The most recent past release of this report in the last 36 hours, from the calendar or the BEA schedule. */
function lastReleaseMs(def: ReportDef, events: CalEvent[], sched: ScheduleItem[], T: number): number | null {
  let best: number | null = null;
  const consider = (t: number) => { if (Number.isFinite(t) && t <= T && T - t < 36 * HOUR && (best === null || t > best)) best = t; };
  for (const e of events) if (e.country === 'USD' && def.ff.includes(e.title)) consider(Date.parse(e.time));
  if (def.bea) for (const x of sched) if (def.bea.test(x.title)) consider(Date.parse(x.time));
  return best;
}

/** Fetch a report group on a slow baseline, and right after its release until the new figures appear. */
async function loadGroup(def: ReportDef, events: CalEvent[], sched: ScheduleItem[], now: Date): Promise<{ p: GroupPayload | null; changed: boolean }> {
  const key = `rep_${def.id}`;
  const c = (await cacheGet<GroupPayload>([key]))[key];
  const T = now.getTime();
  const bls = def.source === 'BLS';
  const source = bls ? 'BLS releases' : 'BEA releases';
  const rel = lastReleaseMs(def, events, sched, T);
  const age = c ? T - c.at : Infinity;
  let due = age > (bls ? 12 : 6) * HOUR;
  if (c && rel !== null && T >= rel + MIN) {
    const since = T - rel;
    if (c.v.rel !== rel) due = true;                                  // first look after this release
    else if (c.v.hash === c.v.beforeHash && since < (bls ? 6 : 30) * HOUR) {
      due = age > (since < (bls ? 40 * MIN : HOUR) ? 10 * MIN : HOUR);  // new figures not posted yet: retry, backing off
    }
  }
  if (!due && c) { health[source] ??= { ok: true, at: new Date(c.at).toISOString() }; return { p: c.v, changed: false }; }
  try {
    const series = await fetchGroup(def, now);
    const head = series[def.components[0].series[0]] ?? [];
    const filled = Object.values(series).filter((v) => v.length > 0).length;
    if (!head.length || filled < def.series.length * 0.8) throw new Error(`${def.short}: incomplete response (${filled}/${def.series.length})`);
    const hash = groupHash(series);
    const prev = c?.v ?? null;
    let before = prev?.before ?? null, beforeHash = prev?.beforeHash ?? null, relSeen = prev?.rel ?? null;
    if (prev && rel !== null && prev.rel !== rel) {
      relSeen = rel;
      if (c!.at < rel) { before = tail(prev.series); beforeHash = prev.hash; } else beforeHash = null;
    } else if (prev && rel === null && prev.hash !== hash) { before = tail(prev.series); beforeHash = prev.hash; }
    const p: GroupPayload = { series, latest: head[head.length - 1].p, hash, before, beforeHash, rel: relSeen };
    await cachePut(key, p);
    health[source] = { ok: true, at: now.toISOString() };
    return { p, changed: !prev || prev.hash !== hash };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push(`${source}: ${msg}`);
    health[source] = { ok: false, at: c ? new Date(c.at).toISOString() : null, note: msg.slice(0, 120) };
    return { p: c?.v ?? null, changed: false };
  }
}

async function loadGroups(events: CalEvent[], sched: ScheduleItem[], now: Date) {
  const groups: Partial<Record<ReportId, GroupPayload>> = {};
  let changed = false;
  for (const def of REPORTS) {
    const r = await loadGroup(def, events, sched, now);
    if (r.p) groups[def.id] = r.p;
    changed ||= r.changed;
  }
  return { groups, changed };
}

/** Core indicators every live run (skipped when markets are shut), for release-reaction checks. */
async function recordTick(quotes: Record<string, LiveQuote>, now: Date) {
  if (!metalsOpen(now)) return;
  const q = (sym: string) => {
    const x = quotes[sym];
    const t = x?.time ? Date.parse(x.time) : NaN;
    return x && Number.isFinite(t) && now.getTime() - t <= 20 * MIN ? x.last : null;
  };
  const row = { t: now, src: 'c', gold: q('XAU='), silver: q('XAG='), dxy: q('.DXY'), us10y: q('US10Y'), us2y: q('US2Y'), real10: q('US10YTIP'), spx: q('.SPX'), es: q('@SP.1'), vix: q('.VIX') };
  if (Object.values(row).filter(isNum).length < 3) return;
  await sql`insert into gold.ticks ${sql(row as any)} on conflict (t) do nothing`;
}

const BACKFILL: [string, string][] = [['GC=F', 'gold'], ['SI=F', 'silver'], ['DX-Y.NYB', 'dxy'], ['^TNX', 'us10y'], ['ES=F', 'es'], ['^VIX', 'vix']];

/** Five days of 5-minute bars as ticks (src 'y'), for releases that came out while ticks were not being recorded. */
async function backfill(): Promise<number> {
  const byT = new Map<number, Record<string, number>>();
  for (const [sym, f] of BACKFILL) {
    try {
      const r = await http(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=5m`);
      for (const b of parseYahooBars(await r.json()).bars) { const row = byT.get(b[0]) ?? {}; row[f] = b[4]; byT.set(b[0], row); }
    } catch (e) { errors.push(`backfill ${sym}: ${e instanceof Error ? e.message : e}`); }
  }
  const rows = [...byT.entries()].map(([t, v]) => {
    const r: Record<string, unknown> = { t: new Date(t * 1000), src: 'y' };
    for (const f of TICK_FIELDS) r[f] = isNum(v[f]) ? v[f] : null;
    return r;
  });
  for (let i = 0; i < rows.length; i += 400) {
    await sql`insert into gold.ticks ${sql(rows.slice(i, i + 400) as any, 't', 'src', ...TICK_FIELDS)} on conflict (t) do nothing`;
  }
  await cachePut('backfill_at', { n: rows.length });
  return rows.length;
}

const compactAnalysis = (a: ReportCore) => ({
  short: a.short, kind: a.kind, periodName: a.periodName, estimate: a.estimate, headline: a.headline, expected: a.expected,
  components: a.components.map((x) => ({ id: x.id, value: x.value, consensus: x.consensus, s: x.s, revision: x.revision })),
});

async function reports(now: Date) {
  const T = now.getTime();
  const events = (await cacheGet<CalEvent[]>(['calendar_store'])).calendar_store?.v ?? [];
  const sched = await loadSchedule();
  const { groups, changed } = await loadGroups(events, sched, now);
  const map: SeriesMap = {};
  for (const g of Object.values(groups)) if (g) Object.assign(map, g.series);

  const analyses: ReportCore[] = [];
  for (const def of REPORTS) {
    const g = groups[def.id];
    if (!g) continue;
    const a = analyzeReport(def, map, { events, schedule: sched, now, before: g.before });
    if (a) analyses.push(a);
  }

  // the record: each release as first seen
  for (const a of analyses) {
    await sql`insert into gold.releases (report, sig, period, released_at, score, stance, analysis)
              values (${a.id}, ${a.sig}, ${a.period}, ${a.releasedAt ? new Date(a.releasedAt) : null}, ${a.score}, ${a.stance}, ${sql.json(compactAnalysis(a) as any)})
              on conflict (report, sig) do nothing`;
    if (a.releasedAt) await sql`update gold.releases set released_at = ${new Date(a.releasedAt)} where report = ${a.id} and sig = ${a.sig} and released_at is null`;
  }
  await sql`update gold.releases set final = true where released_at is null and detected_at < now() - interval '3 days' and not final`;

  // market reaction for releases still being watched
  const open = await sql`select report, sig, released_at, stance, analysis from gold.releases where not final and released_at is not null order by released_at`;
  if (open.length) {
    const needFill = open.some((r: any) => { const R = new Date(r.released_at).getTime(); return T - R < 5 * 86400000 && T > R + 30 * MIN; });
    if (needFill) {
      for (const r of open) {
        const R = new Date(r.released_at).getTime();
        if (T - R >= 5 * 86400000 || T <= R + 30 * MIN) continue;
        const n = (await sql`select count(*)::int as n from gold.ticks where t between ${new Date(R - 30 * MIN)} and ${new Date(R + 2 * HOUR)}`)[0].n;
        const last = (await cacheGet<{ n: number }>(['backfill_at'])).backfill_at;
        if (n < 5 && (!last || T - last.at > 6 * HOUR)) { await backfill(); break; }
      }
    }
    const from = Math.min(...open.map((r: any) => new Date(r.released_at).getTime())) - HOUR;
    const rows = await sql`select extract(epoch from t) * 1000 as t, src, ${sql(TICK_FIELDS as any)} from gold.ticks where t >= ${new Date(from)} order by t`;
    const ticks: Tick[] = rows.map((r: any) => {
      const v: Tick['v'] = {};
      for (const f of TICK_FIELDS) v[f] = r[f] === null ? null : Number(r[f]);
      return { t: Number(r.t), src: r.src, v };
    });
    const bv = (await cacheGet<{ ds: Dataset; asOf: Record<string, string | null> }>(['base'])).base?.v;
    const base = bv ? { ds: bv.ds, asOf: bv.asOf } : null;
    for (const r of open) {
      const R = new Date(r.released_at).getTime();
      const win = ticks.filter((k) => k.t >= R - HOUR && k.t <= R + 30 * HOUR);
      const re = computeReaction(r.analysis.expected, new Date(R).toISOString(), win, base, now, r.stance === 'Balanced');
      await sql`update gold.releases set reaction = ${sql.json(re as any)}, final = ${re.status === 'final'} where report = ${r.report} and sig = ${r.sig}`;
    }
  }

  // publish
  const recs = await sql`select report, sig, period, released_at, detected_at, score, stance, analysis, reaction from gold.releases
                         order by coalesce(released_at, detected_at) desc limit 60`;
  const bySig = new Map(recs.map((r: any) => [`${r.report}|${r.sig}`, r]));
  const out: ReportAnalysis[] = analyses.map((a) => ({ ...a, reaction: (bySig.get(`${a.id}|${a.sig}`) as any)?.reaction as Reaction ?? null }));
  const track: TrackRow[] = recs.filter((r: any) => REPORT[r.report as ReportId]).map((r: any) => ({
    report: r.report, short: REPORT[r.report as ReportId].short, period: r.period, periodName: periodName(r.period), estimate: r.analysis?.estimate ?? null,
    releasedAt: r.released_at ? new Date(r.released_at).toISOString() : null, score: Number(r.score), stance: r.stance,
    verdict: r.reaction?.verdict ?? null, implied: r.reaction?.implied ?? null, window: r.reaction?.window ?? null,
    moves: Object.fromEntries(CORE_KEYS.map((k) => [k, r.reaction ? primaryMove(r.reaction, k) : null])),
  }));
  const bundle: ReportsBundle = { v: 1, generatedAt: now.toISOString(), reports: out, track };
  await upload('data/reports.json', bundle, 60);

  // a one-line read of today's release for the live narrative
  const recent = out.filter((a) => a.releasedAt && T - Date.parse(a.releasedAt) < 20 * HOUR).sort((a, b) => Date.parse(b.releasedAt!) - Date.parse(a.releasedAt!))[0];
  const sgn = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
  const text = recent
    ? `${recent.periodName} ${recent.short} report read ${recent.stance.toLowerCase()} (${sgn(recent.score)}): ${recent.goldRead.toLowerCase()}${recent.reaction?.window ? `; market check: ${recent.reaction.verdict.toLowerCase()}` : ''}.`
    : null;
  await cachePut('release_brief', { text });

  if (changed) await macro(now);
}

// ---------- schedule task: the year-ahead release calendar ----------

const textOf = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** One publisher calendar: tries each URL, keeps the releases we track, caches the last good copy for 12 h. */
async function publisher(key: string, name: string, agency: Agency, urls: string[], now: Date): Promise<{ ev: SchedEvent[]; st: SourceStatus }> {
  const ev = await cached<SchedEvent[]>(key, 12 * HOUR, name, async () => {
    const found: SchedEvent[] = [];
    const notes: string[] = [];
    for (const url of urls) {
      try {
        const r = await http(url, { headers: { Accept: 'text/html,text/calendar,*/*', 'Accept-Language': 'en-US,en;q=0.9' } });
        const body = await r.text();
        const items: RawItem[] = /BEGIN:VCALENDAR/.test(body) ? parseIcs(body) : parseScheduleRows(body);
        const got = fromPublished(items, agency);
        if (!got.length) notes.push(`${url}: ${items.length} rows, 0 tracked; sample: ${(items.slice(0, 4).map((i) => i.title).join(' / ') || textOf(body).slice(0, 300))}`);
        for (const e of got) if (!found.some((f) => f.id === e.id)) found.push(e);
      } catch (e) { notes.push(`${url}: ${e instanceof Error ? e.message : e}`); }
    }
    if (!found.length) throw new Error(notes.join(' | ').slice(0, 900));
    return found;
  }, (x) => x.length > 0) ?? [];
  const h = health[name];
  const future = ev.filter((e) => Date.parse(e.time) > now.getTime() - 7 * 86400e3);
  return { ev: future, st: { id: key, name, ok: !!h?.ok, count: future.length, through: ev.length ? ev[ev.length - 1].time : null, checked: h?.at ?? null, ...(h?.note ? { note: h.note } : {}) } };
}

async function schedule(now: Date) {
  // The BLS site refuses automated requests, so BLS dates come from the bureau's usual timing (blsEstimates) and are
  // confirmed by the weekly calendar in the week they fall due.
  const census = await publisher('sched_census', 'Census indicator calendar', 'Census', ['https://www.census.gov/economic-indicators/calendar-listview.html'], now);
  const beaItems = await loadSchedule();
  const bea = fromPublished(beaItems, 'BEA').filter((e) => Date.parse(e.time) > now.getTime() - 7 * 86400e3);
  const beaSt: SourceStatus = { id: 'sched_bea', name: 'BEA release calendar', ok: !!health['BEA schedule']?.ok, count: bea.length, through: beaItems.length ? beaItems[beaItems.length - 1].time : null, checked: health['BEA schedule']?.at ?? null };

  const fc = (await cacheGet<ReturnType<typeof parseFomc>>(['fomc'])).fomc;
  let fomc = fc?.v;
  if (!fomc?.length) fomc = await cached('fomc', 24 * HOUR, 'FOMC calendar', async () => parseFomc(await (await http('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm')).text()), (x) => x.length >= 8) ?? [];
  const fedSt: SourceStatus = { id: 'sched_fed', name: 'Federal Reserve FOMC calendar', ok: fomc.length > 0, count: fomc.length, through: fomc.length ? fomc[fomc.length - 1].end + 'T19:00:00Z' : null, checked: fc ? new Date(fc.at).toISOString() : now.toISOString() };

  const weekly = (await cacheGet<CalEvent[]>(['calendar_store'])).calendar_store?.v ?? [];

  const from = new Date(now.getTime() - 7 * 86400e3), to = new Date(now.getTime() + 380 * 86400e3);
  const rules = [...fedEvents(fomc), ...claimsEvents(from, to), ...ismEvents(from, to), ...blsEstimates(from, to)];
  const prev = (await cacheGet<Record<string, { time: string; basis?: SchedEvent['basis']; moved?: SchedEvent['moved'] }>>(['schedule_prev'])).schedule_prev?.v ?? {};
  const events = buildSchedule({ published: [...bea, ...census.ev], rules, weekly, prev, now });
  await cachePut('schedule_prev', { ...prev, ...Object.fromEntries(events.map((e) => [e.id, { time: e.time, basis: e.basis, ...(e.moved ? { moved: e.moved } : {}) }])) });

  const ruleSt: SourceStatus = { id: 'sched_rule', name: 'BLS, claims, ISM, minutes and Beige Book timing rules', ok: true, count: rules.length, through: to.toISOString(), checked: now.toISOString() };
  const weeklySt: SourceStatus = { id: 'sched_weekly', name: 'Weekly calendar check', ok: weekly.length > 0, count: weekly.filter((w) => w.country === 'USD').length, through: weekly.length ? weekly.map((w) => new Date(Date.parse(w.time)).toISOString()).sort().pop()! : null, checked: now.toISOString() };
  const bundle: ScheduleBundle = { v: 1, generatedAt: now.toISOString(), through: to.toISOString(), sources: [beaSt, census.st, fedSt, ruleSt, weeklySt], events };
  await upload('data/schedule.json', bundle, 300);
}

// ---------- entry ----------

Deno.serve(async (req) => {
  if (!KEY || req.headers.get('x-gold-key') !== KEY) return new Response('forbidden', { status: 403 });
  const task = new URL(req.url).searchParams.get('task') ?? 'live';
  const now = new Date();
  const t0 = Date.now();
  let ok = true;
  try {
    if (task === 'daily') await daily(now);
    else if (task === 'macro') await macro(now);
    else if (task === 'reports') await reports(now);
    else if (task === 'backfill') await backfill();
    else if (task === 'schedule') await schedule(now);
    else await live(now);
    if (task !== 'live') {
      const stored = (await cacheGet<Health>(['health'])).health?.v ?? {};
      await cachePut('health', pruneHealth({ ...stored, ...health }, now));
    }
  } catch (e) {
    ok = false;
    errors.push(e instanceof Error ? `${e.message}` : String(e));
  }
  const ms = Date.now() - t0;
  try { await sql`insert into gold.runs (task, ok, ms, errors) values (${task}, ${ok}, ${ms}, ${sql.json(errors as any)})`; } catch { /* logging must not fail the run */ }
  const body = JSON.stringify({ ok, task, ms, errors, ny: nyClock(now) });
  errors.length = 0;
  for (const k of Object.keys(health)) delete health[k];
  return new Response(body, { status: ok ? 200 : 500, headers: { 'Content-Type': 'application/json' } });
});
