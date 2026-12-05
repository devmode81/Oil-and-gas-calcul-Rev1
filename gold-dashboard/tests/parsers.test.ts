import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseBls, parseCftc, parseCnbc, parseDbnomics, parseEffr, parseFomc, parseForexFactory, parseRss, unwrapLink,
  parseTreasuryCsv, parseYahooBars, parseYahooSpark, classifyHeadline, parseEpu,
} from '../shared/parsers.ts';

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const js = (f: string) => JSON.parse(fx(f));

describe('parsers on real captured responses', () => {
  it('CNBC live quotes', () => {
    const q = parseCnbc(js('cnbc.json'));
    expect(q['XAU='].last).toBeCloseTo(3790.05);
    expect(q['US10Y'].last).toBeCloseTo(5.016);
    expect(q['US10Y'].prev).toBeCloseTo(5.076);
    expect(q['.SPX'].last).toBeCloseTo(7297.07);
    expect(q['.DXY'].day).toBe('2026-12-04');
    expect(q['US2Y'].day).toBe('2026-12-04');
  });
  it('Treasury nominal and real curves', () => {
    const n = parseTreasuryCsv(fx('treasury_nom.csv'));
    const r = parseTreasuryCsv(fx('treasury_real.csv'));
    const lastN = n[n.length - 1], lastR = r[r.length - 1];
    expect(lastN.date).toBe('2026-12-03');
    expect(lastN.vals['2YR']).toBeCloseTo(4.86);
    expect(lastN.vals['10YR']).toBeCloseTo(5.08);
    expect(lastR.vals['10YR']).toBeCloseTo(2.95);
    expect(n[0].date < lastN.date).toBe(true);
  });
  it('NY Fed EFFR with target range', () => {
    const e = parseEffr(js('effr.json'));
    const last = e[e.length - 1];
    expect(last.date).toBe('2026-12-03');
    expect(last.rate).toBeCloseTo(3.89);
    expect(last.lo).toBeCloseTo(3.75);
    expect(last.hi).toBeCloseTo(4.0);
  });
  it('BLS monthly series', () => {
    const b = parseBls(js('bls_ahe.json'))['CES0500000003'];
    expect(b[b.length - 1]).toMatchObject({ p: '2026-11', v: 38.1, prelim: true });
    expect(b.length).toBeGreaterThan(20);
  });
  it('DBnomics BEA series', () => {
    const g = parseDbnomics(js('dbn_gdp.json'));
    expect(g[g.length - 1]).toEqual({ p: '2026-Q3', v: 4.3 });
    const p = parseDbnomics(js('dbn_pce.json'));
    expect(p[p.length - 1].p).toBe('2026-10');
  });
  it('CFTC managed money', () => {
    const c = parseCftc(js('cftc.json'));
    expect(c[c.length - 1]).toEqual({ date: '2026-12-01', long: 120824, short: 28530, oi: 349733 });
  });
  it('ForexFactory calendar', () => {
    const ev = parseForexFactory(js('ff.json'));
    const nfp = ev.find((e) => e.title === 'Non-Farm Employment Change')!;
    expect(nfp).toMatchObject({ country: 'USD', impact: 'High', forecast: '92K', kind: 'data' });
    expect(ev.length).toBeGreaterThan(50);
  });
  it('Google News RSS', () => {
    const items = parseRss(fx('gnews.xml'));
    expect(items.length).toBe(8);
    expect(items[0].title.length).toBeGreaterThan(10);
    expect(items[0].source.length).toBeGreaterThan(1);
    expect(items[0].title.endsWith(` - ${items[0].source}`)).toBe(false);
  });
  it('Bing News RSS: source tag and redirect links', () => {
    // shape of a Bing News RSS item (synthetic sample, not a captured feed)
    const xml = `<rss><channel><item><title>Gold steadies as dollar eases</title>
      <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=x&amp;url=https%3a%2f%2fexample.com%2fgold-story&amp;c=1&amp;mkt=en-us</link>
      <description>…</description><pubDate>Sat, 05 Dec 2026 16:30:00 GMT</pubDate><News:Source>Example Wire</News:Source></item></channel></rss>`;
    const [it0] = parseRss(xml);
    expect(it0).toMatchObject({ title: 'Gold steadies as dollar eases', link: 'https://example.com/gold-story', source: 'Example Wire', time: '2026-12-05T16:30:00.000Z' });
    expect(unwrapLink('https://example.com/a')).toBe('https://example.com/a');
  });
  it('FOMC calendar 2026–2027', () => {
    const f = parseFomc(fx('fomc.html'));
    expect(f.find((x) => x.end === '2026-12-09')).toBeTruthy();
    expect(f.find((x) => x.end === '2026-03-18')?.sep).toBe(true);
    expect(f.find((x) => x.end === '2027-01-27')).toBeTruthy();
    expect(f.length).toBeGreaterThanOrEqual(16);
  });
  it('Yahoo spark and chart', () => {
    const s = parseYahooSpark(js('yahoo_spark_1mo.json'));
    expect(Object.keys(s).sort()).toEqual(['CNH=X', 'DX-Y.NYB', 'GLD', '^TNX'].sort());
    expect(s.GLD.dates.length).toBe(s.GLD.close.length);
    expect(new Set(s.GLD.dates).size).toBe(s.GLD.dates.length);
    const b = parseYahooBars(js('yahoo_chart_gc_5m.json'));
    expect(b.bars.length).toBeGreaterThan(50);
    expect(b.bars[0].length).toBe(6);
  });
  it('EPU daily csv and headline channels', () => {
    const e = parseEpu('day,month,year,daily_policy_index\n3,12,2026,189.63\n4,12,2026,238.35\n', '2026-01-01');
    expect(e).toEqual([{ date: '2026-12-03', v: 189.63 }, { date: '2026-12-04', v: 238.35 }]);
    expect(classifyHeadline('Gold rises as Fed rate cut bets build')).toBe('Fed & rates');
    expect(classifyHeadline('Central bank gold buying hits record')).toBe('Central banks');
  });
});

import { isNoiseHeadline } from '../shared/parsers.ts';
describe('headline filter', () => {
  it('drops local retail price pages and keeps market news', () => {
    expect(isNoiseHeadline('Gold Rate Today in Lucknow (05 Dec 2026)')).toBe(true);
    expect(isNoiseHeadline('Gold price in Bangladesh jumps Tk 6,823 to Tk 209,427 per Bhori')).toBe(true);
    expect(isNoiseHeadline('Mackay Gold & Silver Corp. (MACK.V) Stock Price, News, Quote & History')).toBe(true);
    expect(isNoiseHeadline('Silver Rate Today 05 Dec 2026 - Live Silver Prices Per 10gm & kg')).toBe(true);
    expect(isNoiseHeadline('Gold steadies as traders await Fed decision; dollar firms')).toBe(false);
    expect(isNoiseHeadline('Gold prices rise, while silver prices fall on commodity markets')).toBe(false);
  });
});
