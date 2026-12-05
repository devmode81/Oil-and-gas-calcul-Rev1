// Year-ahead release schedule: official publication calendars (BLS, BEA, Census, Federal Reserve), dates that follow a
// fixed rule (weekly claims, ISM, FOMC minutes and Beige Book), reconciled every hour against the weekly calendar feed
// so late changes are picked up. Every date change is remembered and shown.
import type { CalEvent } from './types.ts';
import type { ReportId } from './reports.ts';

export type Impact = 'High' | 'Medium' | 'Low';
export type Agency = 'BLS' | 'BEA' | 'Census' | 'Federal Reserve' | 'Labor Dept' | 'ISM' | 'Other';
export type Basis = 'published' | 'rule' | 'estimate' | 'weekly';

export interface SchedDef {
  id: string;
  name: string;
  agency: Agency;
  impact: Impact;
  /** Title match in the publisher's own calendar. */
  match?: RegExp;
  /** Title match in the weekly calendar feed. */
  ff?: RegExp;
  report?: ReportId;
  why: string;
}

export const SCHED_DEFS: SchedDef[] = [
  { id: 'nfp', name: 'Employment report (payrolls)', agency: 'BLS', impact: 'High', match: /^(The )?Employment Situation\b/i, ff: /Non-Farm Employment Change|Unemployment Rate|Average Hourly Earnings/i, report: 'jobs', why: 'Payrolls, unemployment and wages: the biggest single reset of rate expectations each month.' },
  { id: 'cpi', name: 'Consumer prices (CPI)', agency: 'BLS', impact: 'High', match: /^Consumer Price Index\b/i, ff: /\bCPI\b/i, report: 'cpi', why: 'Inflation drives real yields and the Fed path.' },
  { id: 'pce', name: 'Personal income & outlays (PCE prices)', agency: 'BEA', impact: 'High', match: /^Personal Income and Outlays/i, ff: /PCE Price Index|Personal Spending|Personal Income/i, report: 'pce', why: "The Fed's preferred inflation gauge." },
  { id: 'gdp', name: 'GDP', agency: 'BEA', impact: 'Medium', match: /^GDP(?! by (State|County|Metro))|^Gross Domestic Product(?! by (State|County|Metro))/i, ff: /GDP q\/q|GDP Price Index/i, report: 'gdp', why: 'Growth and its price index; the advance estimate moves markets most.' },
  { id: 'ppi', name: 'Producer prices (PPI)', agency: 'BLS', impact: 'Medium', match: /^Producer Price Index\b/i, ff: /\bPPI\b/i, report: 'ppi', why: 'Pipeline inflation; feeds into the PCE estimate.' },
  { id: 'jolts', name: 'Job openings (JOLTS)', agency: 'BLS', impact: 'Medium', match: /^Job Openings and Labor Turnover/i, ff: /JOLTS/i, report: 'jolts', why: 'Labour demand, quits and layoffs.' },
  { id: 'eci', name: 'Employment cost index', agency: 'BLS', impact: 'Medium', match: /^Employment Cost Index/i, ff: /Employment Cost Index/i, why: 'The broadest quarterly wage measure.' },
  { id: 'retail', name: 'Retail sales', agency: 'Census', impact: 'Medium', match: /Retail (and Food Services|Sales|Trade)|Advance Monthly Sales for Retail/i, ff: /Retail Sales/i, why: 'Consumer demand.' },
  { id: 'durable', name: 'Durable goods orders', agency: 'Census', impact: 'Low', match: /Durable Goods/i, ff: /Durable Goods/i, why: 'Business investment.' },
  { id: 'housing', name: 'Housing starts & permits', agency: 'Census', impact: 'Low', match: /New Residential Construction/i, ff: /Housing Starts|Building Permits/i, why: 'Rate-sensitive activity.' },
  { id: 'newhome', name: 'New home sales', agency: 'Census', impact: 'Low', match: /New Residential Sales/i, ff: /New Home Sales/i, why: 'Rate-sensitive activity.' },
  { id: 'trade', name: 'Trade balance', agency: 'BEA', impact: 'Low', match: /^U\.?S\.? International Trade in Goods and Services/i, ff: /Trade Balance/i, why: 'Feeds GDP; little direct market effect.' },
  { id: 'import', name: 'Import & export prices', agency: 'BLS', impact: 'Low', match: /^U\.?S\.? Import and Export Price/i, ff: /Import Prices/i, why: 'Imported inflation and the dollar pass-through.' },
  { id: 'productivity', name: 'Productivity & unit labour costs', agency: 'BLS', impact: 'Low', match: /^Productivity and Costs/i, ff: /Unit Labor Costs|Nonfarm Productivity/i, why: 'Wage pressure net of productivity.' },
  { id: 'claims', name: 'Weekly jobless claims', agency: 'Labor Dept', impact: 'Medium', ff: /Unemployment Claims/i, why: 'The most timely read on layoffs.' },
  { id: 'ism_m', name: 'ISM manufacturing PMI', agency: 'ISM', impact: 'Medium', ff: /ISM Manufacturing PMI/i, why: 'Activity and prices paid in manufacturing.' },
  { id: 'ism_s', name: 'ISM services PMI', agency: 'ISM', impact: 'Medium', ff: /ISM Services PMI/i, why: 'Activity and prices paid in services.' },
  { id: 'fomc', name: 'FOMC rate decision', agency: 'Federal Reserve', impact: 'High', ff: /Federal Funds Rate|FOMC Statement/i, why: 'The policy rate itself, the statement and the press conference.' },
  { id: 'minutes', name: 'FOMC minutes', agency: 'Federal Reserve', impact: 'Medium', ff: /FOMC Meeting Minutes/i, why: 'Detail of the last meeting’s debate.' },
  { id: 'beige', name: 'Beige Book', agency: 'Federal Reserve', impact: 'Low', ff: /Beige Book/i, why: 'Anecdotal conditions across the 12 districts.' },
];
export const SCHED: Record<string, SchedDef> = Object.fromEntries(SCHED_DEFS.map((d) => [d.id, d]));

export interface SchedEvent {
  id: string;
  def: string;            // SCHED id, or 'other' for weekly-feed events
  title: string;
  agency: Agency;
  impact: Impact;
  time: string;           // UTC ISO
  basis: Basis;
  period?: string;        // reference period, e.g. "November 2026" or "Q3 2026 (advance)"
  report?: ReportId;
  forecast?: string;
  previous?: string;
  actual?: string;
  /** Previous time when the date or time changed (kept for 30 days). */
  moved?: { from: string; seen: string };
}

export interface SourceStatus { id: string; name: string; ok: boolean; count: number; through: string | null; checked: string | null; note?: string }

export interface ScheduleBundle {
  v: 1;
  generatedAt: string;
  through: string;
  sources: SourceStatus[];
  events: SchedEvent[];
}

// ---------- New York time ----------

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
/** nth weekday (0 = Sunday) of a month, n = -1 for the last. Dates as UTC midnight. */
function nthDow(y: number, m: number, dow: number, n: number): Date {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m, 1));
    return new Date(Date.UTC(y, m, 1 + ((dow - first.getUTCDay() + 7) % 7) + 7 * (n - 1)));
  }
  const last = new Date(Date.UTC(y, m + 1, 0));
  return new Date(Date.UTC(y, m, last.getUTCDate() - ((last.getUTCDay() - dow + 7) % 7)));
}

/** UTC offset of New York, in hours, at a local date and hour. */
function nyOffset(y: number, m: number, d: number, h: number): number {
  const start = nthDow(y, 2, 0, 2).getTime() + 2 * 3600e3;   // second Sunday of March, 02:00
  const end = nthDow(y, 10, 0, 1).getTime() + 2 * 3600e3;    // first Sunday of November, 02:00
  const t = Date.UTC(y, m, d) + h * 3600e3;
  return t >= start && t < end ? -4 : -5;
}

/** New York local date and time → UTC ISO. */
export function etIso(date: string, hm = '08:30'): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hm.split(':').map(Number);
  const off = nyOffset(y, m - 1, d, hh);
  return new Date(Date.UTC(y, m - 1, d, hh - off, mm)).toISOString();
}

// ---------- US federal holidays and business days ----------

function observed(d: Date): Date {
  const w = d.getUTCDay();
  return w === 6 ? new Date(d.getTime() - 86400e3) : w === 0 ? new Date(d.getTime() + 86400e3) : d;
}

export function federalHolidays(y: number): Set<string> {
  const days = [
    observed(new Date(Date.UTC(y, 0, 1))), nthDow(y, 0, 1, 3), nthDow(y, 1, 1, 3), nthDow(y, 4, 1, -1),
    observed(new Date(Date.UTC(y, 5, 19))), observed(new Date(Date.UTC(y, 6, 4))), nthDow(y, 8, 1, 1), nthDow(y, 9, 1, 2),
    observed(new Date(Date.UTC(y, 10, 11))), nthDow(y, 10, 4, 4), observed(new Date(Date.UTC(y, 11, 25))),
  ];
  return new Set(days.map(ymd));
}

const holidayCache = new Map<number, Set<string>>();
export function isBusinessDay(d: Date): boolean {
  const w = d.getUTCDay();
  if (w === 0 || w === 6) return false;
  const y = d.getUTCFullYear();
  if (!holidayCache.has(y)) holidayCache.set(y, federalHolidays(y));
  return !holidayCache.get(y)!.has(ymd(d));
}

/** The nth business day of a month (1-based). */
export function nthBusinessDay(y: number, m: number, n: number): Date {
  let d = new Date(Date.UTC(y, m, 1)), k = 0;
  for (;;) {
    if (isBusinessDay(d)) { k++; if (k === n) return d; }
    d = new Date(d.getTime() + 86400e3);
  }
}

// ---------- publisher calendars ----------

export interface RawItem { title: string; time: string; allDay?: boolean }

/** Any iCalendar feed. Times with a TZID other than UTC are read as New York time. */
export function parseIcs(text: string): RawItem[] {
  const out: RawItem[] = [];
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const sum = /\nSUMMARY[^:\n]*:(.*)/.exec(block)?.[1]?.trim();
    const dt = /\nDTSTART([^:\n]*):(\d{8})(?:T(\d{4})(\d{2})?(Z)?)?/.exec(block);
    if (!sum || !dt) continue;
    const date = `${dt[2].slice(0, 4)}-${dt[2].slice(4, 6)}-${dt[2].slice(6, 8)}`;
    let time: string, allDay = false;
    if (!dt[3]) { time = etIso(date, '08:30'); allDay = true; }
    else if (dt[5] === 'Z' || /TZID=(UTC|GMT|Etc\/UTC)/i.test(dt[1])) time = new Date(`${date}T${dt[3].slice(0, 2)}:${dt[3].slice(2, 4)}:00Z`).toISOString();
    else time = etIso(date, `${dt[3].slice(0, 2)}:${dt[3].slice(2, 4)}`);
    if (Number.isNaN(Date.parse(time))) continue;
    out.push({ title: sum.replace(/\\([,;\\])/g, '$1').replace(/\\n/g, ' ').replace(/\s+/g, ' '), time, ...(allDay ? { allDay } : {}) });
  }
  return out.sort((a, b) => (a.time < b.time ? -1 : 1));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim();

/** Find a calendar date in free text: "January 9, 2026", "Jan. 9, 2026", "01/09/2026" or "2026-01-09". */
export function findDate(s: string): string | null {
  let m = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(s);
  if (m) return `${m[3]}-${pad(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}-${pad(Number(m[2]))}`;
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(s);
  if (m) return `${m[3]}-${pad(Number(m[1]))}-${pad(Number(m[2]))}`;
  m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Find a clock time: "8:30 AM", "08:30 a.m.", "2:00 p.m." → "HH:MM" (24 h). */
export function findTime(s: string): string | null {
  const m = /\b(\d{1,2}):(\d{2})\s*([AaPp])\.?\s*[Mm]\.?/.exec(s);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/p/i.test(m[3])) h += 12;
  return `${pad(h)}:${m[2]}`;
}

/** Table-style schedule pages (BLS yearly list, Census indicator calendar): one release per table row. */
export function parseScheduleRows(html: string): RawItem[] {
  const out: RawItem[] = [];
  for (const row of html.split(/<tr\b/i).slice(1)) {
    const body = row.split(/<\/tr>/i)[0];
    const cells = body.split(/<t[dh]\b/i).slice(1).map((c) => strip('<x' + c));
    const text = cells.join(' | ');
    const date = findDate(text);
    if (!date) continue;
    const hm = findTime(text);
    const title = cells
      .filter((c) => c && !findDate(c) && !findTime(c) && /[A-Za-z]{4}/.test(c))
      .sort((a, b) => b.length - a.length)[0];
    if (!title) continue;
    out.push({ title, time: etIso(date, hm ?? '08:30'), ...(hm ? {} : { allDay: true }) });
  }
  return out.sort((a, b) => (a.time < b.time ? -1 : 1));
}

/** Reference period in a release title, e.g. "Employment Situation for November 2026" → "November 2026". */
export function periodOf(title: string): string | undefined {
  const q = /(1st|2nd|3rd|4th|First|Second|Third|Fourth) Quarter(?: and (?:Year|Annual))?,? (\d{4})/i.exec(title);
  const est = /\((Advance|Second|Third|Initial|Final|Preliminary|Revised)[^)]*\)/i.exec(title)?.[1];
  if (q) {
    const n = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3, '4th': 4, fourth: 4 }[q[1].toLowerCase() as 'first'];
    return `Q${n} ${q[2]}${est ? ` (${est.toLowerCase()})` : ''}`;
  }
  const m = /\b(January|February|March|April|May|June|July|August|September|October|November|December)(?: and (?:Annual|Year))?,? (\d{4})\b/i.exec(title);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : undefined;
}

export function classify(title: string): SchedDef | null {
  for (const d of SCHED_DEFS) if (d.match && d.match.test(title.trim())) return d;
  return null;
}

/** Impact can depend on the edition: only the advance GDP estimate is a top-tier release. */
function impactFor(def: SchedDef, title: string): Impact {
  if (def.id === 'gdp') return /Advance/i.test(title) ? 'High' : 'Medium';
  return def.impact;
}

const DAY = 86400e3;

/** Turn publisher items into schedule events; items that match no tracked release are dropped. */
export function fromPublished(items: RawItem[], agency?: Agency): SchedEvent[] {
  const out: SchedEvent[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const def = classify(it.title);
    if (!def || (agency && def.agency !== agency)) continue;
    const period = periodOf(it.title);
    const id = `${def.id}|${period ?? it.time.slice(0, 7)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, def: def.id, title: def.name, agency: def.agency, impact: impactFor(def, it.title), time: it.time, basis: 'published', ...(period ? { period } : {}), ...(def.report ? { report: def.report } : {}) });
  }
  return out;
}

// ---------- rule-based dates ----------

/** FOMC decisions, minutes (three weeks after) and the Beige Book (two weeks before, on the Wednesday). */
export function fedEvents(meetings: { start: string; end: string; sep: boolean }[]): SchedEvent[] {
  const out: SchedEvent[] = [];
  for (const m of meetings) {
    const end = Date.parse(m.end + 'T12:00:00Z');
    out.push({ id: `fomc|${m.end}`, def: 'fomc', title: SCHED.fomc.name + (m.sep ? ' + projections' : ''), agency: 'Federal Reserve', impact: 'High', time: etIso(m.end, '14:00'), basis: 'published' });
    const minutes = ymd(new Date(end + 21 * DAY));
    out.push({ id: `minutes|${m.end}`, def: 'minutes', title: SCHED.minutes.name, agency: 'Federal Reserve', impact: 'Medium', time: etIso(minutes, '14:00'), basis: 'rule', period: `${new Date(end).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} meeting` });
    const beige = ymd(new Date(end - 14 * DAY));
    out.push({ id: `beige|${m.end}`, def: 'beige', title: SCHED.beige.name, agency: 'Federal Reserve', impact: 'Low', time: etIso(beige, '14:00'), basis: 'rule' });
  }
  return out;
}

/** Weekly claims: Thursdays at 8:30 ET, a day earlier when Thursday is a federal holiday. */
export function claimsEvents(from: Date, to: Date): SchedEvent[] {
  const out: SchedEvent[] = [];
  let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (d.getUTCDay() !== 4) d = new Date(d.getTime() + DAY);
  for (; d <= to; d = new Date(d.getTime() + 7 * DAY)) {
    const day = isBusinessDay(d) ? d : new Date(d.getTime() - DAY);
    out.push({ id: `claims|${ymd(d)}`, def: 'claims', title: SCHED.claims.name, agency: 'Labor Dept', impact: 'Medium', time: etIso(ymd(day), '08:30'), basis: 'rule' });
  }
  return out;
}

/** ISM: manufacturing on the first business day of the month, services on the third, both at 10:00 ET. */
export function ismEvents(from: Date, to: Date): SchedEvent[] {
  const out: SchedEvent[] = [];
  for (let y = from.getUTCFullYear(), m = from.getUTCMonth(); Date.UTC(y, m, 1) <= to.getTime(); m === 11 ? (y++, m = 0) : m++) {
    const ref = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    out.push({ id: `ism_m|${y}-${pad(m + 1)}`, def: 'ism_m', title: SCHED.ism_m.name, agency: 'ISM', impact: 'Medium', time: etIso(ymd(nthBusinessDay(y, m, 1)), '10:00'), basis: 'rule', period: ref });
    out.push({ id: `ism_s|${y}-${pad(m + 1)}`, def: 'ism_s', title: SCHED.ism_s.name, agency: 'ISM', impact: 'Medium', time: etIso(ymd(nthBusinessDay(y, m, 3)), '10:00'), basis: 'rule', period: ref });
  }
  return out;
}

/**
 * BLS dates from the bureau's usual timing, used when its own calendar cannot be read. Each is confirmed or corrected by
 * the weekly calendar in the week it falls due.
 * - Employment report: the third Friday after the week (Sunday to Saturday) that includes the 12th of the month,
 *   a week later if that Friday is a holiday.
 * - JOLTS: the Tuesday of that week, for the month before.
 * - CPI: the Wednesday between the 10th and 16th; PPI: the day after.
 * - Employment cost index: the last business day of January, April, July and October.
 */
export function blsEstimates(from: Date, to: Date): SchedEvent[] {
  const out: SchedEvent[] = [];
  const name = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const push = (def: string, period: string, date: Date) => {
    const d = SCHED[def];
    out.push({ id: `${def}|${period}`, def, title: d.name, agency: 'BLS', impact: d.impact, time: etIso(ymd(date), '08:30'), basis: 'estimate', period, ...(d.report ? { report: d.report } : {}) });
  };
  for (let y = from.getUTCFullYear(), m = from.getUTCMonth() - 2; Date.UTC(y, m, 1) <= to.getTime(); m === 11 ? (y++, m = 0) : m++) {
    if (m < 0) { y--; m += 12; }
    // employment report for month m
    const twelfth = new Date(Date.UTC(y, m, 12));
    const sat = new Date(twelfth.getTime() + (6 - twelfth.getUTCDay()) * DAY);
    let nfp = new Date(sat.getTime() + 20 * DAY);
    if (!isBusinessDay(nfp)) nfp = new Date(nfp.getTime() + 7 * DAY);   // e.g. 1 January: the following Friday
    push('nfp', name(y, m), nfp);
    // JOLTS for the month before, on the Tuesday of the payrolls week
    push('jolts', name(m === 0 ? y - 1 : y, (m + 11) % 12), new Date(nfp.getTime() - 3 * DAY));
    // CPI and PPI released in month m+1 for month m
    const ry = m === 11 ? y + 1 : y, rm = (m + 1) % 12;
    let cpi = new Date(Date.UTC(ry, rm, 10));
    while (cpi.getUTCDay() !== 3) cpi = new Date(cpi.getTime() + DAY);
    push('cpi', name(y, m), cpi);
    let ppi = new Date(cpi.getTime() + DAY);
    while (!isBusinessDay(ppi)) ppi = new Date(ppi.getTime() + DAY);
    push('ppi', name(y, m), ppi);
    // employment cost index for the quarter just ended
    if ([0, 3, 6, 9].includes(rm)) {
      let last = new Date(Date.UTC(ry, rm + 1, 0));
      while (!isBusinessDay(last)) last = new Date(last.getTime() - DAY);
      const q = rm === 0 ? 4 : rm / 3;
      push('eci', `Q${q} ${rm === 0 ? ry - 1 : ry}`, last);
    }
  }
  return out;
}

// ---------- assembling and reconciling ----------

const ffImpact = (s: string): Impact | null => (s === 'High' ? 'High' : s === 'Medium' ? 'Medium' : s === 'Low' ? 'Low' : null);

/**
 * Combine the sources into one schedule:
 * - publisher calendars win over rule-based dates for the same release;
 * - the weekly feed then confirms or corrects the time of anything in its window, adds forecasts and actuals, and adds
 *   US events no publisher calendar covers (testimony, speeches, one-off releases);
 * - any change against the previous run is remembered as `moved`.
 */
export function buildSchedule(opts: {
  published: SchedEvent[];
  rules: SchedEvent[];
  weekly: CalEvent[];
  prev: Record<string, { time: string; basis?: Basis; moved?: SchedEvent['moved'] }>;
  now: Date;
  daysBack?: number;
  daysAhead?: number;
}): SchedEvent[] {
  const { now } = opts;
  const T = now.getTime();
  const lo = T - (opts.daysBack ?? 7) * DAY, hi = T + (opts.daysAhead ?? 380) * DAY;
  const byId = new Map<string, SchedEvent>();
  for (const e of opts.published) byId.set(e.id, { ...e });
  // a rule date is dropped when a publisher date for the same release falls within 10 days of it
  const published = [...byId.values()];
  for (const r of opts.rules) {
    if (byId.has(r.id)) continue;
    const clash = published.some((e) => e.def === r.def && Math.abs(Date.parse(e.time) - Date.parse(r.time)) < 10 * DAY);
    if (!clash) byId.set(r.id, { ...r });
  }

  // the weekly feed: US events only, matched by release and within three days
  const weekly = opts.weekly.filter((w) => w.country === 'USD' && w.impact !== 'Holiday' && !Number.isNaN(Date.parse(w.time)));
  const used = new Set<string>();
  const events = [...byId.values()];
  for (const e of events) {
    const def = SCHED[e.def];
    if (!def?.ff) continue;
    const t = Date.parse(e.time);
    const win = (e.basis === 'estimate' ? 8 : 3) * DAY;
    const hits = weekly.filter((w) => !used.has(w.id) && def.ff!.test(w.title) && Math.abs(Date.parse(w.time) - t) <= win);
    if (!hits.length) continue;
    hits.forEach((h) => used.add(h.id));
    const main = hits.find((h) => h.impact === 'High') ?? hits[0];
    const wt = new Date(Date.parse(main.time)).toISOString();
    if (Math.abs(Date.parse(wt) - t) > 60e3 || e.basis === 'estimate') { e.time = wt; e.basis = 'weekly'; }
    if (main.forecast) e.forecast = `${main.title.replace(/^(Prelim|Advance|Final|Revised)\s+/i, '')}: ${main.forecast}`;
    if (main.previous) e.previous = main.previous;
    if (main.actual) e.actual = main.actual;
  }
  // relevant US events in the weekly feed that no calendar above covers
  for (const w of weekly) {
    if (used.has(w.id)) continue;
    const imp = ffImpact(w.impact);
    if (!imp || imp === 'Low') continue;
    if (/Bank Holiday|Daylight Saving/i.test(w.title)) continue;
    const t = Date.parse(w.time);
    const iso = new Date(t).toISOString();
    if (events.some((e) => e.def === 'other' && e.title === w.title && e.time === iso)) continue;
    const fed = /FOMC|Fed |Powell|Federal Funds/i.test(w.title);
    events.push({
      id: `other|${w.title}|${iso.slice(0, 10)}`, def: 'other', title: w.title, agency: fed ? 'Federal Reserve' : 'Other', impact: imp, time: iso, basis: 'weekly',
      ...(w.forecast ? { forecast: w.forecast } : {}), ...(w.previous ? { previous: w.previous } : {}), ...(w.actual ? { actual: w.actual } : {}),
    });
  }

  // change tracking against the previous run
  for (const e of events) {
    const p = opts.prev[e.id];
    // an estimate being replaced by the confirmed date is not a change
    if (p && p.basis !== 'estimate' && e.basis !== 'estimate' && Math.abs(Date.parse(p.time) - Date.parse(e.time)) > 60e3) e.moved = { from: p.time, seen: now.toISOString() };
    else if (p?.moved && T - Date.parse(p.moved.seen) < 30 * DAY) e.moved = p.moved;
  }
  return events.filter((e) => { const t = Date.parse(e.time); return t >= lo && t <= hi; }).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.id < b.id ? -1 : 1));
}

// ---------- what the dashboard shows ----------

export const LOOKAHEAD_MS = 3 * DAY;
export const HOLD_MS = 3 * 3600e3;

/** New York close (17:00 ET) on the day of a time. */
export function nyCloseOf(iso: string): number {
  const t = Date.parse(iso);
  const local = new Date(t + nyOffset(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate(), 12) * 3600e3);
  return Date.parse(etIso(ymd(local), '17:00'));
}

/**
 * When an event leaves the main dashboard: three hours after release, and for high-impact releases not before the New York
 * close of the release day, when the market check on the release is complete.
 */
export function dropAt(e: SchedEvent): number {
  const t = Date.parse(e.time);
  return e.impact === 'High' ? Math.max(t + HOLD_MS, nyCloseOf(e.time)) : t + HOLD_MS;
}

/** Events to show on the main dashboard: due within three days, or released and not yet past their hold. */
export function nearEvents(events: SchedEvent[], nowMs: number): SchedEvent[] {
  return events.filter((e) => { const t = Date.parse(e.time); return t - nowMs <= LOOKAHEAD_MS && nowMs < dropAt(e); });
}
