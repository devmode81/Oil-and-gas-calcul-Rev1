import { useMemo } from 'react';
import { useData, usePref, useRoute, useTick } from '../data';
import { YearAhead } from '../components/schedule';
import { localDay, localTime, until } from '../format';
import { Card, Empty, Seg, StatusBadge } from '../components/ui';
import type { CalEvent } from '../../shared/types.ts';

type Imp = 'high' | 'med' | 'all';

function fomcRange(a: string, b: string): string {
  const da = new Date(a + 'T12:00:00Z'), db = new Date(b + 'T12:00:00Z');
  const mon = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const yr = db.getUTCFullYear();
  return mon(da) === mon(db) ? `${da.getUTCDate()}–${db.getUTCDate()} ${mon(db)} ${yr}` : `${da.getUTCDate()} ${mon(da)} – ${db.getUTCDate()} ${mon(db)} ${yr}`;
}
type Region = 'us' | 'all';

export function Calendar() {
  const { live, macro } = useData();
  useTick(30_000);
  const L = live!;
  const [imp, setImp] = usePref<Imp>('calImp', 'med');
  const [region, setRegion] = usePref<Region>('calRegion', 'us');
  const now = Date.now();
  const view = useRoute().split('/')[1] === 'year' ? 'year' : 'week';

  const events = useMemo(() => {
    const keep = (e: CalEvent) =>
      (region === 'all' || e.country === 'USD') &&
      (imp === 'all' || e.impact === 'High' || (imp === 'med' && e.impact === 'Medium') || e.kind === 'fomc');
    return L.calendar.filter(keep).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  }, [L.calendar, imp, region]);

  const nextId = events.find((e) => Date.parse(e.time) > now)?.id;
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of events) {
      const k = new Date(e.time).toLocaleDateString('en-CA');
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()];
  }, [events]);

  const actuals = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of macro?.releases ?? []) if (r.surprise?.title) m.set(`${r.surprise.title}|${r.surprise.at}`, r.surprise.actual);
    return m;
  }, [macro]);

  const fomc = (macro?.fomc ?? []).filter((f) => Date.parse(f.end + 'T21:00:00Z') > now - 86400000).slice(0, 8);
  const ev = L.eventRisk;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Economic Calendar</h1>
          <p>Scheduled releases and central-bank events, in your local time.</p>
        </div>
        <div className="controls">
          <Seg value={view} onChange={(v) => { location.hash = v === 'year' ? '#/calendar/year' : '#/calendar'; }} label="View" options={[{ v: 'week', l: 'This week' }, { v: 'year', l: 'Next 12 months' }]} />
          {view === 'week' && <>
          <Seg value={imp} onChange={setImp} label="Impact" options={[{ v: 'high', l: 'High impact' }, { v: 'med', l: 'High + medium' }, { v: 'all', l: 'All' }]} />
          <Seg value={region} onChange={setRegion} label="Region" options={[{ v: 'us', l: 'US' }, { v: 'all', l: 'All regions' }]} />
          </>}
        </div>
      </div>

      {view === 'year' ? <YearAhead /> : (

      <div className="grid">
        <div className="c8">
          <Card className="pad-0">
            {byDay.length ? (
              <div className="tbl-wrap">
                <table>
                  <thead>
                    <tr><th style={{ width: 92 }}>Time</th>{region === 'all' && <th>Region</th>}<th style={{ width: 18 }} /><th>Event</th><th className="r">Actual</th><th className="r">Forecast</th><th className="r">Previous</th></tr>
                  </thead>
                  {byDay.map(([day, list]) => (
                    <tbody key={day}>
                      <tr><td colSpan={region === 'all' ? 7 : 6} className="day-h">{localDay(list[0].time)}</td></tr>
                      {list.map((e) => {
                        const past = Date.parse(e.time) < now;
                        return (
                          <tr key={e.id} className={`${past ? 'past' : ''} ${e.id === nextId ? 'nextup' : ''}`}>
                            <td className="num small nowrap">{localTime(e.time)}</td>
                            {region === 'all' && <td className="small">{e.country}</td>}
                            <td><span className={`imp ${e.impact}`} title={`${e.impact} impact`} /></td>
                            <td>{e.title}{e.id === nextId && <span className="tag" style={{ marginLeft: 8 }}>{until(e.time)}</span>}</td>
                            <td className="r"><b>{e.actual || actuals.get(`${e.title}|${e.time}`) || ''}</b></td>
                            <td className="r muted">{e.forecast}</td>
                            <td className="r muted">{e.previous}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  ))}
                </table>
              </div>
            ) : <Empty>No events for this filter</Empty>}
          </Card>
          <div className="legend" style={{ marginTop: 10 }}>
            <span><span className="imp High" style={{ marginRight: 6 }} />High impact</span>
            <span><span className="imp Medium" style={{ marginRight: 6 }} />Medium</span>
            <span><span className="imp Low" style={{ marginRight: 6 }} />Low</span>
          </div>
        </div>
        <div className="c4 stack">
          <Card title="Event risk" sub="For the fundamental read">
            <StatusBadge level={ev.level} />
            <p className="explain" style={{ marginTop: 8 }}>{ev.reason}. Around high-impact releases the macro picture can change within minutes; the bias is most reliable away from them.</p>
            {ev.next && <p className="small" style={{ margin: '10px 0 0' }}><b>{ev.next.title}</b><br /><span className="muted">{localDay(ev.next.time)}, {localTime(ev.next.time)} · {until(ev.next.time)}</span></p>}
          </Card>
          <Card title="FOMC meetings">
            {fomc.length ? (
              <table className="small">
                <tbody>
                  {fomc.map((f) => (
                    <tr key={f.end}>
                      <td>{fomcRange(f.start, f.end)}</td>
                      <td className="r muted">{f.sep ? 'Projections' : ''}</td>
                      <td className="r muted">{until(f.end + 'T19:00:00Z')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty />}
          </Card>
        </div>
      </div>
      )}
    </>
  );
}
