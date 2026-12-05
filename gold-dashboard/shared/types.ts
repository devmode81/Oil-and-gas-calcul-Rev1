// Shapes of the JSON bundles the refresh function publishes and the web app reads.
import type { SeasonMetal } from './seasonality.ts';
import type { GroupId, HorizonId, Metal } from './registry.ts';
import type { Num } from './util.ts';
import type { CoreKey, ReportCore, ReportId, Stance } from './reports.ts';
import type { Reaction, Verdict } from './reactions.ts';

export type Bias = 'bullish' | 'bearish' | 'neutral';
export type Signal = 'bullish' | 'bearish' | 'neutral' | 'unknown';

export interface Dataset {
  dates: string[];
  cols: Record<string, Num[]>;
}

export interface LiveQuote {
  last: number;
  prev: number | null;
  time: string | null;   // ISO timestamp of the quote
  day: string;           // exchange-local trading day yyyy-mm-dd
}

export interface IndicatorReading {
  id: string;
  value: number | null;
  prev: number | null;
  d1: number | null;      // 1-day change (abs units, or % for log series)
  d5: number | null;
  d20: number | null;
  asOf: string | null;    // observation day
  live: boolean;
  stale: boolean;
  spark: Num[];           // ~90 trading days for mini charts
}

export interface MemberResult {
  id: string;
  w: number;
  dir: 1 | -1;
  transform: 'change' | 'level';
  z: number | null;
  s: number | null;       // oriented signal −1..1 (positive = good for the metal)
  signal: Signal;
  contrib: number;        // share of the composite (−100..100 scale)
  fresh: boolean;
}

export interface GroupResult {
  id: GroupId;
  name: string;
  baseWeight: number;
  effWeight: number;      // after overlap discount, renormalised to 100
  overlap: { with: GroupId; rho: number }[];
  score: number | null;   // −1..1
  signal: Signal;
  coverage: number;       // 0..1 of member weight with data
  regime: { corr: number | null; state: 'holding' | 'weak' | 'inverted' | 'unknown' };
  members: MemberResult[];
}

export interface Driver {
  id: string;
  name: string;
  group: string;
  contrib: number;
  text: string;
}

export interface Composite {
  horizon: HorizonId;
  score: number;          // −100..100
  bias: Bias;
  outlook: { label: 'Bullish' | 'Neutral, bullish lean' | 'Neutral' | 'Neutral, bearish lean' | 'Bearish'; lean: 'bullish' | 'bearish' | null };
  strength: 'weak' | 'moderate' | 'strong';
  confidence: number;     // 0..100
  confLabel: 'Low' | 'Medium' | 'High';
  confParts: { agreement: number; coverage: number; freshness: number; regime: number; confirmation: number };
  confReasons: string[];
  groups: GroupResult[];
  counts: { bullish: number; bearish: number; neutral: number; unknown: number };
  supportive: Driver[];
  opposing: Driver[];
  liquidityStress: boolean;
}

export interface Assessment {
  metal: Metal;
  price: number | null;
  d1Pct: number | null;
  horizons: Record<HorizonId, Composite>;
}

export interface TechFrame {
  tf: '1H' | '4H' | 'D' | 'W';
  close: number | null;
  ema9: number | null; ema20: number | null; ema50: number | null; ma200: number | null;
  rsi: number | null;
  macdHist: number | null;
  state: 'up' | 'down' | 'range' | 'unknown';
  score: number;          // −5..5
}

export interface TechSummary {
  frames: TechFrame[];
  score: number;          // −100..100
  state: 'up' | 'down' | 'range' | 'unknown';
  note: string;
}

export interface CalEvent {
  id: string;
  title: string;
  country: string;
  time: string;           // ISO with offset
  impact: 'High' | 'Medium' | 'Low' | 'Holiday' | string;
  forecast: string;
  previous: string;
  actual?: string;
  kind: 'data' | 'fomc' | 'speech' | 'other';
}

export interface EventRisk {
  level: 'Low' | 'Elevated' | 'High';
  reason: string;
  next: CalEvent | null;
}

export interface NewsItem {
  title: string;
  link: string;
  source: string;
  time: string;
  channel: string;
}

export interface WhyMoving {
  goldPct: number | null;
  goldMove: number | null;
  crossCcy: { ccy: string; pct: number | null }[];
  consistent: string[];
  against: string[];
  headline: string;
  detail: string;
}

export interface Narrative {
  headline: string;
  assessment: string;
  confidence: string;
  horizon: string;
  supportive: string[];
  opposing: string[];
  changed: string;
  confirmation: string;
  caveats: string[];
  invalidation: string[];
  feeders: string[];          // tracked inputs with unusual moves and the core indicator they feed
  release: string | null;     // latest official release read, when recent
}

export interface PrevReading {
  at: string;
  goldScore: number;
  goldBias: Bias;
  silverScore: number | null;
  silverBias: Bias | null;
  goldPrice: number | null;
}

import type { Scorecard } from './scorecard.ts';

export interface LiveBundle {
  v: 1;
  generatedAt: string;
  marketOpen: boolean;
  indicators: Record<string, IndicatorReading>;
  gold: Assessment;
  silver: Assessment;
  technical: { gold: TechSummary; silver: TechSummary };
  eventRisk: EventRisk;
  calendar: CalEvent[];
  news: NewsItem[];
  why: WhyMoving;
  narrative: { gold: Narrative; silver: Narrative };
  previous: PrevReading | null;
  health: Record<string, { ok: boolean; at: string | null; note?: string; seen?: string }>;
  /** The scorecard (shared/scorecard.ts), computed by the refresh function from this file, reports.json, macro.json and daily.json. */
  scorecard?: { gold: Scorecard; silver: Scorecard };   // seen: when a run last checked the source
}

export interface BacktestStats {
  n: number;
  ic: number | null;            // Spearman rank correlation score vs forward return
  hitBull: number | null;       // share of bullish calls followed by a gain
  hitBear: number | null;       // share of bearish calls followed by a loss
  baseUp: number | null;        // share of all days followed by a gain
  nBull: number;
  nBear: number;
  nNeutral: number;
  avgBull: number | null;       // mean forward return (%) after bullish calls
  avgBear: number | null;
  avgNeutral: number | null;
  falsePos: number;             // bullish calls followed by a loss
  falseNeg: number;             // bearish calls followed by a gain
  missed: number;               // neutral calls followed by a move larger than one standard deviation
  groupIC: Record<string, number | null>;
}

export interface BacktestMetal {
  dates: string[];
  price: Num[];
  score: Record<HorizonId, Num[]>;
  groups: Record<HorizonId, Record<string, Num[]>>;
  fwd: Record<HorizonId, Num[]>;      // forward log return (%) over the horizon
  stats: Record<HorizonId, BacktestStats>;
  weights: Record<string, number>;
}

export interface RegimeSeries {
  dates: string[];
  corr: Record<string, Num[]>;         // rolling 120-day correlation with daily gold returns
}

export interface DailyBundle {
  v: 1;
  generatedAt: string;
  dates: string[];
  series: Record<string, Num[]>;
  backtest: { gold: BacktestMetal; silver: BacktestMetal; note: string };
  regime: RegimeSeries;
  seasonality?: { gold: SeasonMetal | null; silver: SeasonMetal | null };
}

export interface ReleasePoint { p: string; v: number }

export interface ReleaseView {
  id: string;
  name: string;
  unit: string;
  decimals: number;
  goldNote: string;
  source: string;
  latest: { period: string; value: number; prev: number | null; change: number | null; prelim?: boolean } | null;
  history: ReleasePoint[];
  surprise: { forecast: string; actual: string; diff: number | null; at: string; title?: string } | null;
  next: string | null;
}

export interface CftcRow { d: string; long: number; short: number; net: number; oi: number }

export interface MacroBundle {
  v: 1;
  generatedAt: string;
  releases: ReleaseView[];
  cftc: { gold: CftcRow[]; silver: CftcRow[] };
  fomc: { start: string; end: string; sep: boolean }[];
  target: { lo: number; hi: number } | null;
}

export type Bar = [number, number, number, number, number, number]; // unix sec, o, h, l, c, v

export interface ChartsBundle {
  v: 1;
  generatedAt: string;
  gold: { m15: Bar[]; h1: Bar[]; d1: Bar[] };
  silver: { m15: Bar[]; h1: Bar[]; d1: Bar[] };
}

export interface Snapshot {
  t: string;
  gp: number | null; sp: number | null;
  gs: number; gb: Bias; gc: number;
  ss: number; sb: Bias; sc: number;
  tech: number; ev: string;
}

export interface HistoryBundle {
  v: 1;
  generatedAt: string;
  snapshots: Snapshot[];
}

// ---------- official-release intelligence (reports.json) ----------

export interface ReportAnalysis extends ReportCore {
  reaction: Reaction | null;
}

export interface TrackRow {
  report: ReportId;
  short: string;
  period: string;
  periodName: string;
  estimate: string | null;
  releasedAt: string | null;
  score: number;
  stance: Stance;
  verdict: Verdict | null;
  implied: number | null;
  window: '30m' | '2h' | 'close' | null;
  moves: Partial<Record<CoreKey, number | null>>;
}

export interface ReportsBundle {
  v: 1;
  generatedAt: string;
  reports: ReportAnalysis[];
  track: TrackRow[];
}
