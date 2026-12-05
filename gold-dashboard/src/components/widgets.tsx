import { useMemo } from 'react';
import { HORIZONS, type HorizonId, type Metal } from '../../shared/registry.ts';
import { isNum } from '../../shared/util.ts';
import type { Composite, LiveBundle, NewsItem, Signal, TechSummary } from '../../shared/types.ts';
import { useData, usePref } from '../data';
import { ago, cap, fmtSigned, localDateTime, until } from '../format';
import { Card, DBar, Empty, Meter, Pill, ScoreScale, Seg, StatusBadge, Num } from './ui';

export const horizonOptions = HORIZONS.map((h) => ({ v: h.id as HorizonId, l: <>{h.label.replace('-term', '')} <span className="faint">{h.span}</span></> }));
export const metalOptions: { v: Metal; l: string }[] = [{ v: 'gold', l: 'Gold' }, { v: 'silver', l: 'Silver' }];

export function memberSignals(c: Composite | undefined): Record<string, Signal> {
  const out: Record<string, Signal> = {};
  for (const g of c?.groups ?? []) for (const m of g.members) out[m.id] = m.signal;
  return out;
}

export function groupContrib(c: Composite) {
  return c.groups.map((g) => ({ id: g.id, name: g.name, contrib: g.members.reduce((s, m) => s + m.contrib, 0), g }));
}

/** Fundamental bias for one metal, with a horizon switch. */
export function BiasCard({ metal, live, compact = false }: { metal: Metal; live: LiveBundle; compact?: boolean }) {
  const [hz, setHz] = usePref<HorizonId>('hz', 'short');
  const c = live[metal].horizons[hz];
  const prev = live.previous;
  const prevScore = metal === 'gold' ? prev?.goldScore : prev?.silverScore;
  const contribs = groupContrib(c);
  const maxC = Math.max(15, ...contribs.map((x) => Math.abs(x.contrib)));
  const name = metal === 'gold' ? 'Gold' : 'Silver';
  return (
    <Card
      title={`${name} fundamental outlook`}
      sub={`${metal === 'gold' ? 'From the seven core indicators' : 'Core indicators plus silver\'s own factors'} · ${HORIZONS.find((h) => h.id === hz)!.span}`}
      right={<Seg value={hz} options={horizonOptions} onChange={setHz} label="Horizon" />}
    >
      <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <Pill signal={c.bias} lean={c.outlook.lean} lg>{c.outlook.label}</Pill>
          <span className="muted small">{c.bias !== 'neutral' ? `${cap(c.strength)} conviction` : c.outlook.lean ? 'A lean, not enough to call a bias' : 'No clear macro lean'}</span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <Num className="big" value={c.score} format={(v) => fmtSigned(v, 0)} flash={false} />
          <div className="tiny faint">score</div>
        </div>
      </div>
      <ScoreScale score={c.score} />
      <div style={{ marginTop: 16 }}>
        <div className="row between small"><span className="muted">Confidence</span><span><b>{c.confLabel}</b> <span className="muted num">{c.confidence}/100</span></span></div>
        <div style={{ marginTop: 6 }}><Meter value={c.confidence} /></div>
        {c.confReasons.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>{c.confReasons.join(' · ')}</div>}
        {c.liquidityStress && <div className="small" style={{ marginTop: 6 }}><StatusBadge level="High" /> <span className="muted">Liquidity stress: forced selling can override the macro picture.</span></div>}
      </div>
      {!compact && (
        <>
          <hr />
          <table>
            <tbody>
              {contribs.map((x) => (
                <tr key={x.id}>
                  <td style={{ width: '42%' }} className="small">{x.name}</td>
                  <td style={{ width: '40%' }}><DBar v={x.contrib} max={maxC} title={`${fmtSigned(x.contrib, 1)} points`} /></td>
                  <td className="r small muted">{fmtSigned(x.contrib, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {prev && isNum(prevScore) && hz === 'short' && (
        <div className="small muted" style={{ marginTop: 10 }}>
          Previous reading ({ago(prev.at)}): {fmtSigned(prevScore, 0)} → now {fmtSigned(c.score, 0)}
        </div>
      )}
    </Card>
  );
}

const STATE_TXT: Record<TechSummary['state'], string> = { up: 'Uptrend', down: 'Downtrend', range: 'Range / mixed', unknown: 'Not enough data' };
const stateSig = (s: TechSummary['state']): Signal => (s === 'up' ? 'bullish' : s === 'down' ? 'bearish' : s === 'range' ? 'neutral' : 'unknown');

export function TechCard({ t, name = 'Gold' }: { t: TechSummary; name?: string }) {
  return (
    <Card title="Technical momentum" sub={`${name} · separate from the fundamental bias`}>
      <div className="row between" style={{ marginBottom: 10 }}>
        <Pill signal={stateSig(t.state)}>{STATE_TXT[t.state]}</Pill>
        <Num className="mid" value={t.score} format={(v) => fmtSigned(v, 0)} flash={false} />
      </div>
      <div className="chips">
        {t.frames.map((f) => (
          <span className="chip" key={f.tf} title={`RSI ${isNum(f.rsi) ? f.rsi.toFixed(0) : '—'}`}>
            <span className={`sig ${stateSig(f.state)}`} />{f.tf}
            <span className="faint small">{f.state === 'up' ? 'up' : f.state === 'down' ? 'down' : f.state === 'range' ? 'range' : '—'}</span>
          </span>
        ))}
      </div>
      <p className="explain" style={{ marginTop: 10 }}>{t.note}</p>
    </Card>
  );
}

export function EventCard({ live }: { live: LiveBundle }) {
  const ev = live.eventRisk;
  return (
    <Card title="Event risk" sub="Scheduled catalysts">
      <div className="row between" style={{ marginBottom: 8 }}>
        <StatusBadge level={ev.level} />
      </div>
      <p className="explain">{ev.reason}.</p>
      {ev.next && (
        <div className="small" style={{ marginTop: 10 }}>
          <span className="muted">Next: </span><b>{ev.next.title}</b>
          <div className="muted">{localDateTime(ev.next.time)} · {until(ev.next.time)}</div>
        </div>
      )}
    </Card>
  );
}

export function WhyCard({ live }: { live: LiveBundle }) {
  const w = live.why;
  return (
    <Card title="Why is gold moving?" sub="Today's move against today's driver moves">
      <div className="mid" style={{ marginBottom: 8 }}>{w.headline}</div>
      {w.detail && <p className="explain">{w.detail}</p>}
      <div className="grid" style={{ marginTop: 14, gap: 12 }}>
        <div className="c6">
          <div className="label" style={{ marginBottom: 6 }}>In line with the move</div>
          {w.consistent.length ? <div className="chips">{w.consistent.map((x) => <span className="chip" key={x}>{x}</span>)}</div> : <span className="small faint">No large driver moves</span>}
        </div>
        <div className="c6">
          <div className="label" style={{ marginBottom: 6 }}>Pulling the other way</div>
          {w.against.length ? <div className="chips">{w.against.map((x) => <span className="chip" key={x}>{x}</span>)}</div> : <span className="small faint">None notable</span>}
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="label" style={{ marginBottom: 6 }}>Gold in other currencies today</div>
        <div className="chips">
          {w.crossCcy.map((c) => <span className="chip num" key={c.ccy}>{c.ccy} {fmtSigned(c.pct, 2, '%')}</span>)}
        </div>
      </div>
      {live.narrative.gold.release && (
        <div style={{ marginTop: 14 }}>
          <div className="label" style={{ marginBottom: 6 }}>Today's official release</div>
          <p className="small" style={{ margin: 0 }}>{live.narrative.gold.release} <a className="link-btn" href="#/releases">Details</a></p>
        </div>
      )}
    </Card>
  );
}

export function NarrativeCard({ live, metal }: { live: LiveBundle; metal: Metal }) {
  const n = live.narrative[metal];
  const bias = live[metal].horizons.short.bias;
  const opp: Signal = bias === 'bullish' ? 'bearish' : bias === 'bearish' ? 'bullish' : 'neutral';
  return (
    <Card title="Assessment" sub={n.headline}>
      <p style={{ margin: '0 0 6px' }}>{n.assessment}</p>
      <p className="explain">{n.horizon}</p>
      <div className="grid" style={{ marginTop: 14 }}>
        <div className="c6">
          <div className="label" style={{ marginBottom: 8 }}>{bias === 'neutral' ? 'Pushing up' : 'Supporting the bias'}</div>
          {n.supportive.length ? <ul className="list small">{n.supportive.map((s) => <li key={s}><span className={`sig ${bias}`} />{s}</li>)}</ul> : <span className="small faint">No driver is pushing this way right now.</span>}
        </div>
        <div className="c6">
          <div className="label" style={{ marginBottom: 8 }}>{bias === 'neutral' ? 'Pushing down' : 'Working against it'}</div>
          {n.opposing.length ? <ul className="list small">{n.opposing.map((s) => <li key={s}><span className={`sig ${opp}`} />{s}</li>)}</ul> : <span className="small faint">Nothing material against it right now.</span>}
        </div>
      </div>
      {n.feeders?.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="label" style={{ marginBottom: 6 }}>What fed the core moves</div>
          <ul className="list small">{n.feeders.map((s) => <li key={s}><span className="sig neutral" />{s}</li>)}</ul>
        </div>
      )}
      <hr />
      <div className="grid">
        <div className="c6">
          <div className="label" style={{ marginBottom: 6 }}>What would change the view</div>
          <ul className="list small">{n.invalidation.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
        <div className="c6">
          <div className="label" style={{ marginBottom: 6 }}>What changed</div>
          <p className="small" style={{ margin: 0 }}>{n.changed}</p>
          <p className="small muted" style={{ margin: '8px 0 0' }}>{n.confirmation}</p>
        </div>
      </div>
      {n.caveats.length > 0 && (
        <div className="small muted" style={{ marginTop: 14 }}>{n.caveats.join(' ')}</div>
      )}
    </Card>
  );
}

export function News({ items, limit = 8, title = 'Headlines' }: { items: NewsItem[]; limit?: number; title?: string }) {
  const list = useMemo(() => items.slice(0, limit), [items, limit]);
  const h = useData().live?.health?.Headlines;
  const delayed = h && !h.ok ? `Feed delayed · showing headlines from ${h.at ? ago(h.at) : 'an earlier check'}` : undefined;
  return (
    <Card title={title} sub={delayed}>
      {list.length ? (
        <ul className="list news">
          {list.map((n) => (
            <li key={n.link}>
              <a href={n.link} target="_blank" rel="noopener noreferrer" style={{ flex: 1 }}>
                <div className="nt">{n.title}</div>
                <div className="small faint">{n.source} · {ago(n.time)}</div>
              </a>
              <span className="tag">{n.channel}</span>
            </li>
          ))}
        </ul>
      ) : <Empty>No headlines right now</Empty>}
    </Card>
  );
}

/** Sources that fail for a known, documented reason, with what the page does instead. */
const KNOWN_LIMITS: Record<string, string> = {
  'BLS release calendar': 'bls.gov refuses automated requests; BLS dates beyond this week are estimated until the weekly calendar confirms them.',
};

/** Footer line: how many data sources are reporting, expandable to every source and when it last updated. */
export function SourceStatus() {
  const { live } = useData();
  const rows = Object.entries(live?.health ?? {}).sort(([a], [b]) => a.localeCompare(b));
  if (!rows.length) return null;
  const down = rows.filter(([k, v]) => !v.ok && !KNOWN_LIMITS[k]);
  const known = rows.filter(([k, v]) => !v.ok && KNOWN_LIMITS[k]);
  const summary = down.length
    ? `${down.length} of ${rows.length} data sources delayed: ${down.map(([k]) => k).join(', ')}`
    : `All ${rows.length - known.length} live data sources reporting${known.length ? ` · ${known.length} known limitation` : ''}`;
  return (
    <details className="sources">
      <summary><span className={`dot ${down.length ? 'warn' : 'ok'}`} /> {summary}</summary>
      <ul>
        {rows.map(([k, v]) => (
          <li key={k}>
            <span className={`dot ${v.ok ? 'ok' : KNOWN_LIMITS[k] ? '' : 'warn'}`} />
            <b>{k}</b>
            <span>{v.ok ? `updated ${v.at ? ago(v.at) : '—'}` : KNOWN_LIMITS[k] ?? `not responding; showing data from ${v.at ? ago(v.at) : 'an earlier check'}`}</span>
          </li>
        ))}
      </ul>
      <p>The page keeps showing the last good data from any source that is not responding.</p>
    </details>
  );
}

export function useLive() {
  return useData().live!;
}
