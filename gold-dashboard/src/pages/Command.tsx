import { useMemo } from 'react';
import { useData } from '../data';
import { fmt, fmtSigned } from '../format';
import { Card, Delta, Num, Pill, Tile } from '../components/ui';
import { barsToCandles, TimeChart, type SeriesSpec } from '../components/charts';
import { BiasCard, EventCard, memberSignals, NarrativeCard, News, TechCard, WhyCard } from '../components/widgets';
import { ReleaseBrief } from './Releases';
import { ComingUp } from '../components/schedule';
import { ScorecardCard } from '../components/scorecard';
import { isNum } from '../../shared/util.ts';

const CORE = ['dxy', 'us10y', 'us2y', 'real10', 'be10', 'spx', 'vix'];
const CORE_LABEL: Record<string, string> = { real10: 'Real 10Y (TIPS)', be10: 'Breakeven 10Y', us2y: 'US 2Y', us10y: 'US 10Y' };

export function CommandCentre() {
  const { live, charts, daily } = useData();
  const L = live!;
  const g = L.indicators.gold, s = L.indicators.silver;
  const sig = memberSignals(L.gold.horizons.short);
  const sigSilver = L.silver.horizons.short;

  const intraday = useMemo<SeriesSpec[]>(() => {
    const bars = charts?.gold.m15 ?? [];
    const c = barsToCandles(bars.slice(-200));
    return [{ id: 'g', name: 'Gold futures, 15 min', kind: 'area', color: 'var(--gold-line)', data: c.map((x) => ({ time: x.time, value: x.close })), fmt: (v) => fmt(v, 1) }];
  }, [charts]);

  return (
    <>
      <div className="grid">
        <Card className="c5 hero-card" title="Gold" sub={L.marketOpen ? 'Spot, live' : 'Spot · market closed'}>
          <div className="hero-wrap" style={{ ['--heat' as string]: Math.min(Math.abs(g?.d1 ?? 0) / 2, 1) }}>
            <Num className="hero" value={g?.value} format={(v) => fmt(v, 2)} />
            <div className="hero-meta">
              <Delta v={g?.d1} text={`${fmtSigned(g?.d1, 2, '%')}  ${isNum(g?.value) && isNum(g?.prev) ? fmtSigned(g!.value! - g!.prev!, 2) : ''}`} semantic />
              <span className="small muted num">5d {fmtSigned(g?.d5, 2, '%')} · 20d {fmtSigned(g?.d20, 2, '%')}</span>
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            {intraday[0].data.length > 5 ? <TimeChart series={intraday} height={300} intraday fitKey="cc" /> : <div style={{ height: 300 }} />}
          </div>
          <div className="row between" style={{ marginTop: 10, flexWrap: 'wrap', gap: 14 }}>
            <span className="stack" style={{ gap: 0 }}>
              <span className="label">Silver</span>
              <span className="row" style={{ gap: 8 }}><Num className="b" value={s?.value} format={(v) => fmt(v, 2)} /><Delta v={s?.d1} text={fmtSigned(s?.d1, 2, '%')} semantic /></span>
            </span>
            <span className="stack" style={{ gap: 0 }}>
              <span className="label">Gold/Silver ratio</span>
              <b className="num">{fmt(L.indicators.gsr?.value, 1)}</b>
            </span>
            <span className="stack" style={{ gap: 0 }}>
              <span className="label">Silver outlook</span>
              <span className="row" style={{ gap: 8 }}><Pill signal={sigSilver.bias} lean={sigSilver.outlook.lean}>{sigSilver.outlook.label}</Pill><span className="small muted num">{fmtSigned(sigSilver.score, 0)}</span></span>
            </span>
          </div>
        </Card>
        <div className="c4"><BiasCard metal="gold" live={L} /></div>
        <div className="c3 stack">
          <TechCard t={L.technical.gold} />
          <EventCard live={L} />
        </div>
      </div>

      <div style={{ marginTop: 14 }}><ComingUp /></div>
      <div style={{ marginTop: 14 }}><ScorecardCard metal="gold" /></div>

      <h2 className="section-title">The seven core indicators</h2>
      <div className="tiles seven">
        {CORE.map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id]} dates={daily?.dates} label={CORE_LABEL[id]} />)}
      </div>

      <div className="grid" style={{ marginTop: 14 }}>
        <div className="c7 stack">
          <WhyCard live={L} />
          <NarrativeCard live={L} metal="gold" />
        </div>
        <div className="c5 stack">
          <ReleaseBrief />
          <News items={L.news} limit={10} />
        </div>
      </div>
    </>
  );
}
