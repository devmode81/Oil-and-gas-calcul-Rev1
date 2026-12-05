import { useMemo } from 'react';
import { useData, usePref, useTick } from '../data';
import { ago, localDay, localTime, until } from '../format';
import { Card, Empty, Seg, VerdictBadge } from './ui';
import { LOOKAHEAD_MS, dropAt, nearEvents, type Impact, type SchedEvent } from '../../shared/schedule.ts';

/** Publisher name for display; the weekly feed's catch-all becomes the real source where the title names it. */
export const agencyName = (e: { agency: string; title: string }) =>
  e.agency !== 'Other' ? e.agency : /UoM|Michigan/i.test(e.title) ? 'Univ. of Michigan' : /Conference Board|CB /i.test(e.title) ? 'Conference Board' : '—';

const IMP_CLASS: Record<Impact, string> = { High: 'hi', Medium: 'md', Low: 'lo' };

/** Market impact: red high, yellow medium, grey low, always with the word. */
export function ImpactChip({ impact, small }: { impact: Impact; small?: boolean }) {
  return <span className={`impact ${IMP_CLASS[impact]} ${small ? 'sm' : ''}`}><span className="d" aria-hidden />{impact}</span>;
}

const yearOf = (iso: string) => new Date(iso).getFullYear();
const dayLabel = (iso: string) => `${localDay(iso)}${yearOf(iso) !== new Date().getFullYear() ? ` ${yearOf(iso)}` : ''}`;

function BasisNote({ e }: { e: SchedEvent }) {
  if (e.moved) return <span className="tag warn" title={`Previously ${localDay(e.moved.from)}, ${localTime(e.moved.from)}`}>moved from {localDay(e.moved.from)}</span>;
  if (e.basis === 'estimate') return <span className="tag" title="From the bureau's usual timing; confirmed by the weekly calendar in the week it is due">estimated</span>;
  if (e.basis === 'weekly') return <span className="tag" title="Confirmed by this week's calendar">confirmed</span>;
  return null;
}

/** Main dashboard strip: releases due within three days, kept until their hold ends after release. */
export function ComingUp() {
  const { schedule, reports } = useData();
  useTick(30_000);
  const now = Date.now();
  const items = useMemo(() => (schedule ? nearEvents(schedule.events, now) : []), [schedule, now]);
  if (!schedule) return null;
  const nextBig = schedule.events.find((e) => e.impact === 'High' && Date.parse(e.time) - now > LOOKAHEAD_MS);
  const verdictOf = (e: SchedEvent) => {
    if (!e.report || !reports) return null;
    const r = reports.reports.find((x) => x.id === e.report && x.releasedAt && Math.abs(Date.parse(x.releasedAt) - Date.parse(e.time)) < 36e5 * 12);
    return r ? r : null;
  };
  return (
    <Card className="coming" title="Coming up" sub="Releases due in the next three days, colour-coded by likely market impact" right={<a className="small" href="#/calendar/year">Full year →</a>}>
      {items.length ? (
        <div className="coming-grid">
          {items.map((e) => {
            const t = Date.parse(e.time);
            const out = t <= now;
            const r = out ? verdictOf(e) : null;
            return (
              <div key={e.id} className={`coming-item ${IMP_CLASS[e.impact]} ${out ? 'out' : ''}`}>
                <div className="row between" style={{ gap: 8 }}>
                  <ImpactChip impact={e.impact} small />
                  <span className={`small num ${out ? '' : 'muted'}`}>{out ? `Released ${ago(e.time, now)}` : until(e.time, now)}</span>
                </div>
                <div className="ci-title">{e.title}{e.period ? <span className="muted"> · {e.period}</span> : null}</div>
                <div className="small muted">{localDay(e.time)}, {localTime(e.time)} · {agencyName(e)}</div>
                {out && r ? (
                  <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                    <a className="small" href={`#/releases/${r.id}`}>Read: {r.stance.toLowerCase()}</a>
                    {r.reaction?.window ? <VerdictBadge v={r.reaction.verdict} small /> : null}
                  </div>
                ) : e.actual ? <div className="small" style={{ marginTop: 6 }}>Actual <b>{e.actual}</b>{e.forecast ? <span className="muted"> · forecast {e.forecast.split(': ').pop()}</span> : null}</div>
                  : e.forecast ? <div className="small muted" style={{ marginTop: 6 }}>Forecast {e.forecast}</div> : null}
                {!out && (e.basis === 'estimate' || e.moved) ? <div style={{ marginTop: 6 }}><BasisNote e={e} /></div> : null}
                {out ? <div className="tiny faint" style={{ marginTop: 6 }}>Leaves this list {localTime(new Date(dropAt(e)).toISOString())}</div> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>
          No scheduled releases in the next three days.{nextBig ? <> Next high-impact: <b>{nextBig.title}</b>, {dayLabel(nextBig.time)} ({until(nextBig.time, now)}).</> : null}
        </p>
      )}
    </Card>
  );
}

type Imp = 'high' | 'med' | 'all';

/** Calendar page: the next twelve months. */
export function YearAhead() {
  const { schedule } = useData();
  useTick(60_000);
  const [imp, setImp] = usePref<Imp>('yearImp', 'med');
  const now = Date.now();
  const months = useMemo(() => {
    const keep = (e: SchedEvent) => imp === 'all' || e.impact === 'High' || (imp === 'med' && e.impact === 'Medium');
    const m = new Map<string, SchedEvent[]>();
    for (const e of schedule?.events ?? []) {
      if (!keep(e) || Date.parse(e.time) < now - 2 * 86400e3) continue;
      const k = new Date(e.time).toLocaleDateString([], { month: 'long', year: 'numeric' });
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()];
  }, [schedule, imp, now]);
  if (!schedule) return <Card><Empty /></Card>;
  const nextId = schedule.events.find((e) => Date.parse(e.time) > now)?.id;

  return (
    <div className="grid">
      <div className="c8">
        <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
          <span className="small muted">{months.reduce((n, [, l]) => n + l.length, 0)} releases through {new Date(schedule.through).toLocaleDateString([], { month: 'long', year: 'numeric' })}, in your local time</span>
          <Seg value={imp} onChange={setImp} label="Impact" options={[{ v: 'high', l: 'High' }, { v: 'med', l: 'High + medium' }, { v: 'all', l: 'All' }]} />
        </div>
        <Card className="pad-0">
          <div className="tbl-wrap">
            <table className="year">
              <thead><tr><th>Date</th><th>Time</th><th>Impact</th><th>Release</th><th className="hide-sm">From</th><th /></tr></thead>
              {months.map(([month, list]) => (
                <tbody key={month}>
                  <tr><td colSpan={6} className="day-h">{month}</td></tr>
                  {list.map((e) => {
                    const t = Date.parse(e.time);
                    const soon = t > now && t - now <= LOOKAHEAD_MS;
                    const past = t <= now;
                    return (
                      <tr key={e.id} className={`${past ? 'past' : ''} ${soon ? `soon ${IMP_CLASS[e.impact]}` : ''} ${e.id === nextId ? 'nextup' : ''}`}>
                        <td className="nowrap small">{localDay(e.time)}</td>
                        <td className="nowrap small num">{localTime(e.time)}</td>
                        <td><ImpactChip impact={e.impact} small /></td>
                        <td>
                          {e.report ? <a href={`#/releases/${e.report}`}>{e.title}</a> : e.title}
                          {e.period ? <span className="small muted"> · {e.period}</span> : null}
                          {soon ? <span className="tag" style={{ marginLeft: 8 }}>{until(e.time, now)}</span> : null}
                        </td>
                        <td className="small muted nowrap hide-sm">{agencyName(e)}</td>
                        <td className="r nowrap"><BasisNote e={e} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      </div>
      <div className="c4 stack aside-sticky">
        <Card title="Impact colours">
          <div className="stack" style={{ gap: 8 }}>
            <span className="row" style={{ gap: 10 }}><ImpactChip impact="High" /><span className="small muted">Payrolls, CPI, PCE, advance GDP, Fed decisions</span></span>
            <span className="row" style={{ gap: 10 }}><ImpactChip impact="Medium" /><span className="small muted">PPI, JOLTS, retail sales, claims, ISM, minutes</span></span>
            <span className="row" style={{ gap: 10 }}><ImpactChip impact="Low" /><span className="small muted">Housing, durable goods, trade, Beige Book</span></span>
          </div>
          <p className="explain" style={{ marginTop: 10 }}>Releases due within three days are highlighted here and shown on the Command Centre. They leave it three hours after release; high-impact releases stay until the New York close, when the market check on them is complete.</p>
        </Card>
        <Card title="Keeping dates current" sub={`Rebuilt hourly · last ${ago(schedule.generatedAt, now)}`}>
          <table className="small">
            <tbody>
              {schedule.sources.map((s) => (
                <tr key={s.id}>
                  <td><span className={`dot ${s.ok ? 'ok' : 'off'}`} aria-hidden /> {s.name}</td>
                  <td className="r muted nowrap">{s.ok ? (s.through ? `to ${new Date(s.through).toLocaleDateString([], { month: 'short', year: 'numeric' })}` : '') : 'unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="explain" style={{ marginTop: 10 }}>Publisher calendars are re-read at least daily and checked every hour against this week's calendar, which confirms times and catches late changes. Any date that moves is flagged for 30 days. Dates marked “estimated” follow the publisher's usual timing until confirmed.</p>
        </Card>
      </div>
    </div>
  );
}

