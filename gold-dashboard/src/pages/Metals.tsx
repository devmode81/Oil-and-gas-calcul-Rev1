import { useMemo } from 'react';
import { useData, usePref } from '../data';
import { fmt, fmtSigned } from '../format';
import { Card, Delta, Empty, Pill, Seg, Tile } from '../components/ui';
import { barsToCandles, TimeChart, type Pt, type SeriesSpec } from '../components/charts';
import { BiasCard, metalOptions, memberSignals, NarrativeCard, TechCard } from '../components/widgets';
import { resampleHours } from '../../shared/technical.ts';
import { ema, isNum, sma } from '../../shared/util.ts';
import { ScorecardCard, SeasonalityCard } from '../components/scorecard';
import type { Metal } from '../../shared/registry.ts';
import type { Signal, TechFrame } from '../../shared/types.ts';

type TF = 'm15' | 'h1' | 'h4' | 'd1';
const TILES: Record<Metal, string[]> = {
  gold: ['gld', 'gc', 'gdx', 'gvz', 'gsr', 'cftcGold'],
  silver: ['slv', 'si', 'gsr', 'copper', 'tan', 'cftcSilver'],
};
const stSig = (s: TechFrame['state']): Signal => (s === 'up' ? 'bullish' : s === 'down' ? 'bearish' : s === 'range' ? 'neutral' : 'unknown');

export function Metals() {
  const { live, charts, daily } = useData();
  const L = live!;
  const [metal, setMetal] = usePref<Metal>('metal', 'gold');
  const [tf, setTf] = usePref<TF>('tf', 'h1');
  const dp = metal === 'gold' ? 1 : 3;

  const series = useMemo<SeriesSpec[]>(() => {
    const src = charts?.[metal];
    if (!src) return [];
    const bars = tf === 'h4' ? resampleHours(src.h1, 4) : src[tf];
    const candles = barsToCandles(bars, tf === 'd1');
    const closes = candles.map((c) => c.close);
    const line = (p: number, simple = false): Pt[] => {
      if (closes.length < p) return [];
      const e = simple ? sma(closes, p) : ema(closes, p);
      return candles.map((c, i) => ({ time: c.time, value: e[i] })).filter((x, i): x is Pt => i >= p - 1 && isNum(x.value));
    };
    const f = (v: number) => fmt(v, dp);
    return [
      { id: 'px', name: metal === 'gold' ? 'Gold futures' : 'Silver futures', kind: 'candles', data: candles, fmt: f },
      { id: 'e20', name: 'EMA 20', kind: 'line', color: 'var(--s1)', width: 1, data: line(20), fmt: f },
      { id: 'e50', name: 'EMA 50', kind: 'line', color: 'var(--s2)', width: 1, data: line(50), fmt: f },
      { id: 'm200', name: 'MA 200', kind: 'line', color: 'var(--s3)', width: 1, data: line(200, true), fmt: f },
    ];
  }, [charts, metal, tf, dp]);

  const r = L.indicators[metal];
  const t = L.technical[metal];
  const sig = { ...memberSignals(L.silver.horizons.short), ...(metal === 'gold' ? memberSignals(L.gold.horizons.short) : {}) };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Gold & Silver</h1>
          <p>Price structure and momentum by timeframe, alongside each metal's own macro model.</p>
        </div>
        <div className="controls">
          <Seg value={metal} onChange={setMetal} options={metalOptions} label="Metal" />
          <Seg value={tf} onChange={setTf} label="Timeframe" options={[{ v: 'm15', l: '15m' }, { v: 'h1', l: '1H' }, { v: 'h4', l: '4H' }, { v: 'd1', l: 'Daily' }]} />
        </div>
      </div>

      <div className="grid">
        <Card className="c8" title={metal === 'gold' ? 'Gold' : 'Silver'} right={
          <span className="row" style={{ gap: 10 }}>
            <b className="mid num">{fmt(r?.value, metal === 'gold' ? 2 : 3)}</b>
            <Delta v={r?.d1} text={fmtSigned(r?.d1, 2, '%')} semantic />
          </span>
        }>
          {series.length && series[0].data.length ? <TimeChart series={series} height={420} intraday={tf !== 'd1'} fitKey={`${metal}-${tf}`} /> : <Empty />}
        </Card>
        <div className="c4 stack">
          <TechCard t={t} name={metal === 'gold' ? 'Gold' : 'Silver'} />
          <Card title="Timeframes" className="pad-0">
            <div className="tbl-wrap" style={{ padding: '0 8px 6px' }}>
              <table className="small">
                <thead><tr><th>TF</th><th>Trend</th><th className="r">RSI</th><th className="r">vs EMA 50</th><th className="r">vs MA 200</th><th className="r">MACD</th></tr></thead>
                <tbody>
                  {t.frames.map((f) => (
                    <tr key={f.tf}>
                      <td><b>{f.tf}</b></td>
                      <td><Pill signal={stSig(f.state)}>{f.state === 'unknown' ? '—' : f.state}</Pill></td>
                      <td className="r">{isNum(f.rsi) ? f.rsi.toFixed(0) : '—'}</td>
                      <td className="r">{isNum(f.close) && isNum(f.ema50) ? fmtSigned((f.close / f.ema50 - 1) * 100, 1, '%') : '—'}</td>
                      <td className="r">{isNum(f.close) && isNum(f.ma200) ? fmtSigned((f.close / f.ma200 - 1) * 100, 1, '%') : '—'}</td>
                      <td className="r">{isNum(f.macdHist) ? (f.macdHist > 0 ? 'positive' : 'negative') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>

      <div className="section-title">Related markets</div>
      <div className="tiles">{TILES[metal].map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id]} dates={daily?.dates} />)}</div>

      <div className="grid" style={{ marginTop: 16 }}>
        <div className="c12"><ScorecardCard metal={metal} /></div>
        <div className="c12"><SeasonalityCard s={daily?.seasonality?.[metal]} metal={metal} /></div>
        <div className="c5"><BiasCard metal={metal} live={L} /></div>
        <div className="c7"><NarrativeCard live={L} metal={metal} /></div>
      </div>
    </>
  );
}
