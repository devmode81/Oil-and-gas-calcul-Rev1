// Parsers for every upstream source. Each takes raw text/JSON and returns normalised rows.
// They never throw on partial data: bad rows are skipped so one odd value cannot break a refresh.
import { isNum, isoDay } from './util.ts';
import type { Bar, CalEvent, LiveQuote, NewsItem } from './types.ts';

const num = (s: unknown): number | null => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (typeof s !== 'string') return null;
  const t = s.replace(/[,%$\s]/g, '');
  if (!t || t === '.' || t.toUpperCase() === 'UNCH' || t === 'N/A') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};

// ---------- Yahoo Finance ----------

export interface YahooDaily { symbol: string; dates: string[]; close: (number | null)[]; price: number | null; prevClose: number | null; time: number | null }

function yahooDay(ts: number, gmtoffset: number): string {
  return isoDay(new Date((ts + gmtoffset) * 1000));
}

/** v7 spark (multi-symbol) daily closes. */
export function parseYahooSpark(json: any): Record<string, YahooDaily> {
  const out: Record<string, YahooDaily> = {};
  for (const r of json?.spark?.result ?? []) {
    const resp = r?.response?.[0];
    if (!resp) continue;
    const meta = resp.meta ?? {};
    const off = isNum(meta.gmtoffset) ? meta.gmtoffset : -18000;
    const ts: number[] = resp.timestamp ?? [];
    const cl: (number | null)[] = resp.indicators?.quote?.[0]?.close ?? [];
    const dates: string[] = [], close: (number | null)[] = [];
    const seen = new Map<string, number>();
    ts.forEach((t, i) => {
      const d = yahooDay(t, off);
      const v = isNum(cl[i]) ? cl[i] : null;
      if (seen.has(d)) { if (v !== null) close[seen.get(d)!] = v; return; }
      seen.set(d, dates.length);
      dates.push(d); close.push(v);
    });
    out[r.symbol] = {
      symbol: r.symbol, dates, close,
      price: isNum(meta.regularMarketPrice) ? meta.regularMarketPrice : null,
      prevClose: isNum(meta.chartPreviousClose) ? meta.chartPreviousClose : null,
      time: isNum(meta.regularMarketTime) ? meta.regularMarketTime : null,
    };
  }
  return out;
}

/** v8 chart (single symbol) OHLCV bars. */
export function parseYahooBars(json: any): { bars: Bar[]; price: number | null; prevClose: number | null; gmtoffset: number } {
  const r = json?.chart?.result?.[0];
  if (!r) return { bars: [], price: null, prevClose: null, gmtoffset: -18000 };
  const q = r.indicators?.quote?.[0] ?? {};
  const ts: number[] = r.timestamp ?? [];
  const bars: Bar[] = [];
  ts.forEach((t, i) => {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i];
    if ([o, h, l, c].every(isNum)) bars.push([t, o, h, l, c, isNum(v) ? v : 0]);
  });
  const m = r.meta ?? {};
  return {
    bars,
    price: isNum(m.regularMarketPrice) ? m.regularMarketPrice : null,
    prevClose: isNum(m.chartPreviousClose) ? m.chartPreviousClose : null,
    gmtoffset: isNum(m.gmtoffset) ? m.gmtoffset : -18000,
  };
}

// ---------- CNBC live quotes ----------

function nyDayFromIso(s: string | null | undefined): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  // shift to New York (EST/EDT approximated by -5h; good enough for a calendar day boundary at 00:00 UTC±)
  return isoDay(new Date(t - 5 * 3600 * 1000));
}

export function parseCnbc(json: any): Record<string, LiveQuote> {
  const out: Record<string, LiveQuote> = {};
  let rows = json?.FormattedQuoteResult?.FormattedQuote ?? [];
  if (!Array.isArray(rows)) rows = [rows];
  for (const q of rows) {
    if (!q || q.code === 1 || q.code === '1') continue;
    const last = num(q.last);
    if (last === null) continue;
    const prev = num(q.previous_day_closing);
    const day = nyDayFromIso(q.last_time) ?? '';
    out[q.symbol] = { last, prev, time: q.last_time ?? null, day };
  }
  return out;
}

// ---------- US Treasury yield curves ----------

export interface TreasuryRow { date: string; vals: Record<string, number> }

export function parseTreasuryCsv(text: string): TreasuryRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = lines[0].split(',').map((h) => h.replace(/"/g, '').trim().toUpperCase().replace(/\s+/g, ''));
  const rows: TreasuryRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cells[0]?.trim() ?? '');
    if (!m) continue;
    const vals: Record<string, number> = {};
    head.forEach((h, i) => {
      if (i === 0) return;
      const v = num(cells[i]);
      if (v !== null) vals[h] = v;   // keys like 2YR / 10YR (nominal "2 Yr" -> 2YR) and 10YR (real "10 YR")
    });
    rows.push({ date: `${m[3]}-${m[1]}-${m[2]}`, vals });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- NY Fed EFFR ----------

export interface EffrRow { date: string; rate: number; lo: number | null; hi: number | null }

export function parseEffr(json: any): EffrRow[] {
  const rows: EffrRow[] = [];
  for (const r of json?.refRates ?? []) {
    const rate = num(r.percentRate);
    if (rate === null || !r.effectiveDate) continue;
    rows.push({ date: r.effectiveDate, rate, lo: num(r.targetRateFrom), hi: num(r.targetRateTo) });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- Economic Policy Uncertainty (daily) ----------

export function parseEpu(text: string, since = '2019-01-01'): { date: string; v: number }[] {
  const out: { date: string; v: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const c = line.split(',');
    if (c.length < 4) continue;
    const d = Number(c[0]), m = Number(c[1]), y = Number(c[2]), v = num(c[3]);
    if (!d || !m || !y || v === null) continue;
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (date >= since) out.push({ date, v });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- BLS ----------

export interface MonthlyPoint { p: string; v: number; prelim?: boolean }

export function parseBls(json: any): Record<string, MonthlyPoint[]> {
  const out: Record<string, MonthlyPoint[]> = {};
  for (const s of json?.Results?.series ?? []) {
    const pts: MonthlyPoint[] = [];
    for (const d of s.data ?? []) {
      const mm = /^M(\d{2})$/.exec(d.period ?? '');
      if (!mm || mm[1] === '13') continue;
      const v = num(d.value);
      if (v === null) continue;
      const prelim = (d.footnotes ?? []).some((f: any) => f?.code === 'P');
      pts.push({ p: `${d.year}-${mm[1]}`, v, ...(prelim ? { prelim } : {}) });
    }
    out[s.seriesID] = pts.sort((a, b) => (a.p < b.p ? -1 : 1));
  }
  return out;
}

// ---------- DBnomics (BEA mirrors) ----------

export function parseDbnomics(json: any): MonthlyPoint[] {
  const doc = json?.series?.docs?.[0];
  if (!doc) return [];
  const per: string[] = doc.period ?? [];
  const val: unknown[] = doc.value ?? [];
  const out: MonthlyPoint[] = [];
  per.forEach((p, i) => { const v = num(val[i]); if (v !== null) out.push({ p, v }); });
  return out;
}

// ---------- CFTC Commitments of Traders (disaggregated, futures only) ----------

/** DBnomics multi-series response → points keyed "DATASET/SERIES", trimmed to the most recent `keep` periods. */
export function parseDbnomicsMulti(json: any, keep = 96): Record<string, MonthlyPoint[]> {
  const out: Record<string, MonthlyPoint[]> = {};
  for (const doc of json?.series?.docs ?? []) {
    if (!doc?.series_code || !doc?.dataset_code) continue;
    const per: string[] = doc.period ?? [];
    const val: unknown[] = doc.value ?? [];
    const pts: MonthlyPoint[] = [];
    per.forEach((p, i) => { const v = num(val[i]); if (v !== null) pts.push({ p, v }); });
    out[`${doc.dataset_code}/${doc.series_code}`] = pts.slice(-keep);
  }
  return out;
}

/** BEA release schedule (iCalendar) → { title, time } with UTC ISO times. */
export function parseBeaIcs(text: string): { title: string; time: string }[] {
  const out: { title: string; time: string }[] = [];
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const sum = /\nSUMMARY[^:\n]*:(.*)/.exec(block)?.[1]?.trim();
    const dt = /\nDTSTART[^:\n]*:(\d{8}T\d{6}Z?)/.exec(block)?.[1];
    if (!sum || !dt) continue;
    const iso = `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}T${dt.slice(9, 11)}:${dt.slice(11, 13)}:${dt.slice(13, 15)}Z`;
    if (Number.isNaN(Date.parse(iso))) continue;
    out.push({ title: sum.replace(/\\([,;\\])/g, '$1').replace(/\\n/g, ' '), time: new Date(iso).toISOString() });
  }
  return out.sort((a, b) => (a.time < b.time ? -1 : 1));
}

export interface CotRow { date: string; long: number; short: number; oi: number }

export function parseCftc(json: any): CotRow[] {
  const rows: CotRow[] = [];
  for (const r of Array.isArray(json) ? json : []) {
    const long = num(r.m_money_positions_long_all), short = num(r.m_money_positions_short_all), oi = num(r.open_interest_all);
    const date = String(r.report_date_as_yyyy_mm_dd ?? '').slice(0, 10);
    if (long === null || short === null || oi === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    rows.push({ date, long, short, oi });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- ForexFactory weekly calendar ----------

export function parseForexFactory(json: any): CalEvent[] {
  const out: CalEvent[] = [];
  for (const e of Array.isArray(json) ? json : []) {
    if (!e?.title || !e?.date) continue;
    const t = String(e.title);
    const kind: CalEvent['kind'] = /FOMC|Federal Funds Rate|Fed Chair|Monetary Policy/i.test(t)
      ? (/Speaks|Testif/i.test(t) ? 'speech' : 'fomc')
      : /Speaks|Testif/i.test(t) ? 'speech' : 'data';
    out.push({
      id: `${e.country}|${t}|${e.date}`,
      title: t,
      country: String(e.country ?? ''),
      time: String(e.date),
      impact: String(e.impact ?? ''),
      forecast: String(e.forecast ?? ''),
      previous: String(e.previous ?? ''),
      ...(e.actual ? { actual: String(e.actual) } : {}),
      kind,
    });
  }
  return out;
}

// ---------- RSS (Google News) ----------

const decodeXml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();

/** Bing News wraps each article in a click-tracking redirect; return the article address it carries. */
export function unwrapLink(link: string): string {
  if (!/bing\.com\/news\/apiclick/i.test(link)) return link;
  try {
    const u = new URL(link).searchParams.get('url');
    return u && /^https?:\/\//i.test(u) ? u : link;
  } catch { return link; }
}

export function parseRss(xml: string): Omit<NewsItem, 'channel'>[] {
  const out: Omit<NewsItem, 'channel'>[] = [];
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const it of items) {
    const pick = (tag: string) => { const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(it); return m ? decodeXml(m[1]) : ''; };
    let title = pick('title');
    const source = pick('source') || pick('News:Source');   // Google News uses <source>, Bing News <News:Source>
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const time = Date.parse(pick('pubDate'));
    const link = unwrapLink(pick('link'));
    if (!title || !link || !Number.isFinite(time)) continue;
    out.push({ title, link, source, time: new Date(time).toISOString() });
  }
  return out;
}

// ---------- Federal Reserve FOMC calendar ----------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

export function parseFomc(html: string): { start: string; end: string; sep: boolean }[] {
  const out: { start: string; end: string; sep: boolean }[] = [];
  const yearRe = /(\d{4}) FOMC Meetings/g;
  const marks: { year: number; at: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = yearRe.exec(html))) marks.push({ year: Number(m[1]), at: m.index });
  marks.forEach((mk, k) => {
    const chunk = html.slice(mk.at, k + 1 < marks.length ? marks[k + 1].at : undefined);
    const re = /fomc-meeting__month[^>]*>\s*<strong>([A-Za-z/]+)<\/strong>[\s\S]*?fomc-meeting__date[^>]*>\s*([^<]+?)\s*</g;
    let r: RegExpExecArray | null;
    while ((r = re.exec(chunk))) {
      const monthTxt = r[1].toLowerCase();
      const dateTxt = r[2].trim();
      const sep = dateTxt.includes('*');
      const dm = /(\d{1,2})\s*-\s*(\d{1,2})/.exec(dateTxt) ?? /(\d{1,2})/.exec(dateTxt);
      if (!dm) continue;
      const [m1, m2] = monthTxt.split('/');
      const i1 = MONTHS.indexOf(m1), i2 = MONTHS.indexOf(m2 ?? m1);
      if (i1 < 0 || i2 < 0) continue;
      const d1 = Number(dm[1]), d2 = Number(dm[2] ?? dm[1]);
      const pad = (n: number) => String(n).padStart(2, '0');
      const yEnd = i2 < i1 ? mk.year + 1 : mk.year;
      out.push({ start: `${mk.year}-${pad(i1 + 1)}-${pad(d1)}`, end: `${yEnd}-${pad(i2 + 1)}-${pad(d2)}`, sep });
    }
  });
  const seen = new Set<string>();
  return out.filter((x) => (seen.has(x.end) ? false : (seen.add(x.end), true))).sort((a, b) => (a.end < b.end ? -1 : 1));
}

// ---------- headline channel classification ----------

const CHANNELS: [string, RegExp][] = [
  ['Fed & rates', /\b(fed|fomc|powell|rate cut|rate hike|interest rate|treasur|yield|central bank rate)/i],
  ['Central banks', /\b(central bank|pboc|reserve bank|rbi|ecb|boj|bank of england)\b.*\bgold|\bgold reserve|central[- ]bank (buying|purchases|demand)/i],
  ['Inflation', /\b(inflation|cpi|pce|prices rose|price index)\b/i],
  ['Dollar', /\b(dollar|dxy|greenback|currency)\b/i],
  ['Geopolitics', /\b(war|conflict|sanction|tariff|missile|attack|tension|geopolit|ukraine|russia|israel|iran|taiwan|middle east)\b/i],
  ['ETF & flows', /\b(etf|inflow|outflow|holdings|spdr|ishares)\b/i],
  ['China & demand', /\b(china|chinese|india|indian|jewel|physical demand|shanghai|imports)\b/i],
  ['Supply & mining', /\b(mine|miner|mining|output|production|supply)\b/i],
  ['Industrial', /\b(solar|industrial|electronics|ev |electric vehicle)\b/i],
  ['Markets', /\b(stocks|equities|wall street|risk|selloff|sell-off|volatil)\b/i],
];

const NOISE = [
  /\b(rate|price)s? today\b/i, /\bper (bhori|bhari|tola|10 ?gms?|grams?)\b/i, /₹|\bTk\b|\bRs\.? ?\d/, /\b(lakh|crore)\b/i,
  /stock price, news, quote/i, /\b(18|22|24)K\b/, /\(\d{1,2} \w{3,9} \d{4}\)/, /\b(horoscope|jewell?ery sale)\b/i,
];

/** Local retail price pages and listings that say nothing about the global market. */
export const isNoiseHeadline = (title: string) => NOISE.some((re) => re.test(title));

export function classifyHeadline(title: string): string {
  for (const [name, re] of CHANNELS) if (re.test(title)) return name;
  return 'Market moves';
}
