import { useEffect, useId, useRef, useState, type ReactNode, type MouseEvent as RMouseEvent } from 'react';
import { reducedMotion } from '../theme';
import { createPortal } from 'react-dom';
import { IND } from '../../shared/registry.ts';
import { isNum, type Num } from '../../shared/util.ts';
import type { IndicatorReading, Signal } from '../../shared/types.ts';
import { cap, fmtChg, fmtInd, shortDate } from '../format';

export function Card({ title, sub, right, children, className = '', dim }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; dim?: boolean }) {
  return (
    <section className={`card ${className} ${dim ? 'dim' : ''}`}>
      {(title || right) && (
        <div className="card-h">
          <div>
            {title && <h2>{title}</h2>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * A figure that moves like a trading app: on a new value it counts to it (ease-out, ~0.6 s) and briefly flashes
 * the direction of the change. Formatting is the caller's, so units and decimals never change mid-count.
 */
export function Num({ value, format, className = '', flash = true }: { value: number | null | undefined; format: (v: number) => string; className?: string; flash?: boolean }) {
  const [shown, setShown] = useState<number | null>(isNum(value) ? value : null);
  const [dir, setDir] = useState<'' | 'up' | 'down'>('');
  const from = useRef<number | null>(isNum(value) ? value : null);
  useEffect(() => {
    if (!isNum(value)) { setShown(null); from.current = null; return; }
    const start = from.current;
    from.current = value;
    if (!isNum(start) || start === value) { setShown(value); return; }
    let t = 0;
    if (flash) { setDir(value > start ? 'up' : 'down'); t = window.setTimeout(() => setDir(''), 1100); }
    if (reducedMotion()) { setShown(value); return () => window.clearTimeout(t); }
    let raf = 0;
    const t0 = performance.now(), dur = 650;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      setShown(k >= 1 ? value : start + (value - start) * (1 - Math.pow(2, -10 * k)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(t); };
  }, [value, flash]);
  return <span className={`num ${className} ${dir ? `flash-${dir}` : ''}`}>{isNum(shown) ? format(shown) : '—'}</span>;
}

export function Pill({ signal, children, lg, lean }: { signal: Signal | string; children?: ReactNode; lg?: boolean; lean?: 'bullish' | 'bearish' | null }) {
  return (
    <span className={`pill ${signal} ${lg ? 'lg' : ''} ${lean ? `lean-${lean}` : ''}`}>
      <span className="dot" />
      {children ?? cap(signal === 'unknown' ? 'no data' : signal)}
    </span>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} className={o.v === value ? 'on' : ''} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

/** Direction arrow + signed change. `semantic` colours the arrow (only when up = good for the metal). */
export function Delta({ v, text, semantic = false }: { v: number | null | undefined; text: string; semantic?: boolean }) {
  const dir = !isNum(v) || v === 0 ? 'flat' : v > 0 ? 'up' : 'down';
  const cls = semantic ? dir : dir === 'flat' ? 'flat' : `n-${dir}`;
  return (
    <span className="delta num">
      <span className={`arr ${cls}`} aria-hidden>{dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■'}</span>
      {text}
    </span>
  );
}

// ---------- hover tooltip ----------

export function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (e: RMouseEvent | { clientX: number; clientY: number }, body: ReactNode) => setTip({ x: e.clientX, y: e.clientY, body });
  const hide = () => setTip(null);
  const node = tip
    ? createPortal(
        <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 290), top: tip.y + 16 }}>{tip.body}</div>,
        document.body,
      )
    : null;
  return { node, show, hide };
}

// ---------- sparkline ----------

export function Spark({ values, dates, width = 160, height = 34, color = 'var(--ink-2)', fmtV }: { values: Num[]; dates?: string[]; width?: number; height?: number; color?: string; fmtV?: (v: number) => string }) {
  const tip = useTip();
  const gid = `sp${useId().replace(/:/g, '')}`;
  const pts = values.map((v, i) => (isNum(v) ? [i, v] : null)).filter(Boolean) as [number, number][];
  if (pts.length < 2) return <svg width={width} height={height} />;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const pad = 5;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  const y = (v: number) => (hi === lo ? height / 2 : pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2));
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  const onMove = (e: RMouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (values.length - 1));
    let k = i;
    while (k > 0 && !isNum(values[k])) k--;
    const v = values[k];
    if (!isNum(v)) return;
    tip.show(e, <><b className="num">{fmtV ? fmtV(v) : v.toFixed(2)}</b>{dates?.[k] && <span className="muted"> · {shortDate(dates[k])}</span>}</>);
  };
  return (
    <>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" onMouseMove={onMove} onMouseLeave={tip.hide} style={{ display: 'block', overflow: 'visible' }} aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.22} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient>
        </defs>
        <path d={`${d}L${x(last[0]).toFixed(1)},${height}L${x(pts[0][0]).toFixed(1)},${height}Z`} fill={`url(#${gid})`} stroke="none" />
        <path className="spark-line" d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <circle cx={x(last[0])} cy={y(last[1])} r={3.5} fill={color} stroke="var(--surface)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      {tip.node}
    </>
  );
}

// ---------- score scale (−100..100) ----------

export function ScoreScale({ score, labels = ['−100 bearish', 'neutral', 'bullish +100'] }: { score: number; labels?: [string, string, string] }) {
  const left = ((Math.max(-100, Math.min(100, score)) + 100) / 200) * 100;
  return (
    <div>
      <div className="scale" role="img" aria-label={`Score ${score.toFixed(0)} on a scale from ${labels[0]} to ${labels[2]}`}>
        <div className="zone" />
        <div className="mark" style={{ left: `${left}%` }} />
      </div>
      <div className="scale-ticks"><span>{labels[0]}</span><span>{labels[1]}</span><span>{labels[2]}</span></div>
    </div>
  );
}

export function Meter({ value, max = 100, color }: { value: number; max?: number; color?: string }) {
  return <div className="meter" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}><span style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} /></div>;
}

/** Diverging bar for a value in −max..max (positive = bullish blue to the right). */
export function DBar({ v, max = 1, title }: { v: number | null; max?: number; title?: string }) {
  const w = isNum(v) ? Math.min(50, (Math.abs(v) / max) * 50) : 0;
  return (
    <div className="dbar" title={title}>
      <div className="axis" />
      {isNum(v) && v !== 0 && <div className={`fill ${v > 0 ? 'pos' : 'neg'}`} style={{ width: `${w}%` }} />}
    </div>
  );
}

export function StatusBadge({ level }: { level: 'Low' | 'Elevated' | 'High' }) {
  return (
    <span className={`status-badge ${level}`}>
      <span className="ic" aria-hidden>{level === 'Low' ? '✓' : '!'}</span>
      {level}
    </span>
  );
}

const VERDICT_TONE: Record<string, 'good' | 'warn' | 'bad' | 'none'> = {
  Consistent: 'good', 'As expected': 'good', 'Partly consistent': 'warn', Mixed: 'warn', Muted: 'warn',
  'Bigger than implied': 'warn', Inconsistent: 'bad', 'Awaiting reaction': 'none', 'Not tracked': 'none',
};
const VERDICT_ICON = { good: '✓', warn: '!', bad: '✕', none: '–' };

/** Market check verdict: status colour always paired with an icon and the label. */
export function VerdictBadge({ v, small }: { v: string | null | undefined; small?: boolean }) {
  const label = v ?? 'Not tracked';
  const tone = VERDICT_TONE[label] ?? 'none';
  return (
    <span className={`status-badge v-${tone} ${small ? 'sm' : ''}`}>
      <span className="ic" aria-hidden>{VERDICT_ICON[tone]}</span>
      {label}
    </span>
  );
}

/** Report stance in gold terms: dovish = supportive (blue), hawkish = headwind (red). */
export const stanceSignal = (stance: string): Signal => (/dovish/i.test(stance) ? 'bullish' : /hawkish/i.test(stance) ? 'bearish' : 'neutral');

// ---------- indicator tile ----------

export function Tile({ r, signal, dates, label }: { r: IndicatorReading | undefined; signal?: Signal; dates?: string[]; label?: string }) {
  if (!r) return null;
  const def = IND[r.id];
  const name = label ?? def?.short ?? r.id;
  const sparkDates = dates ? dates.slice(-r.spark.length) : undefined;
  return (
    <div className={`tile ${signal ?? ''}`} title={def?.explain}>
      <div className="t-top">
        <span className="t-name">{name}</span>
        {signal && <span className={`sig ${signal}`} title={`For gold: ${signal}`} aria-label={`For gold: ${signal}`} />}
      </div>
      <div className="t-row">
        <Num className="t-val" value={r.value} format={(v) => fmtInd(r.id, v)} />
        <Delta v={r.d1} text={fmtChg(r.id, r.d1)} />
      </div>
      <Spark values={r.spark} dates={sparkDates} fmtV={(v) => fmtInd(r.id, v)} color={signal === 'bullish' ? 'var(--bull)' : signal === 'bearish' ? 'var(--bear)' : 'var(--spark)'} />
      <div className="t-row">
        <span className="t-stale">{r.stale ? `as of ${r.asOf ? shortDate(r.asOf) : '—'}` : '5d ' + fmtChg(r.id, r.d5)}</span>
        <span className="t-stale">20d {fmtChg(r.id, r.d20)}</span>
      </div>
    </div>
  );
}

export function Empty({ children = 'Waiting for data…' }: { children?: ReactNode }) {
  return <div className="empty">{children}</div>;
}
