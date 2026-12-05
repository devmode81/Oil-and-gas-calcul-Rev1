// The scorecard: each pillar read on its own −100..100 scale, side by side. Pillars are not added into one number:
// the brief keeps fundamental bias, technical momentum and event risk separate. Alignment says how many agree.
import type { CftcRow, LiveBundle, ReportsBundle } from './types.ts';
import type { Metal } from './registry.ts';
import { seasonRead, type SeasonMetal } from './seasonality.ts';

export type PillarId = 'fundamental' | 'surprises' | 'positioning' | 'seasonality' | 'technical';
export interface Pillar { id: PillarId; name: string; score: number | null; label: string; detail: string; href: string }
export interface Scorecard { pillars: Pillar[]; agree: number; against: number; total: number; lead: 'bullish' | 'bearish' | 'neutral'; summary: string }

export const pillarLabel = (s: number | null): string =>
  s === null ? 'No data' : s >= 50 ? 'Strongly bullish' : s >= 15 ? 'Bullish' : s > -15 ? 'Neutral' : s > -50 ? 'Bearish' : 'Strongly bearish';
const sideOf = (s: number | null) => (s === null ? 'none' : s >= 15 ? 'bullish' : s <= -15 ? 'bearish' : 'neutral');
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const clamp = (x: number) => Math.max(-100, Math.min(100, Math.round(x)));

/** How much each report counts towards the surprise pillar. */
const REPORT_W: Record<string, number> = { jobs: 1, cpi: 1, pce: 0.8, gdp: 0.6, ppi: 0.5, jolts: 0.5 };

/** Recent official releases, newest counting most: the last three periods of each report, weights 1, ½, ¼. */
export function surprisePillar(reports: ReportsBundle | null): Pillar {
  let s = 0, w = 0;
  const bits: string[] = [];
  for (const r of reports?.reports ?? []) {
    const rw = REPORT_W[r.id] ?? 0.5;
    r.history.slice(-3).reverse().forEach((h, i) => { const k = rw / 2 ** i; s += k * h.score; w += k; });
    if (Math.abs(r.score) >= 10) bits.push(`${r.short} ${r.score > 0 ? 'dovish' : 'hawkish'}`);
  }
  const score = w ? clamp(s / w) : null;
  return {
    id: 'surprises', name: 'Economic releases', score, label: pillarLabel(score), href: '#/releases',
    detail: score === null ? 'Waiting for report data.' : `Recent jobs, inflation and growth reports, read component by component${bits.length ? `: ${bits.slice(0, 3).join(', ')}` : ''}.`,
  };
}

/** Futures positioning: direction of the last four weeks' change in managed-money net longs, against its usual size. */
export function positioningPillar(rows: CftcRow[] | undefined): Pillar {
  const r = rows ?? [];
  if (r.length < 60) return { id: 'positioning', name: 'Futures positioning', score: null, label: 'No data', detail: 'Waiting for the weekly futures report.', href: '#/global' };
  const nets = r.map((x) => x.net);
  const ch = (i: number) => nets[i] - nets[i - 4];
  const changes = nets.slice(4).map((_, k) => ch(k + 4)).slice(-156);
  const sd = Math.sqrt(changes.reduce((a, b) => a + b * b, 0) / changes.length) || 1;
  const last = ch(nets.length - 1);
  const window = nets.slice(-156);
  const lo = Math.min(...window), hi = Math.max(...window);
  const pct = hi > lo ? (nets[nets.length - 1] - lo) / (hi - lo) : 0.5;
  // funds adding is supportive; a crowded extreme trims the read, since there are fewer buyers left
  let score = clamp(60 * (last / sd));
  if (pct > 0.9 && score > 0) score = Math.round(score * 0.6);
  if (pct < 0.1 && score < 0) score = Math.round(score * 0.6);
  const crowd = pct > 0.9 ? ' Positioning is near a three-year high, so crowded.' : pct < 0.1 ? ' Positioning is near a three-year low, so washed out.' : '';
  const k = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v / 1000).toFixed(1)}k`;
  return {
    id: 'positioning', name: 'Futures positioning', score, label: pillarLabel(score), href: '#/global',
    detail: `Funds ${last >= 0 ? 'added' : 'cut'} ${k(last)} contracts of net longs over four weeks; level at the ${ordinal(Math.round(pct * 100))} percentile of three years.${crowd}`,
  };
}

export function buildScorecard(o: {
  live: LiveBundle; reports: ReportsBundle | null; cftc: CftcRow[] | undefined; season: SeasonMetal | null | undefined; metal: Metal; now: Date;
}): Scorecard {
  const c = o.live[o.metal].horizons.short;
  const t = o.live.technical[o.metal];
  const name = o.metal === 'gold' ? 'Gold' : 'Silver';
  const sr = o.season ? seasonRead(o.season, o.now, name) : null;
  const pillars: Pillar[] = [
    { id: 'fundamental', name: 'Fundamental (core seven)', score: c.score, label: c.outlook.label, href: '#/engine',
      detail: `Real yields, the dollar, the 2-year, breakevens, stocks and the VIX over 1–2 weeks; confidence ${c.confLabel.toLowerCase()} (${c.confidence}/100).` },
    surprisePillar(o.reports),
    positioningPillar(o.cftc),
    { id: 'seasonality', name: 'Seasonality', score: sr?.score ?? null, label: pillarLabel(sr?.score ?? null), href: '#/metals', detail: sr?.text ?? 'Waiting for monthly history.' },
    { id: 'technical', name: 'Technical trend', score: t.score, label: pillarLabel(t.score), href: '#/metals', detail: `${t.note} Context for timing, not part of the fundamental read.` },
  ];
  const lead = sideOf(c.score) === 'bullish' ? 'bullish' : sideOf(c.score) === 'bearish' ? 'bearish' : 'neutral';
  const others = pillars.slice(1).filter((p) => p.score !== null);
  const agree = lead === 'neutral' ? 0 : others.filter((p) => sideOf(p.score) === lead).length;
  const against = lead === 'neutral' ? 0 : others.filter((p) => sideOf(p.score) !== lead && sideOf(p.score) !== 'neutral').length;
  const summary = lead === 'neutral'
    ? `The fundamental read is neutral; ${others.filter((p) => sideOf(p.score) === 'bullish').length} pillars lean bullish and ${others.filter((p) => sideOf(p.score) === 'bearish').length} bearish.`
    : `${agree} of ${others.length} other pillars agree with the ${lead} fundamental read${against ? `, ${against} point the other way` : ''}.`;
  return { pillars, agree, against, total: others.length, lead, summary };
}
