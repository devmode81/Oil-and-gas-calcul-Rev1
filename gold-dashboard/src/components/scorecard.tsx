import { useMemo } from 'react';
import { useData } from '../data';
import { fmtSigned } from '../format';
import { Card, Empty, Num, Pill } from './ui';
import { buildScorecard, type Pillar } from '../../shared/scorecard.ts';
import { MONTH_NAMES, type SeasonMetal } from '../../shared/seasonality.ts';
import type { Metal } from '../../shared/registry.ts';

const side = (s: number | null) => (s === null ? 'unknown' : s >= 15 ? 'bullish' : s <= -15 ? 'bearish' : 'neutral');

/** A pillar's score on a centred bar: blue right of centre, red left. */
function PillarBar({ score }: { score: number | null }) {
  const v = score ?? 0;
  return (
    <div className="pbar" aria-hidden>
      <span className="pbar-mid" />
      {score !== null && <span className={`pbar-fill ${v >= 0 ? 'pos' : 'neg'}`} style={{ width: `${Math.abs(v) / 2}%` }} />}
    </div>
  );
}

function PillarCell({ p, lead }: { p: Pillar; lead?: boolean }) {
  const s = side(p.score);
  return (
    <a className={`pillar ${lead ? 'lead' : ''}`} href={p.href}>
      <div className="p-name">{p.name}</div>
      <div className="p-score">
        <Num className={`p-num ${s}`} value={p.score} format={(v) => fmtSigned(v, 0)} flash={false} />
        <span className={`p-label ${s}`}>{p.label}</span>
      </div>
      <PillarBar score={p.score} />
      <p className="p-detail">{p.detail}</p>
    </a>
  );
}

/** The scorecard: every pillar side by side, the fundamental read first. Not summed into one number. */
export function ScorecardCard({ metal }: { metal: Metal }) {
  const { live, reports, macro, daily } = useData();
  const sc = useMemo(
    // the refresh function publishes the scorecard; compute it here only for an older live.json without one
    () => (live ? live.scorecard?.[metal] ?? buildScorecard({ live, reports, cftc: macro?.cftc[metal], season: daily?.seasonality?.[metal], metal, now: new Date() }) : null),
    [live, reports, macro, daily, metal],
  );
  if (!sc) return <Card><Empty /></Card>;
  const [lead, ...rest] = sc.pillars;
  return (
    <Card className="scorecard pad-0" title={`${metal === 'gold' ? 'Gold' : 'Silver'} scorecard`} sub="Each pillar on its own scale from −100 to +100, kept separate rather than added together"
      right={<Pill signal={sc.lead}>{sc.lead === 'neutral' ? 'No fundamental lead' : `${sc.agree} of ${sc.total} agree`}</Pill>}>
      <div className="sc-grid">
        <PillarCell p={lead} lead />
        {rest.map((p) => <PillarCell key={p.id} p={p} />)}
      </div>
      <p className="sc-foot">{sc.summary} The fundamental read drives the outlook; the other pillars are context for conviction and timing.</p>
    </Card>
  );
}

/** Seasonality: average return by calendar month, the current month marked, hit rate underneath. */
export function SeasonalityCard({ s, metal }: { s: SeasonMetal | null | undefined; metal: Metal }) {
  if (!s) return <Card title="Seasonality"><Empty>Waiting for monthly history…</Empty></Card>;
  const now = new Date().getUTCMonth();
  const max = Math.max(...s.months.map((m) => Math.abs(m.avg)), 0.5);
  return (
    <Card title="Seasonality" sub={`Average monthly return of ${metal} futures, ${s.from}–${s.to} plus this year so far`}>
      <div className="season" role="table" aria-label="Average return by month">
        {s.months.map((m) => (
          <div key={m.m} className={`sm ${m.m === now ? 'now' : ''}`} role="row" title={`${MONTH_NAMES[m.m]}: average ${fmtSigned(m.avg, 1, '%')}, median ${fmtSigned(m.median, 1, '%')}, up in ${Math.round(m.win * m.n)} of ${m.n} years; best ${fmtSigned(m.best, 1, '%')}, worst ${fmtSigned(m.worst, 1, '%')}`}>
            <div className="sm-val num" role="cell">{fmtSigned(m.avg, 1)}</div>
            <div className="sm-plot">
              <span className="sm-zero" />
              <span className={`sm-bar ${m.avg >= 0 ? 'pos' : 'neg'}`} style={{ height: `${(Math.abs(m.avg) / max) * 50}%` }} />
            </div>
            <div className="sm-m" role="cell">{MONTH_NAMES[m.m].slice(0, 3)}</div>
            <div className="sm-win num" role="cell">{Math.round(m.win * m.n)}/{m.n}</div>
          </div>
        ))}
      </div>
      <p className="explain" style={{ marginTop: 12 }}>
        Bars show the average % move in each calendar month; the figure underneath counts the years it rose. {MONTH_NAMES[now]} is marked. Seasonal tendencies are weak on their own and often overridden by real yields and the dollar.
      </p>
    </Card>
  );
}
