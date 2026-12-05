import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createChart, CrosshairMode, LineStyle, type IChartApi, type ISeriesApi, type SeriesType, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { isNum, type Num } from '../../shared/util.ts';
import type { Bar } from '../../shared/types.ts';
import { useTip } from './ui';
import { useTheme } from '../theme';

export type Pt = { time: Time; value: number };
export type Candle = { time: Time; open: number; high: number; low: number; close: number };

export interface SeriesSpec {
  id: string;
  name: string;
  kind: 'line' | 'area' | 'baseline' | 'candles';
  color?: string;
  data: Pt[] | Candle[];
  width?: 1 | 2 | 3;
  fmt?: (v: number) => string;
  hideInLegend?: boolean;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Resolve `var(--x)` to a concrete colour (the chart canvas cannot read CSS variables). */
export const resolveColor = (c: string) => (c.startsWith('var(') ? css(c.slice(4, -1)) || css('--ink-2') : c);

/** Shift unix seconds so the chart's UTC axis shows the viewer's local clock. */
export const localTs = (t: number): UTCTimestamp => (t - new Date(t * 1000).getTimezoneOffset() * 60) as UTCTimestamp;

export function barsToCandles(bars: Bar[], daily = false): Candle[] {
  const out: Candle[] = [];
  let last = -Infinity;
  for (const b of bars) {
    if (![b[1], b[2], b[3], b[4]].every(isNum)) continue;
    const t = daily ? (new Date(b[0] * 1000).toISOString().slice(0, 10) as unknown as number) : localTs(b[0]);
    const key = daily ? Date.parse(String(t)) : (t as number);
    if (key <= last) continue;
    last = key;
    out.push({ time: t as Time, open: b[1], high: b[2], low: b[3], close: b[4] });
  }
  return out;
}

export function seriesPts(dates: string[], values: Num[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < dates.length; i++) if (isNum(values[i])) out.push({ time: dates[i] as Time, value: values[i] as number });
  return out;
}

/** Time-series chart (lightweight-charts) with a crosshair readout of every series. */
export function TimeChart({ series, height = 280, intraday = false, zeroLine = false, fitKey, compact = false }: { series: SeriesSpec[]; height?: number; intraday?: boolean; zeroLine?: boolean; fitKey?: string; compact?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const handles = useRef<Map<string, ISeriesApi<SeriesType>>>(new Map());
  const [hover, setHover] = useState<Record<string, number | null> | null>(null);
  const [hoverTime, setHoverTime] = useState<string | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: css('--ink-3'), fontFamily: css('--sans'), fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--grid') } },
      rightPriceScale: { borderColor: css('--axis'), scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderColor: css('--axis'), timeVisible: intraday, secondsVisible: false, rightOffset: compact ? 0 : 3, fixLeftEdge: compact, fixRightEdge: compact },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: { color: css('--crosshair'), width: 1, style: LineStyle.Dashed, labelBackgroundColor: css('--tip-bg') },
        horzLine: { color: css('--crosshair'), width: 1, style: LineStyle.Dashed, labelBackgroundColor: css('--tip-bg') },
      },
      handleScroll: { vertTouchDrag: false },
    });
    chart.current = c;
    c.subscribeCrosshairMove((p) => {
      if (!p.time || !p.point) { setHover(null); setHoverTime(null); return; }
      const vals: Record<string, number | null> = {};
      handles.current.forEach((s, id) => {
        const d = p.seriesData.get(s) as { value?: number; close?: number } | undefined;
        vals[id] = d ? (d.value ?? d.close ?? null) : null;
      });
      setHover(vals);
      setHoverTime(typeof p.time === 'number'
        ? new Date((p.time as number) * 1000).toLocaleString([], { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
        : new Date(String(p.time) + 'T12:00:00Z').toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }));
    });
    return () => { c.remove(); chart.current = null; handles.current.clear(); };
  }, [height, intraday, compact, theme]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const seen = new Set<string>();
    for (const s of series) {
      seen.add(s.id);
      let h = handles.current.get(s.id);
      const color = resolveColor(s.color ?? 'var(--ink-2)');
      if (!h) {
        if (s.kind === 'candles') {
          h = c.addCandlestickSeries({ upColor: css('--bull'), downColor: css('--bear'), borderVisible: false, wickUpColor: css('--bull'), wickDownColor: css('--bear'), priceLineVisible: false });
        } else if (s.kind === 'area') {
          h = c.addAreaSeries({ lineColor: color, topColor: hexA(color, 0.42), bottomColor: hexA(color, 0.02), lineWidth: s.width ?? 3, priceLineVisible: false });
        } else if (s.kind === 'baseline') {
          h = c.addBaselineSeries({
            baseValue: { type: 'price', price: 0 },
            topLineColor: css('--bull'), topFillColor1: hexA('var(--bull)', 0.32), topFillColor2: hexA('var(--bull)', 0.02),
            bottomLineColor: css('--bear'), bottomFillColor1: hexA('var(--bear)', 0.02), bottomFillColor2: hexA('var(--bear)', 0.32),
            lineWidth: s.width ?? 2, priceLineVisible: false,
          });
        } else {
          h = c.addLineSeries({ color, lineWidth: s.width ?? 2, lineType: 0, priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 4 });
        }
        if (s.fmt) h.applyOptions({ priceFormat: { type: 'custom', formatter: s.fmt } });
        handles.current.set(s.id, h);
        if (zeroLine && s.kind !== 'candles') h.createPriceLine({ price: 0, color: css('--axis'), lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: false, title: '' });
      }
      h.setData(s.data as never);
    }
    handles.current.forEach((h, id) => { if (!seen.has(id)) { c.removeSeries(h); handles.current.delete(id); } });
  }, [series, zeroLine, theme]);

  useEffect(() => { chart.current?.timeScale().fitContent(); }, [fitKey, intraday, height]);

  const lastVals = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const s of series) {
      const d = s.data[s.data.length - 1] as (Pt & Candle) | undefined;
      out[s.id] = d ? (d.value ?? d.close ?? null) : null;
    }
    return out;
  }, [series]);
  const vals = hover ?? lastVals;

  return (
    <div className="chart" style={{ height }}>
      <div className="chart-legend" style={compact ? { display: 'none' } : undefined}>
        {hoverTime && <span>{hoverTime}</span>}
        {series.filter((s) => !s.hideInLegend).map((s) => (
          <span key={s.id}>
            {series.length > 1 && <span className="key" style={{ background: s.kind === 'candles' ? 'var(--ink-2)' : s.color ?? 'var(--ink-2)' }} />}
            {s.name} <b className="num">{isNum(vals[s.id]) ? (s.fmt ? s.fmt(vals[s.id] as number) : (vals[s.id] as number).toFixed(2)) : '—'}</b>
          </span>
        ))}
      </div>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}

function hexA(color: string, a: number): string {
  const c = color.startsWith('var(') ? css(color.slice(4, -1)) : color;
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Column chart for periodic releases: grey history, latest period emphasised, hover readout. */
export function Columns({ points, height = 110, fmtV, label, toned }: { points: { p: string; v: number }[]; height?: number; fmtV: (v: number) => string; label: (p: string) => string; toned?: boolean }) {
  const tip = useTip();
  if (!points.length) return <div style={{ height }} />;
  const vals = points.map((x) => x.v);
  const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
  const span = hi - lo || 1;
  const base = (hi / span) * 100;   // baseline position from top, %
  return (
    <div style={{ position: 'relative', height }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: `${base}%`, height: 1, background: 'var(--axis)' }} />
      <div className={`cols ${toned ? 'toned' : ''}`} style={{ position: 'absolute', inset: 0 }} role="img" aria-label={`History of ${points.length} periods`}>
        {points.map((x, i) => {
          const h = (Math.abs(x.v) / span) * 100;
          const neg = x.v < 0;
          return (
            <div
              key={x.p}
              className={`col ${neg ? 'neg' : ''} ${i === points.length - 1 ? 'last' : ''}`}
              style={{ justifyContent: 'flex-start' }}
              tabIndex={0}
              onMouseMove={(e) => tip.show(e, <><b className="num">{fmtV(x.v)}</b> <span className="muted">{label(x.p)}</span></>)}
              onMouseLeave={tip.hide}
              onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); tip.show({ clientX: r.left, clientY: r.top }, <><b className="num">{fmtV(x.v)}</b> <span className="muted">{label(x.p)}</span></>); }}
              onBlur={tip.hide}
            >
              <i style={{ position: 'absolute', left: 0, right: 0, top: neg ? `${base}%` : `${base - h}%`, height: `${Math.max(h, 0.8)}%` }} />
            </div>
          );
        })}
      </div>
      {tip.node}
    </div>
  );
}

/** Small auto-scaled line for slow-moving levels (unemployment rate, policy rate...). */
export function LineMini({ points, height = 96, fmtV, label }: { points: { p: string; v: number }[]; height?: number; fmtV: (v: number) => string; label: (p: string) => string }) {
  const tip = useTip();
  if (points.length < 2) return <div style={{ height }} />;
  const vals = points.map((x) => x.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const W = 300, H = height;
  const x = (i: number) => (i / (points.length - 1)) * (W - 8) + 4;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * (H - 8) + 4;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const last = points[points.length - 1];
  const show = (e: { clientX: number; clientY: number }, i: number) => tip.show(e, <><b className="num">{fmtV(points[i].v)}</b> <span className="muted">{label(points[i].p)}</span></>);
  return (
    <div style={{ position: 'relative', height }}>
      <span className="tiny faint num" style={{ position: 'absolute', left: 0, top: -4 }}>{fmtV(Math.max(...vals))}</span>
      <span className="tiny faint num" style={{ position: 'absolute', left: 0, bottom: -4 }}>{fmtV(Math.min(...vals))}</span>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: 'block', overflow: 'visible' }}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); show(e, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1))); }}
        onMouseLeave={tip.hide} role="img" aria-label={`History of ${points.length} periods`}>
        <line x1={0} x2={W} y1={H - 1} y2={H - 1} stroke="var(--axis)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke="var(--s1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span style={{ position: 'absolute', left: `calc(${(x(points.length - 1) / W) * 100}% - 5px)`, top: y(last.v) - 5, width: 10, height: 10, borderRadius: '50%', background: 'var(--s1)', boxShadow: '0 0 0 2px var(--surface)' }} />
      {tip.node}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: ReactNode; kind?: 'line' | 'rect' }[] }) {
  return (
    <div className="legend">
      {items.map((it, i) => (
        <span key={i}><span className="key" style={{ background: it.color, height: it.kind === 'rect' ? 8 : 2, width: it.kind === 'rect' ? 8 : 12 }} />{it.label}</span>
      ))}
    </div>
  );
}
