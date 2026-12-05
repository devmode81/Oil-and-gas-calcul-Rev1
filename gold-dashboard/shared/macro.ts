// Periodic official releases (jobs, earnings, inflation, growth, policy rate) with history and surprises.
import { RELEASES, type ReleaseDef } from './registry.ts';
import { isNum, round } from './util.ts';
import type { MonthlyPoint } from './parsers.ts';
import type { CalEvent, ReleasePoint, ReleaseView } from './types.ts';

const KEEP = 36;

function transform(def: ReleaseDef, pts: MonthlyPoint[]): ReleasePoint[] {
  const out: ReleasePoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    const v = pts[i].v;
    let x: number | null = null;
    if (def.show === 'level') x = def.id === 'jolts' ? v / 1000 : v;
    else if (def.show === 'diff') x = i > 0 ? v - pts[i - 1].v : null;
    else if (def.show === 'mom') x = i > 0 && pts[i - 1].v ? (v / pts[i - 1].v - 1) * 100 : null;
    else if (def.show === 'yoy') {
      const at = (p: string) => pts.find((q) => q.p === p)?.v;
      const q = shiftPeriod(pts[i].p, -12);
      let b = at(q);
      if (!isNum(b)) { const l = at(shiftPeriod(q, -1)), r = at(shiftPeriod(q, 1)); if (isNum(l) && isNum(r) && l > 0 && r > 0) b = Math.sqrt(l * r); }
      x = isNum(b) && b ? (v / b - 1) * 100 : null;
    }
    if (isNum(x)) out.push({ p: pts[i].p, v: round(x, def.decimals + 1) });
  }
  return out.slice(-KEEP);
}

export function shiftPeriod(p: string, months: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (!m) return p;
  const t = Number(m[1]) * 12 + Number(m[2]) - 1 + months;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Last calendar day of a period like 2026-11 or 2026-Q3. */
function periodEnd(p: string): string | null {
  let m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) { const d = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)); return d.toISOString().slice(0, 10); }
  m = /^(\d{4})-Q(\d)$/.exec(p);
  if (m) { const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) * 3, 0)); return d.toISOString().slice(0, 10); }
  return null;
}

const parseFF = (s: string): number | null => {
  const m = /(-?\d+(?:\.\d+)?)\s*([KMB%]?)/i.exec(s.replace(/,/g, ''));
  return m ? Number(m[1]) : null;
};

export function buildReleases(
  series: Record<string, MonthlyPoint[]>,      // keyed by ReleaseDef.series
  events: CalEvent[],                           // calendar store (recent weeks + this week)
  now: Date,
): ReleaseView[] {
  const views: ReleaseView[] = [];
  for (const def of RELEASES) {
    const pts = series[def.series] ?? [];
    const hist = transform(def, pts);
    const last = hist[hist.length - 1];
    const prev = hist[hist.length - 2];
    const latestRaw = pts[pts.length - 1];
    const ffMatches = events.filter((e) => e.country === 'USD' && def.ff?.includes(e.title));
    let surprise: ReleaseView['surprise'] = null;
    if (last) {
      const end = periodEnd(last.p);
      const maxLag = def.freq === 'Q' ? 120 : 45;
      const ev = ffMatches
        .filter((e) => Date.parse(e.time) <= now.getTime() && end && (Date.parse(e.time) - Date.parse(end)) / 86400000 >= 0 && (Date.parse(e.time) - Date.parse(end)) / 86400000 <= maxLag)
        .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
      if (ev && ev.forecast) {
        const f = parseFF(ev.forecast);
        const actual = def.id === 'jolts' ? last.v : last.v;
        surprise = {
          forecast: ev.forecast,
          actual: `${actual.toFixed(def.decimals)}${def.unit.startsWith('%') ? '%' : def.unit === 'k jobs' ? 'K' : def.unit === 'm' ? 'M' : ''}`,
          diff: isNum(f) ? round(actual - f, def.decimals + 1) : null,
          at: ev.time,
          title: ev.title,
        };
      }
    }
    const next = ffMatches.filter((e) => Date.parse(e.time) > now.getTime()).sort((a, b) => Date.parse(a.time) - Date.parse(b.time))[0];
    views.push({
      id: def.id, name: def.name, unit: def.unit, decimals: def.decimals, goldNote: def.goldNote,
      source: def.source === 'BLS' ? 'Bureau of Labor Statistics' : def.source === 'BEA' ? 'Bureau of Economic Analysis' : 'New York Fed',
      latest: last ? { period: last.p, value: last.v, prev: prev?.v ?? null, change: prev ? round(last.v - prev.v, def.decimals + 1) : null, ...(latestRaw?.prelim ? { prelim: true } : {}) } : null,
      history: hist, surprise, next: next?.time ?? null,
    });
  }
  return views;
}

/** Month-end EFFR history in the same shape as other monthly releases. */
export function effrMonthly(rows: { date: string; rate: number }[]): MonthlyPoint[] {
  const byMonth = new Map<string, number>();
  for (const r of rows) byMonth.set(r.date.slice(0, 7), r.rate);
  return [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([p, v]) => ({ p, v }));
}

/** Merge calendar snapshots, keeping recent weeks so surprises survive the weekly feed rolling over. */
export function mergeCalendar(store: CalEvent[], fresh: CalEvent[], now: Date, keepDays = 70): CalEvent[] {
  const map = new Map<string, CalEvent>();
  for (const e of store) map.set(e.id, e);
  for (const e of fresh) map.set(e.id, { ...map.get(e.id), ...e });
  const cutoff = now.getTime() - keepDays * 86400000;
  return [...map.values()].filter((e) => Date.parse(e.time) >= cutoff).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
}
