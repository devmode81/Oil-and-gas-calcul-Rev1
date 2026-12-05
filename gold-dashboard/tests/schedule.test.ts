import { describe, expect, it } from 'vitest';
import {
  blsEstimates, buildSchedule, claimsEvents, dropAt, etIso, fedEvents, federalHolidays, fromPublished, ismEvents, nearEvents,
  parseIcs, parseScheduleRows, periodOf, type SchedEvent,
} from '../shared/schedule.ts';
import type { CalEvent } from '../shared/types.ts';

const now = new Date('2026-12-05T10:00:00Z');
const ff = (title: string, time: string, impact = 'High', extra: Partial<CalEvent> = {}): CalEvent =>
  ({ id: `USD|${title}|${time}`, title, country: 'USD', time, impact, forecast: '', previous: '', kind: 'data', ...extra });

describe('schedule rules', () => {
  it('converts New York time across daylight saving', () => {
    expect(etIso('2026-12-04', '08:30')).toBe('2026-12-04T13:30:00.000Z');
    expect(etIso('2027-07-02', '08:30')).toBe('2027-07-02T12:30:00.000Z');
    expect(etIso('2027-03-15', '14:00')).toBe('2027-03-15T18:00:00.000Z');   // the day after the March change
  });

  it('knows the federal holidays', () => {
    const h = federalHolidays(2026);
    expect(h.has('2026-11-26')).toBe(true);    // Thanksgiving
    expect(h.has('2026-07-03')).toBe(true);    // 4 July on a Saturday, observed Friday
    expect(h.has('2026-12-25')).toBe(true);
  });

  it('places payrolls, JOLTS, CPI and PPI by the bureau’s usual timing', () => {
    const est = blsEstimates(new Date('2026-11-01T00:00:00Z'), new Date('2027-02-28T00:00:00Z'));
    const find = (id: string) => est.find((e) => e.id === id)!;
    expect(find('nfp|November 2026').time).toBe('2026-12-04T13:30:00.000Z');   // matches the actual release
    expect(find('nfp|December 2026').time.slice(0, 10)).toBe('2027-01-08');      // not on New Year's Day
    expect(find('jolts|October 2026').time).toBe('2026-12-01T13:30:00.000Z');
    expect(find('cpi|November 2026').time.slice(0, 10)).toBe('2026-12-16');
    expect(find('ppi|November 2026').time.slice(0, 10)).toBe('2026-12-17');
    expect(find('eci|Q4 2026').time.slice(0, 10)).toBe('2027-01-29');
    expect(est.every((e) => e.basis === 'estimate')).toBe(true);
  });

  it('moves weekly claims off a Thursday holiday and ISM off weekends and holidays', () => {
    const c = claimsEvents(new Date('2026-11-20T00:00:00Z'), new Date('2026-12-05T00:00:00Z'));
    expect(c.map((e) => e.time.slice(0, 10))).toEqual(['2026-11-25', '2026-12-03']);
    const ism = ismEvents(new Date('2027-01-01T00:00:00Z'), new Date('2027-01-31T00:00:00Z'));
    expect(ism.find((e) => e.def === 'ism_m')!.time).toBe('2027-01-04T15:00:00.000Z');
  });

  it('derives FOMC minutes and the Beige Book from the meeting dates', () => {
    const ev = fedEvents([{ start: '2027-01-26', end: '2027-01-27', sep: false }]);
    expect(ev.map((e) => [e.def, e.time])).toEqual([
      ['fomc', '2027-01-27T19:00:00.000Z'], ['minutes', '2027-02-17T19:00:00.000Z'], ['beige', '2027-01-13T19:00:00.000Z'],
    ]);
  });
});

describe('publisher calendars', () => {
  it('reads iCalendar feeds in New York time', () => {
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;TZID=US-Eastern:20270108T083000\r\nSUMMARY:Employment Situation for December 2026\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20270113\r\nSUMMARY:Consumer Price Index for December 2026\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const items = parseIcs(ics);
    expect(items[0]).toEqual({ title: 'Employment Situation for December 2026', time: '2027-01-08T13:30:00.000Z' });
    expect(items[1].allDay).toBe(true);
    const ev = fromPublished(items);
    expect(ev.map((e) => e.id)).toEqual(['nfp|December 2026', 'cpi|December 2026']);
  });

  it('reads table-style schedules', () => {
    const html = '<table><tr><th>Release</th><th>Date</th><th>Time</th></tr><tr><td><a href="#">Advance Monthly Sales for Retail and Food Services</a></td><td>January 15, 2027</td><td>8:30 AM</td></tr><tr><td>New Residential Sales</td><td>Jan. 27, 2027</td><td>10:00 a.m.</td></tr></table>';
    const ev = fromPublished(parseScheduleRows(html));
    expect(ev.map((e) => [e.def, e.time])).toEqual([['retail', '2027-01-15T13:30:00.000Z'], ['newhome', '2027-01-27T15:00:00.000Z']]);
  });

  it('reads periods and editions from titles', () => {
    expect(periodOf('GDP (Advance Estimate), 4th Quarter and Year 2026')).toBe('Q4 2026 (advance)');
    expect(periodOf('U.S. International Trade in Goods and Services, December and Annual 2026')).toBe('December 2026');
    const gdp = fromPublished([{ title: 'GDP (Advance Estimate), 4th Quarter and Year 2026', time: '2027-01-28T13:30:00.000Z' }])[0];
    expect(gdp.impact).toBe('High');
  });
});

describe('reconciling and the dashboard window', () => {
  const rules = blsEstimates(new Date('2026-11-25T00:00:00Z'), new Date('2027-01-31T00:00:00Z'));

  it('confirms estimates from the weekly calendar and adds uncovered events', () => {
    const weekly = [ff('CPI m/m', '2026-12-15T08:30:00-05:00', 'High', { forecast: '0.3%' }), ff('Fed Chair Powell Testifies', '2026-12-08T10:00:00-05:00')];
    const ev = buildSchedule({ published: [], rules, weekly, prev: {}, now });
    const cpi = ev.find((e) => e.id === 'cpi|November 2026')!;
    expect(cpi.time).toBe('2026-12-15T13:30:00.000Z');   // corrected from the estimated 16th
    expect(cpi.basis).toBe('weekly');
    expect(cpi.forecast).toBe('CPI m/m: 0.3%');
    expect(cpi.moved).toBeUndefined();                     // confirming an estimate is not a change
    expect(ev.find((e) => e.title === 'Fed Chair Powell Testifies')).toMatchObject({ def: 'other', agency: 'Federal Reserve', impact: 'High' });
  });

  it('remembers a changed date', () => {
    const pub: SchedEvent[] = [{ id: 'pce|November 2026', def: 'pce', title: 'PCE', agency: 'BEA', impact: 'High', time: '2026-12-23T13:30:00.000Z', basis: 'published' }];
    const ev = buildSchedule({ published: pub, rules: [], weekly: [], prev: { 'pce|November 2026': { time: '2026-12-22T13:30:00.000Z', basis: 'published' } }, now });
    expect(ev[0].moved).toEqual({ from: '2026-12-22T13:30:00.000Z', seen: now.toISOString() });
  });

  it('shows events from three days before and drops them after release', () => {
    const mk = (impact: SchedEvent['impact'], time: string): SchedEvent => ({ id: impact + time, def: 'x', title: 'x', agency: 'BLS', impact, time, basis: 'published' });
    const nfp = mk('High', '2026-12-04T13:30:00.000Z'), claims = mk('Medium', '2026-12-03T13:30:00.000Z');
    expect(new Date(dropAt(nfp)).toISOString()).toBe('2026-12-04T22:00:00.000Z');   // high impact: held to the New York close
    expect(new Date(dropAt(claims)).toISOString()).toBe('2026-12-03T16:30:00.000Z'); // others: three hours
    const at = (iso: string) => nearEvents([nfp, claims], Date.parse(iso)).length;
    expect(at('2026-12-01T13:00:00Z')).toBe(1);   // claims within three days, payrolls not yet
    expect(at('2026-12-03T15:00:00Z')).toBe(2);
    expect(at('2026-12-04T21:00:00Z')).toBe(1);
    expect(at('2026-12-04T22:30:00Z')).toBe(0);
  });
});
