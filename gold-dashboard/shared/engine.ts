// The intelligence engine. Everything here is deterministic and explainable:
//   1. each indicator's move over the horizon is scaled by its own typical move (a z-score),
//   2. oriented by its usual effect on the metal and capped at ±1,
//   3. averaged inside its factor group (related indicators share one vote),
//   4. groups that have been moving in lock-step get an overlap discount so they are not double counted,
//   5. the weighted result is a −100..+100 score; confidence is reported separately with its reasons.
import { BIAS_THRESHOLD, LEAN_THRESHOLD, IND, MODELS, Z_LOOKBACK, HORIZONS, type ChangeKind, type GroupDef, type GroupId, type HorizonId, type Metal, type ModelMember } from './registry.ts';
import { clamp, isNum, pearson, round, finitePairs, type Num } from './util.ts';
import type { Assessment, Bias, Composite, Dataset, Driver, GroupResult, MemberResult, Signal } from './types.ts';

const MIN_OBS = 60;

/** z-score of the h-day change, scaled by the root-mean-square of h-day changes over the trailing year. */
export function zChangeSeries(x: Num[], h: number, kind: ChangeKind, look = Z_LOOKBACK): Num[] {
  const n = x.length;
  const d: Num[] = new Array(n).fill(null);
  for (let i = h; i < n; i++) {
    const a = x[i - h], b = x[i];
    if (!isNum(a) || !isNum(b)) continue;
    if (kind === 'log') { if (a > 0 && b > 0) d[i] = Math.log(b / a); }
    else d[i] = b - a;
  }
  const s2 = new Float64Array(n + 1), c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const v = d[i];
    s2[i + 1] = s2[i] + (isNum(v) ? v * v : 0);
    c[i + 1] = c[i] + (isNum(v) ? 1 : 0);
  }
  const z: Num[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const v = d[i];
    if (!isNum(v)) continue;
    const lo = Math.max(0, i - look);
    const cnt = c[i] - c[lo];
    if (cnt < MIN_OBS) continue;
    const rms = Math.sqrt((s2[i] - s2[lo]) / cnt);
    if (rms > 0) z[i] = v / rms;
  }
  return z;
}

/** z-score of the (optionally smoothed) level against its trailing-year mean and standard deviation. */
export function zLevelSeries(x: Num[], look = Z_LOOKBACK, smooth = 1): Num[] {
  const n = x.length;
  let y: Num[] = x;
  if (smooth > 1) {
    y = new Array(n).fill(null);
    for (let i = smooth - 1; i < n; i++) {
      let s = 0, k = 0;
      for (let j = i - smooth + 1; j <= i; j++) { const v = x[j]; if (isNum(v)) { s += v; k++; } }
      if (k >= Math.ceil(smooth * 0.6)) y[i] = s / k;
    }
  }
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1), c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const v = y[i];
    s1[i + 1] = s1[i] + (isNum(v) ? v : 0);
    s2[i + 1] = s2[i] + (isNum(v) ? v * v : 0);
    c[i + 1] = c[i] + (isNum(v) ? 1 : 0);
  }
  const z: Num[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!isNum(v)) continue;
    const lo = Math.max(0, i + 1 - look);
    const cnt = c[i + 1] - c[lo];
    if (cnt < MIN_OBS) continue;
    const m = (s1[i + 1] - s1[lo]) / cnt;
    const varr = (s2[i + 1] - s2[lo]) / cnt - m * m;
    if (varr > 1e-12) z[i] = (v - m) / Math.sqrt(varr);
  }
  return z;
}

export const toSignal = (s: number | null, cut = 0.15): Signal => (s === null ? 'unknown' : s > cut ? 'bullish' : s < -cut ? 'bearish' : 'neutral');
export const scoreToBias = (score: number): Bias => (score >= BIAS_THRESHOLD ? 'bullish' : score <= -BIAS_THRESHOLD ? 'bearish' : 'neutral');

/** Five-step outlook: a bias beyond ±BIAS_THRESHOLD, a lean inside the neutral band beyond ±LEAN_THRESHOLD. */
export function outlookOf(score: number): Composite['outlook'] {
  if (score >= BIAS_THRESHOLD) return { label: 'Bullish', lean: null };
  if (score <= -BIAS_THRESHOLD) return { label: 'Bearish', lean: null };
  if (score >= LEAN_THRESHOLD) return { label: 'Neutral, bullish lean', lean: 'bullish' };
  if (score <= -LEAN_THRESHOLD) return { label: 'Neutral, bearish lean', lean: 'bearish' };
  return { label: 'Neutral', lean: null };
}

export function memberZ(ds: Dataset, m: ModelMember, h: number): Num[] {
  const x = ds.cols[m.id];
  if (!x) return new Array(ds.dates.length).fill(null);
  if (m.transform === 'level') return zLevelSeries(x, Z_LOOKBACK, m.levelSmooth ?? 1);
  return zChangeSeries(x, h, IND[m.id]?.chg ?? 'abs');
}

export interface GroupSeries {
  score: Num[];
  coverage: number[];
  memberZ: Record<string, Num[]>;
}

export function groupSeries(ds: Dataset, g: GroupDef, h: number): GroupSeries {
  const n = ds.dates.length;
  const memberZs: Record<string, Num[]> = {};
  for (const m of g.members) memberZs[m.id] = memberZ(ds, m, h);
  const score: Num[] = new Array(n).fill(null);
  const coverage = new Array<number>(n).fill(0);
  const totalW = g.members.reduce((s, m) => s + m.w, 0);
  for (let i = 0; i < n; i++) {
    let sw = 0, ss = 0;
    for (const m of g.members) {
      const z = memberZs[m.id][i];
      if (!isNum(z)) continue;
      sw += m.w;
      ss += m.w * clamp(z / 2, -1, 1) * m.dir;
    }
    coverage[i] = totalW ? sw / totalW : 0;
    score[i] = sw > 0 ? ss / sw : null;
  }
  return { score, coverage, memberZ: memberZs };
}

export interface OverlapResult { mult: Record<string, number>; pairs: Record<string, { with: GroupId; rho: number }[]> }

/** Groups whose signals have moved together over the trailing window share their weight. */
export function overlapDiscount(model: GroupDef[], scores: Record<string, Num[]>, end: number, window = 250): OverlapResult {
  const mult: Record<string, number> = {}, pairs: Record<string, { with: GroupId; rho: number }[]> = {};
  const lo = Math.max(0, end - window + 1);
  for (const g of model) { mult[g.id] = 1; pairs[g.id] = []; }
  for (let a = 0; a < model.length; a++) {
    for (let b = a + 1; b < model.length; b++) {
      const [x, y] = finitePairs(scores[model[a].id].slice(lo, end + 1), scores[model[b].id].slice(lo, end + 1));
      if (x.length < MIN_OBS) continue;
      const rho = pearson(x, y);
      if (!isNum(rho) || rho <= 0.5) continue;
      pairs[model[a].id].push({ with: model[b].id, rho: round(rho, 2) });
      pairs[model[b].id].push({ with: model[a].id, rho: round(rho, 2) });
    }
  }
  for (const g of model) {
    const pen = pairs[g.id].reduce((s, p) => s + (p.rho - 0.5) * 2, 0);
    mult[g.id] = 1 / (1 + pen);
  }
  return { mult, pairs };
}

export function effectiveWeights(model: GroupDef[], mult: Record<string, number>, base?: Record<string, number>): Record<string, number> {
  const raw: Record<string, number> = {};
  let tot = 0;
  for (const g of model) { raw[g.id] = (base?.[g.id] ?? g.weight) * (mult[g.id] ?? 1); tot += raw[g.id]; }
  for (const k of Object.keys(raw)) raw[k] = tot ? (raw[k] / tot) * 100 : 0;
  return raw;
}

/** Composite −100..100 at one row given group scores, coverages and effective weights. */
export function compositeAt(model: GroupDef[], scores: Record<string, Num[]>, cov: Record<string, number[]>, eff: Record<string, number>, i: number): number | null {
  let num = 0, den = 0;
  for (const g of model) {
    const s = scores[g.id][i];
    const c = cov[g.id][i];
    if (!isNum(s) || !c) continue;
    num += eff[g.id] * c * s;
    den += eff[g.id] * c;
  }
  return den > 0 ? (100 * num) / den : null;
}

/** Full composite history with the overlap discount re-estimated monthly from past data only. */
export function compositeSeries(model: GroupDef[], gs: Record<string, GroupSeries>, n: number, base?: Record<string, number>, from = 0): Num[] {
  const scores: Record<string, Num[]> = {}, cov: Record<string, number[]> = {};
  for (const g of model) { scores[g.id] = gs[g.id].score; cov[g.id] = gs[g.id].coverage; }
  const out: Num[] = new Array(n).fill(null);
  let eff = effectiveWeights(model, {}, base);
  for (let i = from; i < n; i++) {
    if ((i - from) % 21 === 0) eff = effectiveWeights(model, overlapDiscount(model, scores, i).mult, base);
    out[i] = compositeAt(model, scores, cov, eff, i);
  }
  return out;
}

export function dailyReturns(px: Num[]): Num[] {
  return px.map((v, i) => (i > 0 && isNum(v) && isNum(px[i - 1]) && (px[i - 1] as number) > 0 && v > 0 ? Math.log(v / (px[i - 1] as number)) : null));
}

export interface AssessOptions {
  fresh: Record<string, boolean>;
  describe: (id: string, h: number) => string;
  priceId: string;          // gld / slv for returns
}

export const HIGH_CONF = 70;
/** Price confirmation (0..1) at or below which confidence cannot be High. */
export const CONFIRM_CAP_BELOW = 0.3;
const confLabel = (c: number): Composite['confLabel'] => (c >= HIGH_CONF ? 'High' : c >= 45 ? 'Medium' : 'Low');

export function assessHorizon(ds: Dataset, metal: Metal, horizon: HorizonId, opts: AssessOptions): Composite {
  const model = MODELS[metal];
  const h = HORIZONS.find((x) => x.id === horizon)!.h;
  const n = ds.dates.length;
  const end = n - 1;
  const gs: Record<string, GroupSeries> = {}, scores: Record<string, Num[]> = {}, impulse: Record<string, Num[]> = {};
  for (const g of model) {
    gs[g.id] = groupSeries(ds, g, h);
    scores[g.id] = gs[g.id].score;
    impulse[g.id] = groupSeries(ds, g, 1).score;
  }
  const ov = overlapDiscount(model, scores, end);
  const eff = effectiveWeights(model, ov.mult);
  const rets = dailyReturns(ds.cols[opts.priceId] ?? []);

  // liquidity stress: volatility spike with the metal falling → haven logic unreliable short term
  const vixZ = zChangeSeries(ds.cols.vix ?? [], 5, 'log')[end];
  const vixLvl = ds.cols.vix?.[end];
  const metalZ = zChangeSeries(ds.cols[opts.priceId] ?? [], h, 'log')[end];
  const liquidityStress = isNum(vixLvl) && vixLvl > 30 && isNum(vixZ) && vixZ > 2 && isNum(metalZ) && metalZ < 0;

  const groups: GroupResult[] = model.map((g) => {
    const totalW = g.members.reduce((s, m) => s + m.w, 0);
    let score = gs[g.id].score[end];
    if (liquidityStress && (g.id === 'risk' || g.id === 'riskAppetite')) score = isNum(score) ? 0 : score;
    const lo = Math.max(1, end - 59);
    const [a, b] = finitePairs(impulse[g.id].slice(lo, end + 1), rets.slice(lo, end + 1));
    const corr = a.length >= 30 ? pearson(a, b) : NaN;
    const state: GroupResult['regime']['state'] = !isNum(corr) ? 'unknown' : corr >= 0.15 ? 'holding' : corr <= -0.1 ? 'inverted' : 'weak';
    const members: MemberResult[] = g.members.map((m) => {
      const z = gs[g.id].memberZ[m.id][end];
      const s = isNum(z) ? clamp(z / 2, -1, 1) * m.dir : null;
      return { id: m.id, w: m.w / totalW, dir: m.dir, transform: m.transform, z: isNum(z) ? round(z, 2) : null, s: s === null ? null : round(s, 3), signal: toSignal(s), contrib: 0, fresh: opts.fresh[m.id] ?? false };
    });
    return {
      id: g.id, name: g.name, baseWeight: g.weight, effWeight: round(eff[g.id], 1), overlap: ov.pairs[g.id],
      score: isNum(score) ? round(score, 3) : null, signal: toSignal(isNum(score) ? score : null),
      coverage: round(gs[g.id].coverage[end], 2), regime: { corr: isNum(corr) ? round(corr, 2) : null, state }, members,
    };
  });

  // composite and per-member contributions (contributions sum to the score)
  let den = 0;
  for (const g of groups) if (isNum(g.score) && g.coverage > 0) den += eff[g.id] * g.coverage;
  let score = 0;
  for (const g of groups) {
    if (!isNum(g.score) || g.coverage <= 0 || den <= 0) continue;
    const gw = (eff[g.id] * g.coverage) / den;
    score += 100 * gw * g.score;
    const avail = g.members.filter((m) => m.s !== null).reduce((s, m) => s + m.w, 0);
    for (const m of g.members) if (m.s !== null && avail > 0) m.contrib = round(100 * gw * (m.w / avail) * m.s, 1);
  }
  score = round(clamp(score, -100, 100), 1);
  const bias = scoreToBias(score);
  const abs = Math.abs(score);
  const strength: Composite['strength'] = abs >= 50 ? 'strong' : abs >= BIAS_THRESHOLD ? 'moderate' : 'weak';

  // confidence
  const totalBase = model.reduce((s, g) => s + g.weight, 0);
  const coverage = groups.reduce((s, g) => s + g.baseWeight * g.coverage, 0) / totalBase;
  const freshness = groups.reduce((s, g) => s + g.baseWeight * (g.members.reduce((t, m) => t + (m.fresh ? m.w : 0), 0)), 0) / totalBase;
  let agreement: number;
  const gross = groups.reduce((s, g) => s + (isNum(g.score) ? eff[g.id] * Math.abs(g.score) : 0), 0);
  if (bias === 'neutral') {
    const wsum = groups.reduce((s, g) => s + (isNum(g.score) ? eff[g.id] : 0), 0);
    agreement = wsum ? 1 - gross / wsum : 0.5;
  } else {
    const sign = Math.sign(score);
    const aligned = groups.reduce((s, g) => s + (isNum(g.score) && Math.sign(g.score) === sign ? eff[g.id] * Math.abs(g.score) : 0), 0);
    agreement = gross ? aligned / gross : 0.5;
  }
  const regW = groups.reduce((s, g) => s + (g.regime.state === 'unknown' ? 0 : eff[g.id]), 0);
  const regime = regW ? groups.reduce((s, g) => s + eff[g.id] * (g.regime.state === 'holding' ? 1 : g.regime.state === 'weak' ? 0.5 : g.regime.state === 'inverted' ? 0 : 0), 0) / regW : 0.5;
  const mz = isNum(metalZ) ? metalZ : 0;
  const confirmation = bias === 'bullish' ? clamp(0.5 + mz / 2, 0, 1) : bias === 'bearish' ? clamp(0.5 - mz / 2, 0, 1) : clamp(1 - Math.abs(mz) / 2, 0, 1);
  let confidence = 100 * (0.3 * agreement + 0.2 * coverage + 0.1 * freshness + 0.2 * regime + 0.2 * confirmation);
  const confReasons: string[] = [];
  if (agreement >= 0.75) confReasons.push(bias === 'neutral' ? 'Factor groups are mostly quiet' : 'Most factor groups point the same way');
  else if (agreement < 0.5) confReasons.push('Factor groups disagree');
  if (coverage < 0.9) confReasons.push('Some inputs are missing');
  if (freshness < 0.8) confReasons.push('Some inputs are not up to date');
  if (regime < 0.4) confReasons.push('Recent correlations do not match the usual relationships');
  else if (regime >= 0.7) confReasons.push('Usual relationships are holding');
  if (confirmation >= 0.7 && bias !== 'neutral') confReasons.push(`${metal === 'gold' ? 'Gold' : 'Silver'} price action confirms`);
  if (confirmation <= 0.3 && bias !== 'neutral') confReasons.push(`${metal === 'gold' ? 'Gold' : 'Silver'} price action does not confirm`);
  if (liquidityStress) { confidence -= 15; confReasons.push('Volatility spike: forced selling can override haven demand'); }
  // High confidence needs the price to be at least not fighting the call: when it moves clearly against a directional
  // read, cap confidence just below High however well the factors agree
  if (bias !== 'neutral' && confirmation <= CONFIRM_CAP_BELOW && confidence >= HIGH_CONF) {
    confidence = HIGH_CONF - 1;
    confReasons.push('Capped below High while price action does not confirm');
  }
  confidence = round(clamp(confidence, 0, 100), 0);

  // evidence counts and drivers
  const counts = { bullish: 0, bearish: 0, neutral: 0, unknown: 0 };
  const all: Driver[] = [];
  for (const g of groups) for (const m of g.members) {
    counts[m.signal]++;
    if (m.s !== null && Math.abs(m.contrib) >= 0.5) all.push({ id: m.id, name: IND[m.id]?.name ?? m.id, group: g.name, contrib: m.contrib, text: opts.describe(m.id, h) });
  }
  all.sort((p, q) => Math.abs(q.contrib) - Math.abs(p.contrib));
  const supportSign = bias === 'bearish' ? -1 : 1;
  const supportive = all.filter((d) => Math.sign(d.contrib) === supportSign).slice(0, 4);
  const opposing = all.filter((d) => Math.sign(d.contrib) === -supportSign).slice(0, 4);

  return {
    horizon, score, bias, outlook: outlookOf(score), strength, confidence, confLabel: confLabel(confidence),
    confParts: { agreement: round(agreement, 2), coverage: round(coverage, 2), freshness: round(freshness, 2), regime: round(regime, 2), confirmation: round(confirmation, 2) },
    confReasons, groups, counts, supportive, opposing, liquidityStress,
  };
}

export function assess(ds: Dataset, metal: Metal, opts: AssessOptions, price: number | null, d1Pct: number | null): Assessment {
  return {
    metal, price, d1Pct,
    horizons: { short: assessHorizon(ds, metal, 'short', opts), medium: assessHorizon(ds, metal, 'medium', opts) },
  };
}
