import { Fragment, useMemo, useState } from 'react';
import { useData, usePref, useRoute } from '../data';
import { ago, fmtSigned, localDateTime, localDay, until } from '../format';
import { Card, DBar, Empty, Pill, ScoreScale, Seg, VerdictBadge, stanceSignal } from '../components/ui';
import { Columns } from '../components/charts';
import { CORE_KEYS, fmtVal, periodName, type ComponentResult, type CoreKey } from '../../shared/reports.ts';
import { IMPORTANCE, MATERIAL, isYield } from '../../shared/reactions.ts';
import { isNum } from '../../shared/util.ts';
import type { ReportAnalysis, TrackRow } from '../../shared/types.ts';

const KEY_LABEL: Record<CoreKey, string> = { us2y: 'US 2Y', us10y: 'US 10Y', real10: 'Real 10Y (DFII10)', be10: 'Breakeven 10Y', dxy: 'Dollar index (DXY)', spx: 'S&P 500', vix: 'VIX', gold: 'Gold' };

export function fmtMove(k: CoreKey, v: number | null | undefined): string {
  if (!isNum(v)) return '—';
  return isYield(k) ? `${fmtSigned(v, 0)} bp` : `${fmtSigned(v, k === 'vix' ? 1 : 2)}%`;
}

const relTime = (a: { releasedAt: string | null; period: string }) => (a.releasedAt ? Date.parse(a.releasedAt) : 0);
export const latestRelease = (list: ReportAnalysis[]) => [...list].sort((a, b) => relTime(b) - relTime(a))[0] ?? null;

export function StancePill({ a, lg }: { a: { stance: string; score: number }; lg?: boolean }) {
  return <Pill signal={stanceSignal(a.stance)} lg={lg}>{a.stance} <span className="num" style={{ opacity: 0.8 }}>{fmtSigned(a.score, 0)}</span></Pill>;
}

function Arrow({ d }: { d: -1 | 0 | 1 }) {
  if (!d) return <span className="faint" title="No reliable expectation for this report">—</span>;
  return <span className="exp num">{d > 0 ? '▲ up' : '▼ down'}</span>;
}

const MARK: Record<string, { ic: string; txt: string; cls: string }> = {
  agree: { ic: '✓', txt: 'as implied', cls: 'mk-good' },
  against: { ic: '✕', txt: 'opposite', cls: 'mk-bad' },
  flat: { ic: '○', txt: 'barely moved', cls: 'mk-flat' },
  none: { ic: '·', txt: 'no call', cls: 'mk-none' },
  nodata: { ic: '', txt: 'no data', cls: 'mk-none' },
};

function MarketCheck({ a }: { a: ReportAnalysis }) {
  const re = a.reaction;
  const day = (k: CoreKey) => re && re.cells[k]?.basis === 'daily';
  return (
    <Card className="c7" title="Market check" sub="Did the seven core indicators move the way the reading implies?">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
        <VerdictBadge v={re?.verdict ?? (a.releasedAt ? 'Awaiting reaction' : 'Not tracked')} />
        {re && isNum(re.implied) && (
          <span className="small muted">Market's own read: <b className="num" style={{ color: 'var(--ink)' }}>{re.impliedLabel} ({fmtSigned(re.implied, 0)})</b></span>
        )}
      </div>
      <p className="explain" style={{ marginTop: 0 }}>{re?.text ?? (a.releasedAt ? 'The first check is 30 minutes after the release.' : 'This release came out before tracking began, so there is no reaction record.')}</p>
      <div className="tbl-wrap">
        <table className="react">
          <thead>
            <tr><th>Indicator</th><th>Expected</th><th className="r">+30 min</th><th className="r">+2 h</th><th className="r">Close</th><th>Check</th></tr>
          </thead>
          <tbody>
            {CORE_KEYS.map((k) => {
              const c = re?.cells[k];
              const m = MARK[re?.marks[k] ?? 'nodata'];
              return (
                <tr key={k}>
                  <td className="small">{KEY_LABEL[k]}</td>
                  <td className="small"><Arrow d={a.expected[k]} /></td>
                  <td className="r num small">{fmtMove(k, c?.w30)}</td>
                  <td className="r num small">{fmtMove(k, c?.h2)}</td>
                  <td className="r num small">{fmtMove(k, c?.close)}{day(k) && <span className="tag" style={{ marginLeft: 6 }} title="Close-to-close change on the release day">day</span>}</td>
                  <td className="small">{m.ic && <span className={`mk ${m.cls}`} aria-hidden>{m.ic}</span>}<span className="muted">{m.txt}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tiny faint" style={{ margin: '10px 0 0' }}>
        Measured from the last reading before the release. Moves under {MATERIAL.us2y} bp (yields), {MATERIAL.dxy}% (dollar) or {MATERIAL.gold}% (gold) count as barely moved; whole-day moves need twice that.
        The verdict weights the 2-year yield most ({IMPORTANCE.us2y}), then real yields, the dollar and gold.
      </p>
    </Card>
  );
}

function ComponentsTable({ a }: { a: ReportAnalysis }) {
  const [show, setShow] = usePref<'scored' | 'all'>('relRows', 'all');
  const rows = show === 'all' ? a.components : a.components.filter((c) => c.hawk !== 0);
  const unitHint = (c: ComponentResult) => (c.signed && c.unit === '%' ? (a.kind === 'growth' ? 'annualised' : c.id.toLowerCase().includes('yoy') ? 'y/y' : 'm/m') : '');
  return (
    <Card className="c12 pad-0" title="Inside the report" sub="Every component against its recent trend and, where available, the consensus"
      right={<Seg value={show} onChange={setShow} label="Rows" options={[{ v: 'all', l: 'All' }, { v: 'scored', l: 'Scored only' }]} />}>
      <div className="tbl-wrap">
        <table className="comp">
          <thead>
            <tr>
              <th>Component</th><th className="r">Latest</th><th className="r">Prior</th><th className="r">3-{a.kind === 'growth' ? 'qtr' : 'mo'} avg</th>
              <th className="r">12-{a.kind === 'growth' ? 'qtr' : 'mo'} avg</th><th className="r">Consensus</th><th style={{ width: '16%' }}>For gold</th><th>Read</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const f = (v: number | null) => fmtVal(v, c.unit, c.decimals, c.signed);
              const g = isNum(c.s) ? -c.s : null;
              const read = c.hawk === 0 ? 'context' : !isNum(c.s) ? '—' : Math.abs(c.s) < 0.1 ? 'neutral' : c.s > 0 ? 'hawkish' : 'dovish';
              return (
                <tr key={c.id} className={c.hawk === 0 ? 'ctx' : ''}>
                  <td>
                    <div className="small" style={{ color: c.hawk === 0 ? 'var(--ink-2)' : 'var(--ink)' }}>{c.name} <span className="faint tiny">{unitHint(c)}</span></div>
                    <div className="tiny faint">{c.note}</div>
                  </td>
                  <td className="r num small"><b>{f(c.value)}</b>{isNum(c.ann) && <div className="tiny faint">{c.ann.toFixed(1)}% ann.</div>}</td>
                  <td className="r num small">{f(c.prev)}{isNum(c.revision) && <div className="tiny faint">rev. {fmtVal(c.revision, c.unit, c.decimals, true)}</div>}</td>
                  <td className="r num small muted">{f(c.avg3)}</td>
                  <td className="r num small muted">{f(c.avg12)}</td>
                  <td className="r num small">{isNum(c.consensus) ? fmtVal(c.consensus, c.unit, c.unit === 'k' ? 0 : Math.min(c.decimals, 2), c.signed) : <span className="faint">—</span>}</td>
                  <td>{c.hawk !== 0 && <DBar v={g} max={1} title={isNum(c.zTrend) ? `vs trend ${fmtSigned(c.zTrend, 2)}σ${isNum(c.zCons) ? `, vs consensus ${fmtSigned(c.zCons, 2)}σ` : ''}` : ''} />}</td>
                  <td className="small">{read === 'context' ? <span className="tag">context</span> : read === '—' ? <span className="faint">—</span> : <span className={`rd rd-${read}`}>{read}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tiny faint" style={{ margin: 0, padding: '10px 16px 14px' }}>
        "For gold" shows each component's push: blue to the right is dovish (supportive for gold), red to the left is hawkish. Context items are shown but not scored.
      </p>
    </Card>
  );
}

function Track({ rows }: { rows: TrackRow[] }) {
  const [all, setAll] = useState(false);
  const list = all ? rows : rows.slice(0, 10);
  if (!rows.length) return <Empty>No releases recorded yet</Empty>;
  return (
    <>
      <div className="tbl-wrap">
        <table>
          <thead><tr><th>Released</th><th>Report</th><th>Reading</th><th>Market read</th><th className="r">2Y</th><th className="r">DXY</th><th className="r">Gold</th><th>Check</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={`${r.report}-${r.period}-${r.releasedAt}`}>
                <td className="small">{r.releasedAt ? localDay(r.releasedAt) : <span className="faint">before tracking</span>}</td>
                <td className="small"><a href={`#/releases/${r.report}`}>{r.short}</a> <span className="muted">{r.periodName}{r.estimate ? ` (${r.estimate.replace(' estimate', '')})` : ''}</span></td>
                <td><StancePill a={r} /></td>
                <td className="small">{isNum(r.implied) ? <span className="num">{fmtSigned(r.implied, 0)} <span className="muted">{r.implied >= 15 ? 'dovish' : r.implied <= -15 ? 'hawkish' : 'neutral'}</span></span> : <span className="faint">—</span>}</td>
                <td className="r num small">{fmtMove('us2y', r.moves.us2y)}</td>
                <td className="r num small">{fmtMove('dxy', r.moves.dxy)}</td>
                <td className="r num small">{fmtMove('gold', r.moves.gold)}</td>
                <td><VerdictBadge v={r.verdict} small /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 10 && <button className="link-btn" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </>
  );
}

export function Releases() {
  const { reports } = useData();
  const route = useRoute();
  const [pref, setPref] = usePref<string>('report', '');
  const list = useMemo(() => (reports ? [...reports.reports].sort((a, b) => relTime(b) - relTime(a) || (a.period < b.period ? 1 : -1)) : []), [reports]);
  if (!reports) return <div className="loading">Loading the latest releases…</div>;
  const sub = route.split('/')[1];
  const pick = (id: string | undefined) => list.find((r) => r.id === id);
  const a = pick(sub) ?? pick(pref) ?? list[0];
  const select = (id: string) => { setPref(id); location.hash = `#/releases/${id}`; };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Official Releases</h1>
          <p>Each report read component by component and scored for its likely policy impact, then checked against how the seven core indicators actually moved.</p>
        </div>
      </div>

      <Card className="pad-0" title="Latest reports" sub="Reading: positive = dovish (supportive for gold), negative = hawkish (a headwind)">
        <div className="tbl-wrap">
          <table className="sel">
            <thead><tr><th>Report</th><th>Period</th><th className="hide-sm">Released</th><th>Reading</th><th>Market check</th><th className="hide-sm">Next</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className={r.id === a?.id ? 'on' : ''} onClick={() => select(r.id)}>
                  <td><button className="row-btn" onClick={(e) => { e.stopPropagation(); select(r.id); }} aria-pressed={r.id === a?.id}>{r.short}</button> <span className="small muted hide-sm">{r.name.replace(/ \(.*\)$/, '')}</span></td>
                  <td className="small">{r.periodName}{r.estimate ? <span className="muted"> · {r.estimate.replace(' estimate', '')}</span> : ''}</td>
                  <td className="small nowrap hide-sm">{r.releasedAt ? <span title={localDateTime(r.releasedAt)}>{ago(r.releasedAt)}</span> : <span className="faint">before tracking</span>}</td>
                  <td><StancePill a={r} /></td>
                  <td className="nowrap"><VerdictBadge v={r.reaction?.verdict ?? (r.releasedAt ? 'Awaiting reaction' : 'Not tracked')} small /></td>
                  <td className="small muted nowrap hide-sm">{r.next ? `${localDay(r.next)} · ${until(r.next)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {a ? (
        <Fragment key={a.id}>
          <h2 className="section-title">{a.name} · {a.periodName}{a.estimate ? ` · ${a.estimate}` : ''}</h2>
          <div className="grid">
            <Card className="c5" title="Reading" sub={a.releasedAt ? `Released ${localDateTime(a.releasedAt)}` : 'Released before tracking began'}>
              <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 12 }}>
                <div className="stack" style={{ gap: 6 }}>
                  <Pill signal={stanceSignal(a.stance)} lg>{a.stance}</Pill>
                  <span className="small muted">{a.goldRead}</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="big num">{fmtSigned(a.score, 0)}</div>
                  <div className="tiny faint">report score</div>
                </div>
              </div>
              <ScoreScale score={a.score} labels={['−100 hawkish', 'balanced', 'dovish +100']} />
              <ul className="list small" style={{ marginTop: 14 }}>
                {a.takeaways.map((t) => <li key={t}><span className={`sig ${/: hawkish\.?$|hawkish\.$/.test(t) ? 'bearish' : /: dovish\.?$|dovish\.$/.test(t) ? 'bullish' : 'neutral'}`} />{t}</li>)}
              </ul>
              <p className="tiny faint" style={{ margin: '12px 0 0' }}>
                Score: each component's surprise against its recent trend{a.components.some((c) => isNum(c.consensus)) ? ' and the consensus' : ''}, weighted by how much the Fed watches it. Coverage {Math.round(a.coverage * 100)}%.
              </p>
            </Card>
            <MarketCheck a={a} />
          </div>
          <div className="grid" style={{ marginTop: 14 }}>
            <ComponentsTable a={a} />
          </div>
          <div className="grid" style={{ marginTop: 14 }}>
            <Card className="c5" title="Reading by period" sub="Each report against its own recent trend (no consensus for earlier periods)">
              <Columns points={a.history.map((h) => ({ p: h.p, v: h.score }))} height={150} toned fmtV={(v) => fmtSigned(v, 0)} label={periodName} />
              <div className="rel-meta" style={{ marginTop: 6 }}>
                <span>{a.history.length ? `${periodName(a.history[0].p)} – ${periodName(a.history[a.history.length - 1].p)}` : ''}</span>
                <span className="legend"><span><span className="key" style={{ background: 'var(--bull)', height: 8 }} />dovish</span><span><span className="key" style={{ background: 'var(--bear)', height: 8 }} />hawkish</span></span>
              </div>
            </Card>
            <Card className="c7" title="How this report moves gold" sub="The usual chain, if the reading holds">
              <ul className="list small">
                {CORE_KEYS.filter((k) => a.expected[k]).map((k) => (
                  <li key={k}><span className={`sig ${k === 'gold' ? (a.expected[k] > 0 ? 'bullish' : 'bearish') : 'neutral'}`} />{KEY_LABEL[k]} {a.expected[k] > 0 ? 'higher' : 'lower'}</li>
                ))}
                {!CORE_KEYS.some((k) => a.expected[k]) && <li>A balanced report: little reason for the core indicators to reprice.</li>}
              </ul>
              <p className="explain" style={{ marginTop: 10 }}>
                {a.kind === 'inflation'
                  ? 'Hotter inflation usually lifts yields (real and nominal) and the dollar, and weighs on gold; cooler prints do the reverse.'
                  : a.kind === 'labor'
                    ? 'A stronger labour market pushes rate cuts further out: higher 2-year and real yields, a firmer dollar, softer gold. Breakevens and equities have no reliable direction.'
                    : 'Stronger growth usually lifts yields and the dollar; what matters for gold is whether it changes the Fed path.'}
              </p>
            </Card>
          </div>
        </Fragment>
      ) : <Empty />}

      <h2 className="section-title">Track record</h2>
      <Card className="pad-0" title="Releases and market checks" sub="Each release as first scored, and how the 2-year yield, dollar and gold moved">
        <div style={{ padding: '0 0 12px' }}><Track rows={reports.track} /></div>
      </Card>
    </>
  );
}


/** Compact card for the Command Centre: the most recent release, its reading and the market check. */
export function ReleaseBrief() {
  const { reports } = useData();
  const a = reports ? latestRelease(reports.reports) : null;
  if (!a) return null;
  const v = a.reaction?.verdict ?? (a.releasedAt ? 'Awaiting reaction' : 'Not tracked');
  return (
    <Card title="Latest official release" sub={`${a.name.replace(/ \(.*\)$/, '')} · ${a.periodName}${a.releasedAt ? ` · ${ago(a.releasedAt)}` : ''}`}
      right={<a className="link-btn" href={`#/releases/${a.id}`}>Full analysis</a>}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
        <StancePill a={a} />
        <VerdictBadge v={v} small />
      </div>
      <p className="small" style={{ margin: '0 0 6px' }}>{a.takeaways[0] ?? a.headline}</p>
      {a.reaction?.text && <p className="explain" style={{ margin: 0 }}>{a.reaction.text}</p>}
    </Card>
  );
}
