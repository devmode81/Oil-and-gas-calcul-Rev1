import { IND } from '../shared/registry.ts';
import { isNum } from '../shared/util.ts';

const nf = (d: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function fmt(v: number | null | undefined, d = 2): string {
  if (!isNum(v)) return '—';
  return nf(d).format(v);
}

export function fmtSigned(v: number | null | undefined, d = 2, suffix = ''): string {
  if (!isNum(v)) return '—';
  const s = nf(d).format(Math.abs(v));
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${s}${suffix}`;
}

export function fmtCompact(v: number | null | undefined): string {
  if (!isNum(v)) return '—';
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

/** Value of an indicator in its natural units. */
export function fmtInd(id: string, v: number | null | undefined): string {
  const def = IND[id];
  if (!isNum(v)) return '—';
  if (!def) return fmt(v, 2);
  if (def.unit === 'usd') return (id === 'btc' ? '$' : '') + fmt(v, def.decimals);
  if (def.unit === '%') return `${fmt(v, Math.min(def.decimals, 2))}%`;
  if (def.unit === 'k') return `${fmt(v, 1)}k`;
  return fmt(v, def.decimals);
}

/** Change of an indicator: % for price-like series, basis points for yields, units otherwise. */
export function fmtChg(id: string, v: number | null | undefined): string {
  const def = IND[id];
  if (!isNum(v)) return '—';
  if (def?.chg === 'log') return fmtSigned(v, Math.abs(v) >= 10 ? 1 : 2, '%');
  if (def?.unit === '%') return `${fmtSigned(v * 100, 0)} bp`;
  if (def?.unit === 'k') return `${fmtSigned(v, 1)}k`;
  return fmtSigned(v, def?.decimals ?? 2);
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function until(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const s = (Date.parse(iso) - now) / 1000;
  if (s <= 0) return 'now';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}

export const localTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const localDay = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
export const localDateTime = (iso: string) => `${localDay(iso)}, ${localTime(iso)}`;
export const shortDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' });

export function periodLabel(p: string): string {
  const q = /^(\d{4})-Q(\d)$/.exec(p);
  if (q) return `Q${q[2]} ${q[1]}`;
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, 15)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return p;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
