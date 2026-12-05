import { useMemo, useState } from 'react';
import { useData, usePref } from '../data';
import { cap, fmt, fmtSigned, localDateTime } from '../format';
import { Card, Empty, Pill, Seg } from '../components/ui';
import { seriesPts, TimeChart, type Pt, type SeriesSpec } from '../components/charts';
import { horizonOptions, metalOptions } from '../components/widgets';
import { computeStats, rescore } from '../../shared/backtest.ts';
import { IND, MODELS, type HorizonId, type Metal } from '../../shared/registry.ts';
import { isNum } from '../../shared/util.ts';
import type { BacktestStats, Snapshot } from '../../shared/types.ts';

const pct = (v: number | null | undefined, d = 0) => (isNum(v) ? `${(v * 100).toFixed(d)}%` : '—');
const REGIME_IDS = ['real10', 'dxy', 'us2y', 'be10', 'spx', 'oil'];

function StatTiles({ s }: { s: BacktestStats }) {
  return (
    <div className="tiles five">
      <div className="tile"><span className="t-name wrap">Rank correlation with next move</span><span className="t-val num">{fmtSigned(s.ic, 3)}</span><span className="t-stale">Above 0 means higher scores came before better returns ({s.n} days)</span></div>
      <div className="tile"><span className="t-name wrap">Bullish calls followed by a gain</span><span className="t-val num">{pct(s.hitBull)}</span><span className="t-stale">{s.nBull} calls · all days {pct(s.baseUp)}</span></div>
      <div className="tile"><span className="t-name wrap">Bearish calls followed by a loss</span><span className="t-val num">{pct(s.hitBear)}</span><span className="t-stale">{s.nBear} calls · all days {pct(isNum(s.baseUp) ? 1 - s.baseUp : null)}</span></div>
      <div className="tile"><span className="t-name wrap">Average move after a call</span><span className="t-val num" style={{ fontSize: 16 }}>{fmtSigned(s.avgBull, 2, '%')} <span className="faint">/</span> {fmtSigned(s.avgBear, 2, '%')}</span><span className="t-stale">after bullish / bearish · neutral {fmtSigned(s.avgNeutral, 2, '%')}</span></div>
      <div className="tile"><span className="t-name wrap">Misses</span><span className="t-val num" style={{ fontSize: 16 }}>{s.falsePos} · {s.falseNeg} · {s.missed}</span><span className="t-stale">bullish then fell · bearish then rose · neutral before a big move</span></div>
    </div>
  );
}

export function History() {
  const { daily, history, live } = useData();
  const [metal, setMetal] = usePref<Metal>('metal', 'gold');
  const [hz, setHz] = usePref<HorizonId>('hz', 'short');
  const bt = daily?.backtest[metal];
  const model = MODELS[metal];
  const [weights, setWeights] = useState<Record<string, number> | null>(null);
  const w = weights && Object.keys(weights).every((k) => model.some((g) => g.id === k)) ? weights : Object.fromEntries(model.map((g) => [g.id, g.weight]));
  const custom = weights !== null && model.some((g) => w[g.id] !== g.weight);

  const priceChart = useMemo<SeriesSpec[]>(() => bt ? [{ id: 'p', name: metal === 'gold' ? 'Gold (GLD)' : 'Silver (SLV)', kind: 'line', color: 'var(--gold-line)', data: seriesPts(bt.dates, bt.price), fmt: (v) => fmt(v, 2) }] : [], [bt, metal]);

  const customScore = useMemo(() => (bt && custom ? rescore(metal, bt.groups[hz], w) : null), [bt, custom, metal, hz, w]);
  const customStats = useMemo(() => (bt && customScore ? computeStats(customScore, bt.fwd[hz], bt.groups[hz]) : null), [bt, customScore, hz]);

  const scoreChart = useMemo<SeriesSpec[]>(() => {
    if (!bt) return [];
    const out: SeriesSpec[] = [{ id: 's', name: custom ? 'Model score' : 'Score', kind: custom ? 'line' : 'baseline', color: 'var(--s1)', data: seriesPts(bt.dates, bt.score[hz]), fmt: (v) => fmtSigned(v, 0) }];
    if (customScore) out.push({ id: 'c', name: 'Your weights', kind: 'line', color: 'var(--s2)', data: seriesPts(bt.dates, customScore), fmt: (v) => fmtSigned(v, 0) });
    return out;
  }, [bt, hz, custom, customScore]);

  const regime = useMemo(() => {
    if (!daily) return [];
    return REGIME_IDS.filter((id) => daily.regime.corr[id]).map((id) => ({
      id, name: IND[id]?.short ?? id,
      series: [{ id, name: `${IND[id]?.short ?? id} vs gold`, kind: 'line', color: 'var(--s1)', data: seriesPts(daily.regime.dates, daily.regime.corr[id]), fmt: (v: number) => fmtSigned(v, 2) }] as SeriesSpec[],
      last: [...daily.regime.corr[id]].reverse().find(isNum) ?? null,
    }));
  }, [daily]);

  const snaps: Snapshot[] = history?.snapshots ?? [];
  const snapCharts = useMemo<{ px: SeriesSpec[]; sc: SeriesSpec[] }>(() => {
    const toT = (t: string) => Math.floor(Date.parse(t) / 1000 - new Date(t).getTimezoneOffset() * 60);
    const px: Pt[] = [], sc: Pt[] = [];
    for (const s of snaps) {
      const p = metal === 'gold' ? s.gp : s.sp, v = metal === 'gold' ? s.gs : s.ss;
      if (isNum(p)) px.push({ time: toT(s.t) as never, value: p });
      if (isNum(v)) sc.push({ time: toT(s.t) as never, value: v });
    }
    return {
      px: [{ id: 'p', name: metal === 'gold' ? 'Gold' : 'Silver', kind: 'line', color: 'var(--s1)', data: px, fmt: (v) => fmt(v, 2) }],
      sc: [{ id: 's', name: 'Short-term score', kind: 'baseline', data: sc, fmt: (v) => fmtSigned(v, 0) }],
    };
  }, [snaps, metal]);

  if (!bt) return <div className="loading">Loading history…</div>;
  const s = bt.stats[hz];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Historical Analysis</h1>
          <p>How the model's calls have played out over the past four years. {daily?.backtest.note}</p>
        </div>
        <div className="controls">
          <Seg value={metal} onChange={setMetal} options={metalOptions} label="Metal" />
          <Seg value={hz} onChange={setHz} options={horizonOptions} label="Horizon" />
        </div>
      </div>

      <StatTiles s={s} />

      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c8" title="Price and model score" sub={`${bt.dates[0]} to ${bt.dates[bt.dates.length - 1]}`}>
          <TimeChart series={priceChart} height={200} fitKey={`${metal}`} />
          <div style={{ height: 8 }} />
          <TimeChart series={scoreChart} height={180} zeroLine fitKey={`${metal}-${hz}-${custom}`} />
        </Card>
        <Card className="c4" title="Weight lab" sub="Try your own weights on the same history" right={custom ? <button className="link-btn" onClick={() => setWeights(null)}>Reset</button> : null}>
          <div className="stack" style={{ gap: 10 }}>
            {model.map((g) => (
              <label className="slider" key={g.id}>
                <span>{g.name}</span>
                <input type="range" min={0} max={50} step={1} value={w[g.id]} onChange={(e) => setWeights({ ...w, [g.id]: Number(e.target.value) })} />
                <span className="num r">{w[g.id]}</span>
              </label>
            ))}
          </div>
          <hr />
          <table className="small">
            <thead><tr><th /><th className="r">Model</th><th className="r">Yours</th></tr></thead>
            <tbody>
              <tr><td>Rank correlation</td><td className="r">{fmtSigned(s.ic, 3)}</td><td className="r">{customStats ? fmtSigned(customStats.ic, 3) : '—'}</td></tr>
              <tr><td>Bullish hit rate</td><td className="r">{pct(s.hitBull)}</td><td className="r">{customStats ? pct(customStats.hitBull) : '—'}</td></tr>
              <tr><td>Bearish hit rate</td><td className="r">{pct(s.hitBear)}</td><td className="r">{customStats ? pct(customStats.hitBear) : '—'}</td></tr>
              <tr><td>Calls (bull / bear)</td><td className="r">{s.nBull} / {s.nBear}</td><td className="r">{customStats ? `${customStats.nBull} / ${customStats.nBear}` : '—'}</td></tr>
            </tbody>
          </table>
          <p className="explain" style={{ marginTop: 10 }}>Weights are relative; the overlap adjustment still applies. A better past fit is no promise of future accuracy.</p>
        </Card>
      </div>

      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c4" title="Which groups have led" sub="Rank correlation of each group's reading with the next move">
          <table className="small">
            <tbody>
              {model.map((g) => {
                const v = s.groupIC[g.id];
                return (
                  <tr key={g.id}>
                    <td>{g.name}</td>
                    <td style={{ width: '45%' }}><div className="dbar"><div className="axis" />{isNum(v) && v !== 0 && <div className={`fill ${v > 0 ? 'pos' : 'neg'}`} style={{ width: `${Math.min(50, Math.abs(v) / 0.25 * 50)}%` }} />}</div></td>
                    <td className="r">{fmtSigned(v, 3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <div className="c8">
          <Card title="Are the usual relationships holding?" sub="Rolling 120-day correlation of each driver's weekly change with gold's weekly return">
            <div className="grid" style={{ gap: 10 }}>
              {regime.map((r) => (
                <div className="c4" key={r.id}>
                  <div className="row between small"><span className="muted">{r.name}</span><span className="num">{fmtSigned(r.last, 2)}</span></div>
                  <TimeChart series={r.series} height={110} zeroLine compact />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <h2 className="section-title">Saved readings</h2>
      <div className="grid">
        <Card className="c8" title="Live readings over time" sub="A reading is saved every 30 minutes">
          {snaps.length > 2 ? (
            <>
              <TimeChart series={snapCharts.px} height={160} intraday fitKey={`snap-${metal}`} />
              <div style={{ height: 8 }} />
              <TimeChart series={snapCharts.sc} height={140} intraday zeroLine fitKey={`snapsc-${metal}`} />
            </>
          ) : <Empty>The first readings were saved recently; this chart fills in over the coming days.</Empty>}
        </Card>
        <Card className="c4 pad-0" title="">
          <div className="tbl-wrap" style={{ maxHeight: 360, overflowY: 'auto', padding: '4px 8px' }}>
            <table className="small">
              <thead><tr><th>Saved</th><th className="r">Price</th><th className="r">Score</th><th>Bias</th></tr></thead>
              <tbody>
                {[...snaps].reverse().slice(0, 60).map((x) => {
                  const b = metal === 'gold' ? x.gb : x.sb;
                  return (
                    <tr key={x.t}>
                      <td className="nowrap">{localDateTime(x.t)}</td>
                      <td className="r">{fmt(metal === 'gold' ? x.gp : x.sp, 2)}</td>
                      <td className="r">{fmtSigned(metal === 'gold' ? x.gs : x.ss, 0)}</td>
                      <td><Pill signal={b}>{cap(b)}</Pill></td>
                    </tr>
                  );
                })}
                {!snaps.length && <tr><td colSpan={4}><Empty /></td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      {live && <p className="small faint" style={{ marginTop: 14 }}>Backtest covers {bt.dates.length} trading days; the score uses the same weights and overlap adjustment as the live model.</p>}
    </>
  );
}
