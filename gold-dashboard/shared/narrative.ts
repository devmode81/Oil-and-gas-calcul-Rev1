// Fills the brief's "Why is Gold moving?" template from engine results, using qualified language.
import { FEEDERS, HORIZONS, IND, type Metal } from './registry.ts';
import { isNum, round } from './util.ts';
import { zChangeSeries, zLevelSeries } from './engine.ts';
import { makeDescriber } from './readings.ts';
import type { Assessment, Dataset, EventRisk, IndicatorReading, Narrative, PrevReading, TechSummary } from './types.ts';

const signed = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

function typicalMove(ds: Dataset, id: string, h: number): number | null {
  const a = ds.cols[id];
  if (!a) return null;
  const z = zChangeSeries(a, h, IND[id]?.chg ?? 'abs');
  // recover the scale: |change| / |z| on the last row with both
  for (let i = a.length - 1; i > h; i--) {
    const x0 = a[i - h], x1 = a[i], zz = z[i];
    if (isNum(x0) && isNum(x1) && isNum(zz) && Math.abs(zz) > 0.05) {
      const ch = IND[id]?.chg === 'log' ? Math.log(x1 / x0) : x1 - x0;
      return Math.abs(ch / zz);
    }
  }
  return null;
}

export function buildNarrative(
  metal: Metal, a: Assessment, ds: Dataset, readings: Record<string, IndicatorReading>,
  tech: TechSummary, ev: EventRisk, prev: PrevReading | null, release: string | null = null,
): Narrative {
  const name = metal === 'gold' ? 'Gold' : 'Silver';
  const c = a.horizons.short;
  const m = a.horizons.medium;
  const hs = HORIZONS[0], hm = HORIZONS[1];
  const leaning = c.groups.filter((g) => g.signal === c.bias).length;
  const headline = `${name}: ${c.outlook.label} (${signed(c.score)}), ${c.confLabel.toLowerCase()} confidence`;
  const basis = metal === 'gold' ? 'the seven core indicators' : 'the core rates, dollar and risk indicators plus silver\'s industrial and positioning factors';

  const assessment = c.bias === 'neutral'
    ? c.outlook.lean
      ? `The ${hs.label.toLowerCase()} outlook from ${basis} is neutral with a ${c.outlook.lean} lean: the balance tilts ${c.outlook.lean === 'bullish' ? 'up' : 'down'}, but not enough to call a bias.`
      : `The ${hs.label.toLowerCase()} outlook from ${basis} is neutral: no factor dominates, so the model does not force a bias.`
    : `The ${hs.label.toLowerCase()} outlook from ${basis} is ${c.strength} ${c.bias}: ${leaning} of ${c.groups.length} factor groups lean ${c.bias}.`;

  const confidence = `${c.confLabel} (${c.confidence}/100)${c.confReasons.length ? `: ${c.confReasons.join('; ')}.` : '.'}`;
  const horizon = `${hs.label} (${hs.span}). ${hm.label} (${hm.span}) reads ${m.outlook.label.toLowerCase()} (${signed(m.score)}).`;

  const supportive = c.supportive.map((d) => `${d.text} (${d.group})`);
  const opposing = c.opposing.map((d) => `${d.text} (${d.group})`);

  let changed = 'No earlier reading to compare yet.';
  if (prev) {
    const ps = metal === 'gold' ? prev.goldScore : prev.silverScore;
    const pb = metal === 'gold' ? prev.goldBias : prev.silverBias;
    if (isNum(ps) && pb) {
      const diff = round(c.score - ps, 0);
      const when = new Date(prev.at).toUTCString().slice(5, 22);
      changed = Math.abs(diff) < 5
        ? `Little change since ${when} UTC (score ${signed(ps)} → ${signed(c.score)}).`
        : `Score ${diff > 0 ? 'rose' : 'fell'} from ${signed(ps)} to ${signed(c.score)} since ${when} UTC${pb !== c.bias ? `; bias moved from ${pb} to ${c.bias}` : ''}.`;
    }
  }

  const r = (id: string) => readings[id];
  const bp = (v: number | null | undefined) => (isNum(v) ? `${signed(v * 100)} bp` : 'n/a');
  const pc = (v: number | null | undefined) => (isNum(v) ? `${signed(v, 2)}%` : 'n/a');
  const mp = r(metal)?.d1;
  const confirmBits = [`DXY ${pc(r('dxy')?.d1)}`, `10Y ${bp(r('us10y')?.d1)}`, `real 10Y ${bp(r('real10')?.d1)}`, `${name} ${pc(mp)}`];
  const expected = (isNum(r('dxy')?.d1) ? -(r('dxy')!.d1 as number) : 0) + (isNum(r('real10')?.d1) ? -(r('real10')!.d1 as number) * 10 : 0);
  const agree = isNum(mp) && Math.abs(mp) > 0.1 && Math.abs(expected) > 0.05 ? (Math.sign(mp) === Math.sign(expected) ? 'consistent with' : 'at odds with') : null;
  const confirmation = `Today: ${confirmBits.join(', ')}.${agree ? ` The ${name.toLowerCase()} move is ${agree} the dollar and real-yield moves.` : ''} Technical trend: ${tech.state === 'up' ? 'up' : tech.state === 'down' ? 'down' : 'mixed'} (${tech.note.replace(/\.$/, '')}).`;

  const caveats: string[] = [];
  const stale = c.groups.flatMap((g) => g.members).filter((mm) => !mm.fresh).map((mm) => IND[mm.id]?.short ?? mm.id);
  if (stale.length) caveats.push(`Not fully up to date: ${[...new Set(stale)].join(', ')}.`);
  const missing = c.groups.flatMap((g) => g.members).filter((mm) => mm.s === null).map((mm) => IND[mm.id]?.short ?? mm.id);
  if (missing.length) caveats.push(`Missing today: ${[...new Set(missing)].join(', ')}.`);
  if (c.liquidityStress) caveats.push('Volatility spike: in liquidity stress gold can be sold to raise cash before haven buying arrives.');
  if (ev.level !== 'Low') caveats.push(`Event risk ${ev.level.toLowerCase()}: ${ev.reason}. Expect the picture to shift on the release.`);
  caveats.push('Fundamental bias is context, not an entry signal; execution follows your technical rules.');

  const inval: string[] = [];
  const realNow = r('real10')?.value, dxyNow = r('dxy')?.value;
  const realSig = typicalMove(ds, 'real10', hs.h), dxySig = typicalMove(ds, 'dxy', hs.h);
  const daily = tech.frames.find((f) => f.tf === 'D');
  if (c.bias === 'bullish' || (c.bias === 'neutral' && c.score >= 0)) {
    if (isNum(realNow) && isNum(realSig)) inval.push(`10Y real yield rising above ${(realNow + realSig).toFixed(2)}% (one typical weekly move higher).`);
    if (isNum(dxyNow) && isNum(dxySig)) inval.push(`Dollar index climbing above ${(dxyNow * Math.exp(dxySig)).toFixed(2)}.`);
    if (daily && isNum(daily.ema50)) inval.push(`A daily close below the 50-day EMA (${daily.ema50.toFixed(metal === 'gold' ? 0 : 2)}) would break the technical uptrend.`);
  }
  if (c.bias === 'bearish' || (c.bias === 'neutral' && c.score < 0)) {
    if (isNum(realNow) && isNum(realSig)) inval.push(`10Y real yield falling below ${(realNow - realSig).toFixed(2)}%.`);
    if (isNum(dxyNow) && isNum(dxySig)) inval.push(`Dollar index dropping below ${(dxyNow * Math.exp(-dxySig)).toFixed(2)}.`);
    if (daily && isNum(daily.ema50)) inval.push(`A daily close above the 50-day EMA (${daily.ema50.toFixed(metal === 'gold' ? 0 : 2)}) would challenge the bearish view.`);
  }
  if (metal === 'silver' && isNum(r('copper')?.value)) inval.push('A sharp reversal in copper and other industrial metals.');

  // what fed the core moves: feeders with an unusual move over the short horizon
  const describe = makeDescriber(ds);
  const end = ds.dates.length - 1;
  const fed: { z: number; txt: string }[] = [];
  for (const f of FEEDERS) {
    const a = ds.cols[f.id];
    if (!a) continue;
    const lvl = f.id === 'epu' || f.id === 'policy' || f.id === 'effr';
    const z = lvl ? zLevelSeries(a, 252, f.id === 'epu' ? 20 : 1)[end] : zChangeSeries(a, hs.h, IND[f.id]?.chg ?? 'abs')[end];
    if (!isNum(z) || Math.abs(z) < (lvl ? 1.25 : 1)) continue;
    const into = f.feeds.map((id) => IND[id]?.short ?? id).join(' and ');
    fed.push({ z: Math.abs(z), txt: `${describe(f.id, hs.h)}${into ? `: feeds ${into}` : ''}` });
  }
  const feeders = fed.sort((p, q) => q.z - p.z).slice(0, 3).map((x) => x.txt);

  return { headline, assessment, confidence, horizon, supportive, opposing, changed, confirmation, caveats, invalidation: inval, feeders, release };
}
