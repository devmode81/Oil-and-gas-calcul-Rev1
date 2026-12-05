import { useMemo, useState } from 'react';
import { useData, usePref } from '../data';
import { fmt, fmtSigned, localDay, periodLabel, until } from '../format';
import { Card, Empty, Seg, Tile } from '../components/ui';
import { Columns, LineMini, seriesPts, TimeChart, type SeriesSpec } from '../components/charts';
import { memberSignals } from '../components/widgets';
import { isNum } from '../../shared/util.ts';
import type { ReleaseView } from '../../shared/types.ts';

const RATES = ['real10', 'be10', 'fwd5y5y', 'us2y', 'us10y', 'curve', 'policy'];
const RISK = ['dxy', 'vix', 'move', 'credit', 'spx', 'hyg', 'ief'];
const LEVEL_UNITS = new Set(['%', 'm']);

type Range = '6m' | '1y' | '2y';
const RANGE_ROWS: Record<Range, number> = { '6m': 126, '1y': 252, '2y': 520 };

export function fmtRelease(r: Pick<ReleaseView, 'unit' | 'decimals'>, v: number | null | undefined): string {
  if (!isNum(v)) return '—';
  if (r.unit === 'k jobs') return `${fmtSigned(v, 0)}k`;
  if (r.unit === 'm') return `${fmt(v, r.decimals)}m`;
  if (r.unit.startsWith('%')) return `${fmt(v, r.decimals)}%`;
  return fmt(v, r.decimals);
}

const REPORT_OF: Record<string, string> = {
  nfp: 'jobs', unrate: 'jobs', ahe: 'jobs', lfpr: 'jobs', jolts: 'jolts', cpi: 'cpi', corecpi: 'cpi', ppi: 'ppi', pce: 'pce', corepce: 'pce', gdp: 'gdp',
};

const UNIT_TXT: Record<string, string> = {
  'k jobs': 'Monthly change in jobs', '%': 'Level', '% m/m': 'Month-on-month change', '% y/y': 'Year-on-year change',
  m: 'Millions of openings', '% q/q saar': 'Quarterly growth, annualised',
};

function ReleaseCard({ r }: { r: ReleaseView }) {
  const [table, setTable] = useState(false);
  const hist = r.history.slice(-24);
  const L = r.latest;
  return (
    <Card className="c4" title={r.name} sub={UNIT_TXT[r.unit] ?? r.unit}>
      <div className="rel">
        <div className="rel-top">
          <div>
            <div className="rel-val num">{fmtRelease(r, L?.value)}</div>
            <div className="small muted">{L ? periodLabel(L.period) : '—'}{L?.prelim ? ' · preliminary' : ''}</div>
          </div>
          <div style={{ textAlign: 'right' }} className="small">
            <div className="muted">Prior <span className="num">{fmtRelease(r, L?.prev)}</span></div>
            {r.surprise && (
              <div className="muted">Forecast <span className="num">{r.surprise.forecast}</span>
                {isNum(r.surprise.diff) && <span className="num"> · {r.surprise.diff > 0 ? 'above' : r.surprise.diff < 0 ? 'below' : 'in line'}</span>}
              </div>
            )}
          </div>
        </div>
        {table ? (
          <div className="tbl-wrap" style={{ maxHeight: 150, overflowY: 'auto' }}>
            <table className="small"><tbody>{[...hist].reverse().map((p) => <tr key={p.p}><td>{periodLabel(p.p)}</td><td className="r">{fmtRelease(r, p.v)}</td></tr>)}</tbody></table>
          </div>
        ) : (
          LEVEL_UNITS.has(r.unit)
            ? <LineMini points={hist} height={96} fmtV={(v) => fmtRelease(r, v)} label={periodLabel} />
            : <Columns points={hist} height={96} fmtV={(v) => fmtRelease(r, v)} label={periodLabel} />
        )}
        <div className="rel-meta">
          <span>{hist.length ? `${periodLabel(hist[0].p)} – ${periodLabel(hist[hist.length - 1].p)}` : ''}</span>
          <button className="link-btn" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button>
          {REPORT_OF[r.id] && <a className="link-btn" href={`#/releases/${REPORT_OF[r.id]}`}>Full report</a>}
          {r.next && <span>Next {localDay(r.next)} ({until(r.next)})</span>}
        </div>
        <p className="explain">{r.goldNote}</p>
      </div>
    </Card>
  );
}

export function Macro() {
  const { live, daily, macro } = useData();
  const L = live!;
  const sig = memberSignals(L.gold.horizons.short);
  const [range, setRange] = usePref<Range>('macroRange', '1y');

  const sliceN = RANGE_ROWS[range];
  const rateSeries = useMemo<SeriesSpec[]>(() => {
    if (!daily) return [];
    const d = daily.dates.slice(-sliceN);
    const s = (id: string) => (daily.series[id] ?? []).slice(-sliceN);
    const pct = (v: number) => `${v.toFixed(2)}%`;
    return [
      { id: 'real10', name: 'Real 10Y', kind: 'line', color: 'var(--s1)', data: seriesPts(d, s('real10')), fmt: pct },
      { id: 'be10', name: 'Breakeven 10Y', kind: 'line', color: 'var(--s2)', data: seriesPts(d, s('be10')), fmt: pct },
      { id: 'us10y', name: 'Nominal 10Y', kind: 'line', color: 'var(--s3)', data: seriesPts(d, s('us10y')), fmt: pct },
    ];
  }, [daily, sliceN]);

  const dxySeries = useMemo<SeriesSpec[]>(() => {
    if (!daily) return [];
    return [{ id: 'dxy', name: 'Dollar index', kind: 'line', color: '#9aa4af', data: seriesPts(daily.dates.slice(-sliceN), (daily.series.dxy ?? []).slice(-sliceN)), fmt: (v) => v.toFixed(2) }];
  }, [daily, sliceN]);

  const fedSeries = useMemo<SeriesSpec[]>(() => {
    if (!daily) return [];
    const d = daily.dates.slice(-sliceN);
    const pct = (v: number) => `${v.toFixed(2)}%`;
    return [
      { id: 'us2y', name: 'US 2Y', kind: 'line', color: 'var(--s1)', data: seriesPts(d, (daily.series.us2y ?? []).slice(-sliceN)), fmt: pct },
      { id: 'effr', name: 'Fed funds', kind: 'line', color: 'var(--s2)', data: seriesPts(d, (daily.series.effr ?? []).slice(-sliceN)), fmt: pct },
    ];
  }, [daily, sliceN]);

  const nextFomc = macro?.fomc.find((f) => Date.parse(f.end + 'T19:00:00Z') > Date.now());
  const policy = L.indicators.policy?.value;

  const groups: { title: string; ids: string[] }[] = [
    { title: 'Labour market', ids: ['nfp', 'unrate', 'ahe', 'lfpr', 'jolts'] },
    { title: 'Inflation', ids: ['cpi', 'corecpi', 'pce', 'corepce', 'ppi'] },
    { title: 'Growth & policy', ids: ['gdp', 'fedfunds'] },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Macro Intelligence</h1>
          <p>Rates, inflation expectations, the dollar and risk, plus the periodic US releases that move them.</p>
        </div>
        <div className="controls"><Seg value={range} onChange={setRange} label="Chart range" options={[{ v: '6m', l: '6M' }, { v: '1y', l: '1Y' }, { v: '2y', l: '2Y' }]} /></div>
      </div>

      <div className="tiles">{RATES.map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id]} dates={daily?.dates} />)}</div>

      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c8" title="10-year yield split" sub="Nominal = real yield + breakeven inflation. Gold reacts mostly to the real part.">
          {rateSeries.length ? <TimeChart series={rateSeries} height={300} fitKey={range} /> : <Empty />}
        </Card>
        <Card className="c4" title="Fed">
          <div className="stack" style={{ gap: 12 }}>
            <div>
              <div className="label">Target range</div>
              <div className="big num">{macro?.target ? `${fmt(macro.target.lo, 2)}–${fmt(macro.target.hi, 2)}%` : '—'}</div>
              <div className="small muted">Effective rate {fmt(L.indicators.effr?.value, 2)}%</div>
            </div>
            <div>
              <div className="label">Next decision</div>
              <div className="mid">{nextFomc ? localDay(nextFomc.end + 'T19:00:00Z') : '—'}</div>
              <div className="small muted">{nextFomc ? `${until(nextFomc.end + 'T19:00:00Z')}${nextFomc.sep ? ' · with projections' : ''}` : ''}</div>
            </div>
            <div>
              <div className="label">2-year vs fed funds</div>
              <div className="mid num">{isNum(policy) ? `${fmtSigned(policy * 100, 0)} bp` : '—'}</div>
              <div className="small muted">{isNum(policy) ? (policy < -0.1 ? 'The market expects rate cuts over the next two years.' : policy > 0.1 ? 'The market leans towards higher rates ahead.' : 'Little change in rates priced.') : ''}</div>
            </div>
            {fedSeries.length > 0 && <TimeChart series={fedSeries} height={130} fitKey={`fed-${range}`} compact />}
            <div className="legend"><span><span className="key" style={{ background: 'var(--s1)' }} />US 2Y</span><span><span className="key" style={{ background: 'var(--s2)' }} />Fed funds</span></div>
          </div>
        </Card>
      </div>

      <div className="section-title">Dollar & risk</div>
      <div className="tiles">{RISK.map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id]} dates={daily?.dates} />)}</div>
      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c12" title="US Dollar Index" sub="A stronger dollar usually weighs on gold">
          {dxySeries.length ? <TimeChart series={dxySeries} height={220} fitKey={range} /> : <Empty />}
        </Card>
      </div>

      {groups.map((grp) => (
        <div key={grp.title}>
          <div className="section-title">{grp.title}</div>
          <div className="grid">
            {grp.ids.map((id) => macro?.releases.find((r) => r.id === id)).filter(Boolean).map((r) => <ReleaseCard key={r!.id} r={r!} />)}
            {!macro && <div className="c12"><Empty /></div>}
          </div>
        </div>
      ))}
    </>
  );
}
