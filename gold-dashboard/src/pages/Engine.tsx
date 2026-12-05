import { Fragment, useState } from 'react';
import { useData, usePref } from '../data';
import { fmt, fmtChg, fmtInd, fmtSigned } from '../format';
import { Card, DBar, Meter, Pill, ScoreScale, Seg, stanceSignal } from '../components/ui';
import { horizonOptions, metalOptions } from '../components/widgets';
import { CORE7, FEEDERS, IND, MODELS, BIAS_THRESHOLD, LEAN_THRESHOLD, type HorizonId, type Metal } from '../../shared/registry.ts';
import { isNum } from '../../shared/util.ts';
import { HIGH_CONF } from '../../shared/engine.ts';

const PARTS: { k: 'agreement' | 'coverage' | 'freshness' | 'regime' | 'confirmation'; name: string; w: number; txt: string }[] = [
  { k: 'agreement', name: 'Agreement', w: 30, txt: 'How many factor groups point the same way, weighted.' },
  { k: 'coverage', name: 'Coverage', w: 20, txt: 'Share of the model with data available.' },
  { k: 'freshness', name: 'Freshness', w: 10, txt: 'Share of inputs updated recently.' },
  { k: 'regime', name: 'Regime fit', w: 20, txt: 'Whether each driver has recently moved with the metal in the usual direction.' },
  { k: 'confirmation', name: 'Price confirmation', w: 20, txt: 'Whether the metal itself has been moving the way the score implies.' },
];

const REGIME_TXT = { holding: 'holding', weak: 'weak', inverted: 'inverted', unknown: '—' };
const CODE: Record<string, string> = { dxy: 'DXY', us10y: 'US10Y', us2y: 'US02Y', real10: 'DFII10', be10: 'T10YIE', spx: 'SPX', vix: 'VIX' };

export function Engine() {
  const { live, reports } = useData();
  const L = live!;
  const [metal, setMetal] = usePref<Metal>('metal', 'gold');
  const [hz, setHz] = usePref<HorizonId>('hz', 'short');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const c = L[metal].horizons[hz];
  const model = MODELS[metal];
  const members = c.groups.flatMap((g) => g.members);
  const hDays = hz === 'short' ? 5 : 20;
  const latestRel = reports ? [...reports.reports].sort((a, b) => (b.releasedAt ? Date.parse(b.releasedAt) : 0) - (a.releasedAt ? Date.parse(a.releasedAt) : 0))[0] : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Intelligence Engine</h1>
          <p>How the outlook is built from the seven core indicators: each move is scaled to its usual size, weighted, and adjusted for factors that move together. Everything else is a feeder that explains the core moves.</p>
        </div>
        <div className="controls">
          <Seg value={metal} onChange={setMetal} options={metalOptions} label="Metal" />
          <Seg value={hz} onChange={setHz} options={horizonOptions} label="Horizon" />
        </div>
      </div>

      <div className="grid">
        <Card className="c5" title="Composite score">
          <div className="row between" style={{ marginBottom: 14 }}>
            <Pill signal={c.bias} lean={c.outlook.lean} lg>{c.outlook.label}{c.bias !== 'neutral' ? ` · ${c.strength}` : ''}</Pill>
            <span className="hero num" style={{ fontSize: 48 }}>{fmtSigned(c.score, 0)}</span>
          </div>
          <ScoreScale score={c.score} />
          <p className="explain" style={{ marginTop: 12 }}>
            Beyond ±{BIAS_THRESHOLD} the outlook is bullish or bearish; between ±{LEAN_THRESHOLD} and ±{BIAS_THRESHOLD} it is neutral with a lean. Individual drivers: <b>{c.counts.bullish}</b> bullish, <b>{c.counts.bearish}</b> bearish, <b>{c.counts.neutral}</b> neutral{c.counts.unknown ? `, ${c.counts.unknown} without data` : ''}.
          </p>
        </Card>
        <Card className="c7" title="Confidence" sub={`${c.confLabel} · ${c.confidence}/100`}>
          <table>
            <tbody>
              {PARTS.map((p) => (
                <tr key={p.k}>
                  <td style={{ width: '24%' }} className="small">{p.name} <span className="faint">({p.w})</span></td>
                  <td style={{ width: '40%' }}><Meter value={c.confParts[p.k] * 100} /></td>
                  <td className="r small" style={{ width: 50 }}>{Math.round(c.confParts[p.k] * p.w)}</td>
                  <td className="small muted">{p.txt}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(c.liquidityStress || c.confReasons.some((r) => r.startsWith('Capped'))) && (
            <p className="small muted" style={{ marginTop: 8 }}>
              {c.liquidityStress ? 'Minus 15 for a volatility spike. ' : ''}
              {c.confReasons.some((r) => r.startsWith('Capped')) ? `Capped at ${HIGH_CONF - 1}: confidence cannot be High while ${metal} price action moves against the ${c.bias} read.` : ''}
            </p>
          )}
        </Card>
      </div>

      <h2 className="section-title">The seven core indicators</h2>
      <Card className="pad-0">
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr><th>Indicator</th><th className="r">Latest</th><th className="r">{hDays}-day change</th><th>Signal for {metal}</th><th className="r">Points</th><th>How it counts</th></tr>
            </thead>
            <tbody>
              {CORE7.map(({ id, note }) => {
                const r = L.indicators[id];
                const m = members.find((x) => x.id === id);
                return (
                  <tr key={id}>
                    <td>{IND[id]?.name ?? id} <span className="tiny faint">{CODE[id]}</span></td>
                    <td className="r num">{fmtInd(id, r?.value)}</td>
                    <td className="r num">{fmtChg(id, hz === 'short' ? r?.d5 : r?.d20)}</td>
                    <td>{m ? <Pill signal={m.signal} /> : <span className="tag">via its two parts</span>}</td>
                    <td className="r num">{m ? <b>{fmtSigned(m.contrib, 1)}</b> : '—'}</td>
                    <td className="small muted">{metal === 'silver' && id === 'spx' ? 'Risk appetite: rising stocks help silver.' : metal === 'silver' && id === 'vix' ? 'Risk appetite: calm markets help silver.' : note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <h2 className="section-title">Factor groups</h2>
      <Card className="pad-0">
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Group</th><th className="r">Weight</th><th className="r">After overlap</th><th style={{ width: '22%' }}>Reading</th>
                <th>Signal</th><th className="r">Points</th><th>Recent fit</th>
              </tr>
            </thead>
            <tbody>
              {c.groups.map((g) => {
                const def = model.find((m) => m.id === g.id)!;
                const pts = g.members.reduce((s, m) => s + m.contrib, 0);
                const isOpen = open[g.id] ?? false;
                return (
                  <Fragment key={g.id}>
                    <tr>
                      <td>
                        <button className="link-btn" style={{ color: 'var(--ink)', textDecoration: 'none', fontSize: 14 }} onClick={() => setOpen({ ...open, [g.id]: !isOpen })} aria-expanded={isOpen}>
                          {isOpen ? '▾' : '▸'} {g.name}
                        </button>
                        <div className="small faint">{def.explain}</div>
                      </td>
                      <td className="r">{g.baseWeight}%</td>
                      <td className="r">{fmt(g.effWeight, 1)}%{g.overlap.length > 0 && <div className="tiny faint">shared with {g.overlap.map((o) => model.find((m) => m.id === o.with)?.name).join(', ')}</div>}</td>
                      <td><DBar v={g.score} max={1} title={isNum(g.score) ? g.score.toFixed(2) : ''} /></td>
                      <td><Pill signal={g.signal} /></td>
                      <td className="r num"><b>{fmtSigned(pts, 1)}</b></td>
                      <td className="small">{REGIME_TXT[g.regime.state]}{isNum(g.regime.corr) && <span className="faint"> (ρ {fmtSigned(g.regime.corr, 2)})</span>}</td>
                    </tr>
                    {isOpen && g.members.map((m) => (
                      <tr key={m.id} className="sub">
                        <td>{IND[m.id]?.name ?? m.id}<span className="faint"> · {m.transform === 'level' ? 'level vs past year' : 'recent change'}{m.dir === -1 ? ', rise is negative' : ', rise is positive'}</span></td>
                        <td className="r">{Math.round(m.w * 100)}% of group</td>
                        <td className="r">{isNum(m.z) ? `z ${fmtSigned(m.z, 2)}` : 'no data'}</td>
                        <td><DBar v={m.s} max={1} /></td>
                        <td><Pill signal={m.signal} /></td>
                        <td className="r num">{fmtSigned(m.contrib, 1)}</td>
                        <td>{m.fresh ? '' : <span className="tag">stale</span>}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <h2 className="section-title">Feeders</h2>
      <Card className="pad-0" title="What moves the core indicators" sub="Tracked to explain the core moves, not scored on top: their effect already shows up in the core indicators">
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Feeder</th><th className="r">Latest</th><th className="r">5-day change</th><th>Feeds</th><th>Why</th></tr></thead>
            <tbody>
              {FEEDERS.map((f) => {
                const r = L.indicators[f.id];
                return (
                  <tr key={f.id}>
                    <td className="small">{IND[f.id]?.name ?? f.id}</td>
                    <td className="r num small">{fmtInd(f.id, r?.value)}</td>
                    <td className="r num small">{fmtChg(f.id, r?.d5)}</td>
                    <td className="small">{f.feeds.length ? f.feeds.map((x) => IND[x]?.short ?? x).join(', ') : <span className="faint">gold itself</span>}</td>
                    <td className="small muted">{f.how}</td>
                  </tr>
                );
              })}
              <tr>
                <td className="small"><a href="#/releases">Official releases</a></td>
                <td className="small" colSpan={2}>{latestRel ? <><Pill signal={stanceSignal(latestRel.stance)}>{latestRel.short} {latestRel.stance.toLowerCase()}</Pill></> : '—'}</td>
                <td className="small">US 2Y, Real 10Y, DXY</td>
                <td className="small muted">Jobs, inflation and growth reports reset rate expectations; the Releases page checks each against the core moves.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid" style={{ marginTop: 14 }}>
        <Card className="c6" title="Method">
          <ul className="list small">
            <li>Each driver's move over the horizon ({hz === 'short' ? '5' : '20'} trading days) is divided by its typical move over the past year, so a 10 bp yield move and a 1% dollar move are comparable.</li>
            <li>Readings are capped at ±1 and signed by their usual effect on {metal}: a rise in real yields counts against gold.</li>
            <li>The outlook uses the seven core indicators only. The nominal 10-year is split into real yield and breakeven inflation so the same move is not counted twice.</li>
            <li>Weights follow the brief (real yields 25, dollar 25, Fed 15, inflation 10, risk 10), with its 15% global share spread pro rata: 29 / 29 / 18 / 12 / 12.</li>
            <li>When two groups have moved together over the past year, their weights are shared so one story is not double-counted.</li>
            <li>Confidence is separate from the score: a strong score with weak agreement or a broken relationship gets a low confidence.</li>
          </ul>
        </Card>
        <Card className="c6" title="Kept separate">
          <ul className="list small">
            <li><span><b>Fundamental bias</b>: this engine. Context for direction, not an entry signal.</span></li>
            <li><span><b>Technical momentum</b>: trend and momentum across 1H, 4H, daily and weekly charts.</span></li>
            <li><span><b>Event risk</b>: scheduled releases and Fed decisions that can override both.</span></li>
            <li><span>Execution follows your own trading rules; nothing here places or suggests trades.</span></li>
          </ul>
        </Card>
      </div>
    </>
  );
}
