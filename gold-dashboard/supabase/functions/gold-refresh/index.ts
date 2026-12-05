// Supabase Edge Function: fetches sources, caches them in the isolated `gold` schema, runs the shared
// engine and publishes JSON bundles to the public `gold-dashboard` storage bucket.
// Invoked by pg_cron: ?task=live (every 2 min), ?task=daily (every 30 min), ?task=macro (every 6 h).
import postgres from 'npm:postgres@3.4.5';
import {
  classifyHeadline, isNoiseHeadline, parseBls, parseCftc, parseCnbc, parseDbnomics, parseEffr, parseEpu, parseFomc,
  parseForexFactory, parseRss, parseTreasuryCsv, parseYahooBars, parseYahooSpark,
  type CotRow, type EffrRow, type MonthlyPoint, type TreasuryRow, type YahooDaily,
} from '../../../shared/parsers.ts';
import { buildBase, buildDaily, buildLive, nyClock } from '../../../shared/pipeline.ts';
import { buildReleases, effrMonthly, mergeCalendar } from '../../../shared/macro.ts';
import { INDICATORS, RELEASES } from '../../../shared/registry.ts';
import { isNum, round } from '../../../shared/util.ts';
import type { Bar, CalEvent, Dataset, HistoryBundle, LiveBundle, LiveQuote, MacroBundle, NewsItem, PrevReading, Snapshot } from '../../../shared/types.ts';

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
  const c = (await cacheGet<T>([key]))[key];
  if (c && Date.now() - c.at < ttl) { health[source] ??= { ok: true, at: new Date(c.at).toISOString() }; return c.v; }
  try {
    const v = await load();
    if (!valid(v)) throw new Error('empty or invalid response');
    await cachePut(key, v);
    health[source] = { ok: true, at: new Date().toISOString() };
    return v;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push(`${source}: ${msg}`);
    health[source] = { ok: false, at: c ? new Date(c.at).toISOString() : null, note: msg.slice(0, 120) };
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
  await upload('data/daily.json', buildDaily(base.ds, now), 300);
  return base;
}

// ---------- macro task: official releases, FOMC calendar, positioning ----------

async function macro(now: Date) {
  const y = now.getUTCFullYear();
  const blsIds = RELEASES.filter((r) => r.source === 'BLS').map((r) => r.series);
  const bls = await cached<Record<string, MonthlyPoint[]>>('bls', 6 * HOUR, 'BLS releases', async () => {
    const r = await http('https://api.bls.gov/publicAPI/v1/timeseries/data/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesid: blsIds, startyear: String(y - 3), endyear: String(y) }),
    });
    const j = await r.json();
    if (j.status !== 'REQUEST_SUCCEEDED') throw new Error(`BLS: ${j.status} ${(j.message ?? []).join(' ').slice(0, 100)}`);
    return parseBls(j);
  }, (x) => Object.keys(x).length >= blsIds.length - 1);
  const series: Record<string, MonthlyPoint[]> = { ...(bls ?? {}) };
  for (const def of RELEASES.filter((r) => r.source === 'BEA')) {
    const v = await cached<MonthlyPoint[]>(`dbn_${def.series}`, 12 * HOUR, 'BEA releases', async () => {
      const r = await http(`https://api.db.nomics.world/v22/series/BEA/${def.series}?observations=1`);
      return parseDbnomics(await r.json());
    }, (x) => x.length > 5);
    if (v) series[def.series] = v;
  }
  const effr = await loadEffr();
  if (effr) series.EFFR = effrMonthly(effr);
  const fomc = await cached<ReturnType<typeof parseFomc>>('fomc', 24 * HOUR, 'FOMC calendar', async () => {
    const r = await http('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm');
    return parseFomc(await r.text());
  }, (x) => x.length >= 8);
  const cal = (await cacheGet<CalEvent[]>(['calendar_store'])).calendar_store?.v ?? [];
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

// ---------- live task: quotes, charts, calendar, news → assessment ----------

const CNBC_SYMS = INDICATORS.filter((d) => d.cnbc).map((d) => d.cnbc!);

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

async function loadNews(): Promise<NewsItem[]> {
  const all: NewsItem[] = [];
  const seen = new Set<string>();
  const res = await Promise.allSettled(NEWS_QUERIES.map((q) => http(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`).then((r) => r.text())));
  for (const r of res) {
    if (r.status !== 'fulfilled') continue;
    for (const it of parseRss(r.value)) {
      const k = it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 70);
      if (seen.has(k) || isNoiseHeadline(it.title)) continue;
      seen.add(k);
      all.push({ ...it, channel: classifyHeadline(it.title) });
    }
  }
  if (!all.length) throw new Error('no headlines');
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

  const prevRow = (await sql`select taken_at, gold_price, gold_score, gold_bias, silver_score, silver_bias from gold.snapshots
                             where taken_at <= now() - interval '20 hours' order by taken_at desc limit 1`)[0];
  const prev: PrevReading | null = prevRow ? {
    at: new Date(prevRow.taken_at).toISOString(), goldScore: Number(prevRow.gold_score), goldBias: prevRow.gold_bias,
    silverScore: isNum(Number(prevRow.silver_score)) ? Number(prevRow.silver_score) : null, silverBias: prevRow.silver_bias ?? null,
    goldPrice: isNum(Number(prevRow.gold_price)) ? Number(prevRow.gold_price) : null,
  } : null;

  // merge health from slower tasks so the page can show one status
  const stored = (await cacheGet<Health>(['health'])).health?.v ?? {};
  const mergedHealth = { ...stored, ...health };
  await cachePut('health', mergedHealth);

  if (!quotes) throw new Error('no live quotes and no cached quotes');
  const bundle = buildLive({
    base: base.ds, asOf: base.asOf, quotes, calendar, fomc, news, prev,
    bars: { gold: { h1: gBars.h1, d1: gBars.d1 }, silver: { h1: sBars.h1, d1: sBars.d1 } },
    health: mergedHealth,
  }, now);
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
    else await live(now);
    if (task !== 'live') {
      const stored = (await cacheGet<Health>(['health'])).health?.v ?? {};
      await cachePut('health', { ...stored, ...health });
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
