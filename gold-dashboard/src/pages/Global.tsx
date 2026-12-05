import { useMemo } from 'react';
import { useData, usePref } from '../data';
import { fmt, fmtSigned, shortDate } from '../format';
import { Card, Empty, Seg, Tile } from '../components/ui';
import { seriesPts, TimeChart, type Pt, type SeriesSpec } from '../components/charts';
import { memberSignals, News } from '../components/widgets';
import { isNum, type Num } from '../../shared/util.ts';
import type { CftcRow } from '../../shared/types.ts';

const FX = ['eurusd', 'usdjpy', 'usdcnh'];
const COMMOD = ['oil', 'brent', 'copper', 'cuau', 'tan'];
const OTHER = ['epu', 'btc'];

function indexed(dates: string[], v: Num[]): Pt[] {
  const first = v.find(isNum);
  if (!isNum(first)) return [];
  return seriesPts(dates, v.map((x) => (isNum(x) ? (x / first) * 100 : null)));
}

function Positioning({ rows, name }: { rows: CftcRow[]; name: string }) {
  const series = useMemo<SeriesSpec[]>(() => [{
    id: 'net', name: `${name} funds net long`, kind: 'area', color: '#9aa4af',
    data: rows.map((r) => ({ time: r.d, value: r.net / 1000 })) as Pt[], fmt: (v) => `${v.toFixed(1)}k`,
  }], [rows, name]);
  const last = rows[rows.length - 1], prev = rows[rows.length - 2];
  if (!last) return <Empty />;
  const share = last.oi ? (last.net / last.oi) * 100 : null;
  return (
    <>
      <div className="row" style={{ gap: 22, marginBottom: 10, flexWrap: 'wrap' }}>
        <span><span className="label">Net long</span><br /><b className="mid num">{fmt(last.net / 1000, 1)}k</b></span>
        <span><span className="label">Week change</span><br /><b className="num">{prev ? `${fmtSigned((last.net - prev.net) / 1000, 1)}k` : '—'}</b></span>
        <span><span className="label">Share of open interest</span><br /><b className="num">{isNum(share) ? `${share.toFixed(1)}%` : '—'}</b></span>
        <span><span className="label">Report date</span><br /><b>{shortDate(last.d)}</b></span>
      </div>
      <TimeChart series={series} height={200} zeroLine fitKey={name} />
    </>
  );
}

export function Global() {
  const { live, daily, macro } = useData();
  const L = live!;
  const sig = memberSignals(L.gold.horizons.short);
  const sigS = memberSignals(L.silver.horizons.short);
  const [chan, setChan] = usePref<string>('newsChan', 'all');

  const rel = useMemo<SeriesSpec[]>(() => {
    if (!daily) return [];
    const n = 252;
    const d = daily.dates.slice(-n);
    const s = (id: string) => (daily.series[id] ?? []).slice(-n);
    const f = (v: number) => v.toFixed(1);
    return [
      { id: 'gld', name: 'Gold', kind: 'line', color: 'var(--s2)', data: indexed(d, s('gld')), fmt: f },
      { id: 'copper', name: 'Copper', kind: 'line', color: 'var(--s1)', data: indexed(d, s('copper')), fmt: f },
      { id: 'oil', name: 'WTI', kind: 'line', color: 'var(--s3)', data: indexed(d, s('oil')), fmt: f },
      { id: 'spx', name: 'S&P 500', kind: 'line', color: 'var(--s4)', data: indexed(d, s('spx')), fmt: f },
    ];
  }, [daily]);

  const epu = useMemo<SeriesSpec[]>(() => {
    if (!daily) return [];
    const raw = daily.series.epu ?? [];
    const avg = raw.map((_, i) => {
      const w = raw.slice(Math.max(0, i - 19), i + 1).filter(isNum) as number[];
      return i >= 19 && w.length >= 10 ? w.reduce((s, v) => s + v, 0) / w.length : null;
    });
    return [{ id: 'epu', name: '20-day average', kind: 'line', color: '#9aa4af', data: seriesPts(daily.dates, avg), fmt: (v) => v.toFixed(0) }];
  }, [daily]);

  const channels = useMemo(() => ['all', ...Array.from(new Set(L.news.map((n) => n.channel)))], [L.news]);
  const news = chan === 'all' ? L.news : L.news.filter((n) => n.channel === chan);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Global Economics</h1>
          <p>Currencies, commodities, uncertainty and positioning: the drivers outside US rates.</p>
        </div>
      </div>

      <div className="section-title" style={{ marginTop: 0 }}>Currencies, uncertainty & alternatives</div>
      <div className="tiles five">{[...FX, ...OTHER].map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id]} dates={daily?.dates} />)}</div>
      <div className="section-title">Commodities</div>
      <div className="tiles five">{COMMOD.map((id) => <Tile key={id} r={L.indicators[id]} signal={sig[id] ?? sigS[id]} dates={daily?.dates} />)}</div>

      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c7" title="Gold against other assets" sub="Past year, indexed to 100">
          {rel.length ? <TimeChart series={rel} height={280} /> : <Empty />}
        </Card>
        <Card className="c5" title="Economic policy uncertainty" sub="Newspaper-based index, 20-day average; spikes tend to support gold">
          {epu.length ? <TimeChart series={epu} height={280} /> : <Empty />}
        </Card>
      </div>

      <div className="section-title">Futures positioning (managed money)</div>
      <div className="grid">
        <Card className="c6" title="Gold" sub="Speculative funds, COMEX">{macro ? <Positioning rows={macro.cftc.gold} name="Gold" /> : <Empty />}</Card>
        <Card className="c6" title="Silver" sub="Speculative funds, COMEX">{macro ? <Positioning rows={macro.cftc.silver} name="Silver" /> : <Empty />}</Card>
      </div>

      <div className="section-title">News flow</div>
      <div style={{ marginBottom: 10 }}>
        <Seg value={channels.includes(chan) ? chan : 'all'} onChange={setChan} label="Topic" options={channels.map((c) => ({ v: c, l: c === 'all' ? 'All' : c }))} />
      </div>
      <News items={news} limit={30} title="Headlines" />
    </>
  );
}
