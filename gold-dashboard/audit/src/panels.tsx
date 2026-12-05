// Diagnostic panels: the data and calculation inputs behind each major dashboard component.
// They show values exactly as published. Where the app computes something in the browser, the panel calls the
// same shared function the app calls (pure functions, no side effects) and labels the result "computed here".
import { useMemo, useState, type ReactNode } from 'react';
import type { ChartsBundle, DailyBundle, HistoryBundle, LiveBundle, MacroBundle, ReportsBundle, Bar } from '../../shared/types.ts';
import type { ScheduleBundle } from '../../shared/schedule.ts';
import { dropAt, nearEvents, LOOKAHEAD_MS, HOLD_MS } from '../../shared/schedule.ts';
import { buildScorecard } from '../../shared/scorecard.ts';
import { seasonRead, MONTH_NAMES } from '../../shared/seasonality.ts';
import { resampleHours } from '../../shared/technical.ts';
import { ema, sma } from '../../shared/util.ts';
import { BIAS_THRESHOLD, CORE7, FEEDERS, IND, LEAN_THRESHOLD, MODELS, type HorizonId, type Metal } from '../../shared/registry.ts';
import { CORE_KEYS } from '../../shared/reports.ts';
import { CONFIRM_CAP_BELOW, HIGH_CONF } from '../../shared/engine.ts';
import type { FileMeta } from './loader';
import { FILES } from '../inventory.mjs';

// ---------- small display helpers ----------

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const n = (v: unknown, d = 2) => (isNum(v) ? v.toFixed(d) : v === null || v === undefined ? '—' : String(v));
const sgn = (v: unknown, d = 2) => (isNum(v) ? `${v > 0 ? '+' : ''}${v.toFixed(d)}` : '—');
export function age(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return '—';
  const a = Math.abs(s), suf = s >= 0 ? 'ago' : 'from now';
  return a < 90 ? `${a}s ${suf}` : a < 5400 ? `${Math.round(a / 60)} min ${suf}` : a < 172800 ? `${(a / 3600).toFixed(1)} h ${suf}` : `${(a / 86400).toFixed(1)} d ${suf}`;
}
export const when = (iso: string | null | undefined) => (iso ? `${iso} (${age(iso)})` : '—');

export function Section({ title, sub, children, open = true }: { title: string; sub?: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="box" open={open}>
      <summary><h3>{title}</h3>{sub && <span className="hint"> {sub}</span>}</summary>
      <div className="box-body">{children}</div>
    </details>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return <table className="kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>;
}

export function T({ head, rows, mono = true }: { head: string[]; rows: ReactNode[][]; mono?: boolean }) {
  return (
    <div className="tbl-wrap">
      <table className={`grid-t ${mono ? 'mono' : ''}`}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const Src = ({ p }: { p: string }) => <code className="src">{p}</code>;
const Computed = () => <span className="badge">computed here with the app's own code</span>;
const Check = ({ ok, children }: { ok: boolean; children: ReactNode }) => <span className={ok ? 'ok' : 'warn'}>{ok ? '✓' : '!'} {children}</span>;

// ---------- 1. data freshness and source health ----------

export function FreshnessPanel({ meta, data, loadedAt }: { meta: Record<string, FileMeta>; data: Record<string, unknown>; loadedAt: string }) {
  const live = data.live as LiveBundle | undefined;
  const sched = data.schedule as ScheduleBundle | undefined;
  const man = data.manifest as { v?: string; js?: string; css?: string } | undefined;
  return (
    <>
      <Section title="Data files" sub={`read by this console at ${loadedAt}; plain GET, no credentials`}>
        <T head={['File', 'HTTP', 'Read in', 'Size', 'Storage last-modified', 'generatedAt (inside the file)', 'Age', 'Written by', 'App re-reads', 'Redacted']}
          rows={FILES.map((f) => {
            const m = meta[f.id];
            return [<b>{f.path}</b>, m?.ok ? m.status : <span className="warn">{m?.error ?? 'not read'}</span>, m ? `${m.ms} ms` : '—',
              m?.bytes ? `${(m.bytes / 1024).toFixed(1)} KB` : '—', m?.lastModified ?? '—', m?.generatedAt ?? '—', age(m?.generatedAt ?? null), f.writtenBy, f.appPoll,
              m ? (m.redactions.length ? <span className="warn">{m.redactions.length}</span> : '0') : '—'];
          })} />
        <p className="hint">Redacted counts any field that looked like a credential and was masked before display. It should be 0; the published files carry no keys.</p>
      </Section>
      {man && <Section title="Deployed app build" sub="app/manifest.json"><KV rows={[['Version', <b>{man.v}</b>], ['JS file', man.js ?? '—'], ['CSS file', man.css ?? '—']]} /></Section>}
      {live && (
        <Section title="Source health (as reported by the refresh function)" sub={<Src p="live.health" />}>
          <T head={['Source', 'OK', 'Last success / attempt', 'Age', 'Note']}
            rows={Object.entries(live.health).sort((a, b) => a[0].localeCompare(b[0])).map(([k, h]) => [k, h.ok ? <span className="ok">ok</span> : <span className="warn">failing</span>, h.at ?? '—', age(h.at), h.note ?? ''])} />
          <KV rows={[['live.generatedAt', when(live.generatedAt)], ['live.marketOpen', String(live.marketOpen)], ['Header dot rule', 'fresh = under 10 min old; green pulse when also market open']]} />
        </Section>
      )}
      {sched && (
        <Section title="Calendar sources" sub={<Src p="schedule.sources" />}>
          <T head={['Source', 'OK', 'Events', 'Covers through', 'Checked', 'Note']}
            rows={sched.sources.map((s) => [s.name, s.ok ? <span className="ok">ok</span> : <span className="warn">unavailable</span>, s.count, s.through ?? '—', when(s.checked), s.note ?? ''])} />
        </Section>
      )}
    </>
  );
}

// ---------- 2. fundamental composite ----------

export function CompositePanel({ live, metal, hz }: { live: LiveBundle; metal: Metal; hz: HorizonId }) {
  const c = live[metal].horizons[hz];
  const model = MODELS[metal];
  const sumContrib = c.groups.reduce((s, g) => s + g.members.reduce((t, m) => t + m.contrib, 0), 0);
  const sumEff = c.groups.reduce((s, g) => s + g.effWeight, 0);
  const sumBase = c.groups.reduce((s, g) => s + g.baseWeight, 0);
  const label = c.score >= BIAS_THRESHOLD ? 'Bullish' : c.score <= -BIAS_THRESHOLD ? 'Bearish' : c.score >= LEAN_THRESHOLD ? 'Neutral, bullish lean' : c.score <= -LEAN_THRESHOLD ? 'Neutral, bearish lean' : 'Neutral';
  const path = `live.${metal}.horizons.${hz}`;
  return (
    <>
      <Section title={`Fundamental composite: ${metal}, ${hz}-term`} sub={<Src p={path} />}>
        <KV rows={[
          ['Score (−100..100)', <b>{n(c.score, 1)}</b>],
          ['Bias / outlook / strength', `${c.bias} / ${c.outlook.label}${c.outlook.lean ? ` (lean ${c.outlook.lean})` : ''} / ${c.strength}`],
          ['Thresholds', `bias beyond ±${BIAS_THRESHOLD}; lean beyond ±${LEAN_THRESHOLD}; strength: |score| ≥ 50 strong, ≥ ${BIAS_THRESHOLD} moderate, else weak (shared/registry.ts, shared/engine.ts)`],
          ['Label check', <Check ok={label === c.outlook.label}>score {n(c.score, 1)} maps to "{label}"; published "{c.outlook.label}"</Check>],
          ['Σ member points', <Check ok={Math.abs(sumContrib - c.score) < 1}>{n(sumContrib, 2)} vs score {n(c.score, 2)} (difference {n(sumContrib - c.score, 2)})</Check>],
          ['Σ base weights / Σ weights after overlap', `${n(sumBase, 1)} / ${n(sumEff, 1)}`],
          ['Driver counts', `${c.counts.bullish} bullish, ${c.counts.bearish} bearish, ${c.counts.neutral} neutral, ${c.counts.unknown} no data`],
          ['Liquidity-stress override', String(c.liquidityStress)],
          ['Horizon window', hz === 'short' ? '5 trading-day moves (1–2 weeks)' : '20 trading-day moves (1–3 months)'],
        ]} />
      </Section>
      <Section title="Factor groups" sub={<Src p={`${path}.groups[]`} />}>
        <T head={['Group', 'Base weight', 'After overlap', 'Shared with (ρ)', 'Score −1..1', 'Signal', 'Coverage', 'Regime (ρ)', 'Points', 'Definition']}
          rows={c.groups.map((g) => [g.name, g.baseWeight, n(g.effWeight, 2), g.overlap.map((o) => `${o.with} ${sgn(o.rho, 2)}`).join(', ') || '—', sgn(g.score, 3), g.signal, `${n(g.coverage * 100, 0)}%`,
            `${g.regime.state}${isNum(g.regime.corr) ? ` (${sgn(g.regime.corr, 2)})` : ''}`, <b>{sgn(g.members.reduce((s, m) => s + m.contrib, 0), 2)}</b>, model.find((m) => m.id === g.id)?.explain ?? ''])} />
      </Section>
      <Section title="Members: every scored input" sub={<>reading from <Src p="live.indicators[id]" /> joined to <Src p={`${path}.groups[].members[]`} /></>}>
        <T head={['Group', 'Indicator', 'Value', `Change (${hz === 'short' ? 'd5' : 'd20'})`, 'As of', 'Stale', 'Share of group', 'Transform', 'Direction', 'z', 's (oriented)', 'Signal', 'Points', 'Fresh']}
          rows={c.groups.flatMap((g) => g.members.map((m) => {
            const r = live.indicators[m.id];
            return [g.name, `${IND[m.id]?.name ?? m.id} (${m.id})`, n(r?.value, 3), sgn(hz === 'short' ? r?.d5 : r?.d20, 3), r?.asOf ?? '—', String(r?.stale ?? '—'),
              `${n(m.w * 100, 0)}%`, m.transform, m.dir === 1 ? 'rise = good for metal' : 'rise = bad for metal', sgn(m.z, 3), sgn(m.s, 3), m.signal, <b>{sgn(m.contrib, 2)}</b>, String(m.fresh)];
          }))} />
        <p className="hint">z = the move over the horizon divided by its typical move over the past year (level transforms: position against the past year), capped to ±1 after orientation. Points = 100 × group share × (member share ÷ share of the group with data) × s, where group share = weight after overlap × coverage, renormalised over groups with data (shared/engine.ts). Member points are rounded to 0.1, so their sum can differ from the score by a few tenths.</p>
      </Section>
      <Section title="Drivers named in the narrative" sub={<Src p={`${path}.supportive / .opposing`} />} open={false}>
        <T mono={false} head={['Side', 'Driver', 'Group', 'Points', 'Text']}
          rows={[...c.supportive.map((d) => ['supportive', d.name, d.group, sgn(d.contrib, 2), d.text]), ...c.opposing.map((d) => ['opposing', d.name, d.group, sgn(d.contrib, 2), d.text])]} />
      </Section>
    </>
  );
}

// ---------- 3. confidence ----------

const PARTS = [['agreement', 30], ['coverage', 20], ['freshness', 10], ['regime', 20], ['confirmation', 20]] as const;

export function ConfidencePanel({ live, metal, hz }: { live: LiveBundle; metal: Metal; hz: HorizonId }) {
  const c = live[metal].horizons[hz];
  const raw = PARTS.reduce((s, [k, w]) => s + c.confParts[k] * w, 0) - (c.liquidityStress ? 15 : 0);
  const capped = c.bias !== 'neutral' && c.confParts.confirmation <= CONFIRM_CAP_BELOW && raw >= HIGH_CONF;
  const total = capped ? HIGH_CONF - 1 : raw;
  return (
    <Section title="Confidence" sub={<Src p={`live.${metal}.horizons.${hz}.confParts`} />}>
      <T head={['Part', 'Value 0..1', 'Weight', 'Points']} rows={PARTS.map(([k, w]) => [k, n(c.confParts[k], 3), w, n(c.confParts[k] * w, 2)])} />
      <KV rows={[
        ['Published confidence', <b>{c.confidence} ({c.confLabel})</b>],
        ['Σ points', <Check ok={Math.abs(Math.max(0, Math.min(100, total)) - c.confidence) <= 1}>{n(raw, 2)}{c.liquidityStress ? ' (includes −15 for liquidity stress)' : ''}{capped ? `, capped at ${HIGH_CONF - 1} because confirmation ≤ ${CONFIRM_CAP_BELOW}` : ''} vs published {c.confidence}</Check>],
        ['How the parts are set', 'agreement: weighted share of group strength on the score\'s side (neutral: how quiet the groups are) · coverage and freshness: base-weighted share of inputs with data / updated recently · regime: holding 1, weak 0.5, inverted 0 · confirmation: from the metal\'s own z-scored move (shared/engine.ts)'],
        ['Reasons shown', c.confReasons.join(' · ') || '—'],
      ]} />
    </Section>
  );
}

// ---------- 4. technical, event risk, why, narrative ----------

export function TechnicalPanel({ live, metal }: { live: LiveBundle; metal: Metal }) {
  const t = live.technical[metal];
  return (
    <Section title={`Technical momentum: ${metal}`} sub={<Src p={`live.technical.${metal}`} />}>
      <KV rows={[['State / score (−100..100)', `${t.state} / ${n(t.score, 0)}`], ['Note', t.note]]} />
      <T head={['TF', 'Close', 'EMA 9', 'EMA 20', 'EMA 50', 'MA 200 (simple)', 'RSI 14', 'MACD hist', 'State', 'Frame score (−5..5)']}
        rows={t.frames.map((f) => [f.tf, n(f.close, 2), n(f.ema9, 2), n(f.ema20, 2), n(f.ema50, 2), n(f.ma200, 2), n(f.rsi, 1), sgn(f.macdHist, 3), f.state, sgn(f.score, 0)])} />
    </Section>
  );
}

export function EventPanel({ live }: { live: LiveBundle }) {
  const e = live.eventRisk;
  const w = live.why;
  return (
    <>
      <Section title="Event risk" sub={<Src p="live.eventRisk" />}>
        <KV rows={[['Level', <b>{e.level}</b>], ['Reason', e.reason], ['Next event', e.next ? `${e.next.title} · ${e.next.time} · impact ${e.next.impact} · ${e.next.kind}` : '—']]} />
      </Section>
      <Section title="Why is gold moving?" sub={<Src p="live.why" />}>
        <KV rows={[['Gold % / $ today', `${sgn(w.goldPct, 2)}% / ${sgn(w.goldMove, 2)}`], ['Headline', w.headline], ['Detail', w.detail], ['In line', w.consistent.join(' · ') || '—'], ['Against', w.against.join(' · ') || '—'],
          ['Gold in other currencies', w.crossCcy.map((x) => `${x.ccy} ${sgn(x.pct, 2)}%`).join(' · ')]]} />
      </Section>
      <Section title="Previous saved reading" sub={<Src p="live.previous" />} open={false}>
        <KV rows={live.previous ? Object.entries(live.previous).map(([k, v]) => [k, String(v)]) : [['—', 'none']]} />
      </Section>
    </>
  );
}

export function NarrativePanel({ live, metal }: { live: LiveBundle; metal: Metal }) {
  const x = live.narrative[metal];
  return (
    <Section title={`Assessment text: ${metal}`} sub={<Src p={`live.narrative.${metal}`} />} open={false}>
      <KV rows={Object.entries(x).map(([k, v]) => [k, Array.isArray(v) ? (v.length ? <ul>{v.map((s) => <li key={String(s)}>{String(s)}</li>)}</ul> : '—') : String(v ?? '—')])} />
    </Section>
  );
}

// ---------- 5. scorecard (computed in the browser) ----------

export function ScorecardPanel({ live, reports, macro, daily, metal }: { live: LiveBundle; reports: ReportsBundle | null; macro: MacroBundle | null; daily: DailyBundle | null; metal: Metal }) {
  const now = useMemo(() => new Date(), []);
  const season = daily?.seasonality?.[metal] ?? null;
  const sc = buildScorecard({ live, reports, cftc: macro?.cftc[metal], season, metal, now });
  const pub = live.scorecard?.[metal];
  const sr = season ? seasonRead(season, now, metal) : null;
  const cftc = macro?.cftc[metal] ?? [];
  return (
    <Section title={`Scorecard: ${metal}`} sub={<>{pub ? 'published in live.scorecard and recomputed here with' : <Computed />} shared/scorecard.ts buildScorecard() · always the short horizon, whatever the Horizon switch shows</>}>
      <T mono={false} head={['Pillar', 'Score', 'Label', 'Links to', 'Detail']} rows={sc.pillars.map((p) => [p.name, <b className="mono">{sgn(p.score, 0)}</b>, p.label, p.href, p.detail])} />
      <KV rows={[['Lead (fundamental side)', sc.lead], ['Agree / against / total other pillars', `${sc.agree} / ${sc.against} / ${sc.total}`], ['Summary', sc.summary],
        ['Published copy', pub
          ? <><Src p={`live.scorecard.${metal}`} /> <Check ok={pub.pillars.every((p, i) => p.score === sc.pillars[i]?.score) && pub.agree === sc.agree}>{pub.pillars.map((p) => sgn(p.score, 0)).join(', ')} · {pub.agree} of {pub.total} agree, vs recomputed here</Check></>
          : 'not in this live.json (older refresh function); the page computes it in the browser']]} />
      <h4>Inputs</h4>
      <KV rows={[
        ['Fundamental', <><Src p={`live.${metal}.horizons.short.score`} /> = {n(live[metal].horizons.short.score, 1)}</>],
        ['Technical', <><Src p={`live.technical.${metal}.score`} /> = {n(live.technical[metal].score, 0)}</>],
        ['Economic releases', <><Src p="reports.reports[].history" />: last 3 periods per report, weights 1, ½, ¼; report weights jobs 1, CPI 1, PCE 0.8, GDP 0.6, PPI 0.5, JOLTS 0.5</>],
        ['Positioning', <><Src p={`macro.cftc.${metal}`} /> {cftc.length} weekly rows; latest {cftc.at(-1)?.d ?? '—'} net {cftc.at(-1)?.net ?? '—'}; needs ≥ 60 rows</>],
        ['Seasonality', sr ? <><Src p={`daily.seasonality.${metal}.months[${now.getUTCMonth()}]`} /> {MONTH_NAMES[sr.month.m]}: avg {sgn(sr.month.avg, 2)}%, win {n(sr.month.win * 100, 0)}% of {sr.month.n} years → score {sgn(sr.score, 0)}</> : '—'],
        ['Side rule', 'score ≥ +15 bullish, ≤ −15 bearish, otherwise neutral'],
      ]} />
    </Section>
  );
}

// ---------- 6. indicators ----------

export function IndicatorsPanel({ live }: { live: LiveBundle }) {
  const [q, setQ] = useState('');
  const sig = (m: Metal) => Object.fromEntries(live[m].horizons.short.groups.flatMap((g) => g.members.map((x) => [x.id, x.signal])));
  const sg = sig('gold'), ss = sig('silver');
  const core = new Set(CORE7.map((c) => c.id));
  const feed = new Set(FEEDERS.map((f) => f.id));
  const rows = Object.values(live.indicators).filter((r) => !q || `${r.id} ${IND[r.id]?.name ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Section title={`All indicators (${Object.keys(live.indicators).length})`} sub={<Src p="live.indicators" />}>
      <label className="field">Filter <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="id or name" /></label>
      <T head={['id', 'Name', 'Role', 'Value', 'Prev', 'd1', 'd5', 'd20', 'As of', 'Live', 'Stale', 'Spark pts', 'Gold signal', 'Silver signal', 'Change basis']}
        rows={rows.map((r) => [r.id, IND[r.id]?.name ?? '—', core.has(r.id) ? 'core 7' : feed.has(r.id) ? 'feeder' : 'context', n(r.value, 4), n(r.prev, 4), sgn(r.d1, 3), sgn(r.d5, 3), sgn(r.d20, 3), r.asOf ?? '—', String(r.live), String(r.stale), r.spark.length, sg[r.id] ?? '', ss[r.id] ?? '', IND[r.id]?.chg ?? '—'])} />
      <p className="hint">Change basis: "log" series show % changes; "abs" series (yields, spreads, levels) show changes in their own units (yields in percentage points, shown as bp in the app).</p>
    </Section>
  );
}

// ---------- 7. releases ----------

export function ReleasesPanel({ reports }: { reports: ReportsBundle }) {
  const [id, setId] = useState(reports.reports[0]?.id ?? '');
  const a = reports.reports.find((r) => r.id === id);
  return (
    <>
      <Section title="Report analysis" sub={<Src p={`reports.reports[id=${id}]`} />}>
        <div className="row wr">{reports.reports.map((r) => <button key={r.id} className={`btn-sm ${r.id === id ? 'on' : ''}`} onClick={() => setId(r.id)}>{r.short}</button>)}</div>
        {a && (
          <>
            <KV rows={[
              ['Report / period', `${a.name} · ${a.periodName}${a.estimate ? ` · ${a.estimate}` : ''} (${a.period})`],
              ['Released', when(a.releasedAt)], ['Release id (sig)', a.sig],
              ['Score (−100 hawkish .. +100 dovish)', <b>{n(a.score, 1)}</b>], ['Stance / gold read', `${a.stance} / ${a.goldRead}`],
              ['Coverage', `${n(a.coverage * 100, 0)}% of the report's weight had data`], ['Next release', a.next ?? '—'],
              ['Takeaways', <ul>{a.takeaways.map((t) => <li key={t}>{t}</li>)}</ul>],
            ]} />
            <h4>Components</h4>
            <T head={['Component', 'Weight', 'Hawk dir', 'Value', 'Prior', 'Revision', 'Avg 3', 'Avg 12', 'Annualised', 'Ann. 3m', 'Target', 'Consensus', 'z vs trend', 'z vs consensus', 's (+ hawkish)', 'Unit']}
              rows={a.components.map((c) => [c.name, n(c.w, 2), c.hawk, n(c.value, c.decimals), n(c.prev, c.decimals), c.revision === null ? '—' : `${sgn(c.revision, c.decimals)}${c.revisionBasis ? ` (${c.revisionBasis})` : ''}`, n(c.avg3, c.decimals), n(c.avg12, c.decimals), n(c.ann, 2), n(c.ann3, 2), n(c.target, 2), n(c.consensus, c.decimals), sgn(c.zTrend, 2), sgn(c.zCons, 2), sgn(c.s, 3), c.unit])} />
            <p className="hint">Hawk dir 0 = context only (shown, not scored). In the app, "For gold" is −s: blue/right = dovish.</p>
            <h4>Market reaction</h4>
            {a.reaction ? (
              <>
                <KV rows={[['Status / window', `${a.reaction.status} / ${a.reaction.window ?? '—'}`], ['Verdict', <b>{a.reaction.verdict}</b>], ['Market\'s implied read', `${n(a.reaction.implied, 0)} ${a.reaction.impliedLabel ?? ''}`], ['Faded by close', String(a.reaction.faded)], ['As of', when(a.reaction.asOf)], ['Text', a.reaction.text]]} />
                <T head={['Indicator', 'Expected (if hawkish→)', '+30 min', '+2 h', 'Close', 'Basis', 'Mark']}
                  rows={CORE_KEYS.map((k) => { const c = a.reaction!.cells[k] as unknown as Record<string, unknown> | undefined; return [k, a.expected[k], sgn(c?.w30, 3), sgn(c?.h2, 3), sgn(c?.close, 3), String(c?.basis ?? '—'), a.reaction!.marks[k]]; })} />
              </>
            ) : <p className="hint">No reaction record (released before tracking began, or awaiting the first window).</p>}
            <h4>Score by period</h4>
            <T head={['Period', 'Score']} rows={a.history.map((h) => [h.p, sgn(h.score, 1)])} />
          </>
        )}
      </Section>
      <Section title={`Track record (${reports.track.length})`} sub={<Src p="reports.track" />} open={false}>
        <T head={['Released', 'Report', 'Period', 'Score', 'Stance', 'Implied', 'Window', 'Verdict', '2Y', '10Y', 'Real 10Y', 'DXY', 'Gold']}
          rows={reports.track.map((r) => [r.releasedAt ?? 'before tracking', r.short, r.periodName, sgn(r.score, 0), r.stance, sgn(r.implied, 0), r.window ?? '—', r.verdict ?? '—', sgn(r.moves.us2y, 2), sgn(r.moves.us10y, 2), sgn(r.moves.real10, 2), sgn(r.moves.dxy, 2), sgn(r.moves.gold, 2)])} />
      </Section>
    </>
  );
}

// ---------- 8. calendar ----------

export function CalendarPanel({ live, schedule, macro }: { live: LiveBundle; schedule: ScheduleBundle | null; macro: MacroBundle | null }) {
  const [imp, setImp] = useState<'all' | 'High' | 'Medium' | 'Low'>('all');
  const now = useMemo(() => Date.now(), []);
  const near = schedule ? nearEvents(schedule.events, now) : [];
  const ev = (schedule?.events ?? []).filter((e) => imp === 'all' || e.impact === imp);
  return (
    <>
      <Section title={`Coming up right now (${near.length})`} sub={<><Computed /> shared/schedule.ts nearEvents(): due within {LOOKAHEAD_MS / 864e5} days or released less than {HOLD_MS / 36e5} h ago (high impact: until the New York close)</>}>
        <T head={['Time (UTC)', 'In', 'Impact', 'Title', 'Period', 'Basis', 'Leaves list at', 'Report']} rows={near.map((e) => [e.time, age(e.time, now), e.impact, e.title, e.period ?? '', e.basis, new Date(dropAt(e)).toISOString(), e.report ?? ''])} />
      </Section>
      <Section title="Year-ahead schedule" sub={<><Src p="schedule.events" /> through {schedule?.through ?? '—'}</>} open={false}>
        <label className="field">Impact <select value={imp} onChange={(e) => setImp(e.target.value as typeof imp)}><option value="all">All</option><option>High</option><option>Medium</option><option>Low</option></select></label>
        <T head={['Time (UTC)', 'Impact', 'Title', 'Period', 'Agency', 'Basis', 'Moved from', 'Report', 'Forecast', 'Actual']}
          rows={ev.map((e) => [e.time, e.impact, e.title, e.period ?? '', e.agency, e.basis, e.moved ? `${e.moved.from} (seen ${e.moved.seen})` : '', e.report ?? '', e.forecast ?? '', e.actual ?? ''])} />
      </Section>
      <Section title={`This week's calendar (${live.calendar.length})`} sub={<Src p="live.calendar" />} open={false}>
        <T head={['Time', 'Country', 'Impact', 'Kind', 'Title', 'Actual', 'Forecast', 'Previous']} rows={live.calendar.map((e) => [e.time, e.country, e.impact, e.kind, e.title, e.actual ?? '', e.forecast, e.previous])} />
      </Section>
      {macro && (
        <Section title="Fed" sub={<Src p="macro.fomc, macro.target" />} open={false}>
          <KV rows={[['Target range', macro.target ? `${macro.target.lo}–${macro.target.hi}%` : '—']]} />
          <T head={['Meeting start', 'Decision day', 'Projections']} rows={macro.fomc.map((f) => [f.start, f.end, f.sep ? 'yes' : ''])} />
        </Section>
      )}
    </>
  );
}

// ---------- 9. macro releases and positioning ----------

export function MacroPanel({ macro }: { macro: MacroBundle }) {
  return (
    <>
      <Section title={`Periodic US releases (${macro.releases.length})`} sub={<Src p="macro.releases" />}>
        <T head={['id', 'Name', 'Unit', 'Latest period', 'Value', 'Prior', 'Change', 'Prelim', 'Forecast', 'Actual (feed)', 'Surprise diff', 'Next', 'History pts', 'Source']}
          rows={macro.releases.map((r) => [r.id, r.name, r.unit, r.latest?.period ?? '—', n(r.latest?.value, r.decimals), n(r.latest?.prev, r.decimals), sgn(r.latest?.change, r.decimals), String(r.latest?.prelim ?? false), r.surprise?.forecast ?? '—', r.surprise?.actual ?? '—', sgn(r.surprise?.diff, 2), r.next ?? '—', r.history.length, r.source])} />
      </Section>
      <Section title="Futures positioning (managed money)" sub={<Src p="macro.cftc" />} open={false}>
        {(['gold', 'silver'] as const).map((m) => (
          <div key={m}>
            <h4>{m}: last 8 of {macro.cftc[m].length} weekly reports</h4>
            <T head={['Report date', 'Long', 'Short', 'Net', 'Open interest', 'Net % of OI']} rows={macro.cftc[m].slice(-8).map((r) => [r.d, r.long, r.short, r.net, r.oi, r.oi ? n((r.net / r.oi) * 100, 1) : '—'])} />
          </div>
        ))}
      </Section>
    </>
  );
}

// ---------- 10. price bars and chart overlays ----------

function lastOf(xs: (number | null)[]): number | null { for (let i = xs.length - 1; i >= 0; i--) if (isNum(xs[i])) return xs[i]; return null; }

export function ChartsPanel({ charts }: { charts: ChartsBundle }) {
  const rows: ReactNode[][] = [];
  for (const m of ['gold', 'silver'] as const) {
    const src = charts[m];
    const tfs: [string, Bar[]][] = [['15m', src.m15], ['1H', src.h1], ['4H (built from 1H)', resampleHours(src.h1, 4)], ['Daily', src.d1]];
    for (const [tf, bars] of tfs) {
      const closes = bars.map((b) => b[4]);
      const first = bars[0], last = bars.at(-1);
      rows.push([m, tf, bars.length, first ? new Date(first[0] * 1000).toISOString() : '—', last ? new Date(last[0] * 1000).toISOString() : '—',
        last ? `${last[1]} / ${last[2]} / ${last[3]} / ${last[4]}` : '—',
        closes.length >= 20 ? n(ema(closes, 20).at(-1), 2) : '—', closes.length >= 50 ? n(ema(closes, 50).at(-1), 2) : '—', closes.length >= 200 ? n(lastOf(sma(closes, 200)), 2) : '—']);
    }
  }
  return (
    <Section title="Futures bars and chart overlays" sub={<><Src p="charts.{gold,silver}.{m15,h1,d1}" /> · moving averages <Computed /></>}>
      <T head={['Metal', 'Timeframe', 'Bars', 'First bar (UTC)', 'Last bar (UTC)', 'Last O / H / L / C', 'EMA 20', 'EMA 50', 'MA 200 (simple)']} rows={rows} />
      <p className="hint">These are the overlay values the Gold & Silver chart draws from the bars above. The Technical momentum card uses its own frames (1H, 4H, D, W) computed by the refresh function; see the Technical panel.</p>
    </Section>
  );
}

// ---------- 11. backtest, regime, seasonality, saved readings ----------

export function BacktestPanel({ daily, history, metal }: { daily: DailyBundle; history: HistoryBundle | null; metal: Metal }) {
  const bt = daily.backtest[metal];
  const model = MODELS[metal];
  const season = daily.seasonality?.[metal];
  return (
    <>
      <Section title={`Backtest: ${metal}`} sub={<><Src p={`daily.backtest.${metal}`} /> · {bt.dates.length} days, {bt.dates[0]} to {bt.dates.at(-1)}</>}>
        <p className="hint">{daily.backtest.note}</p>
        <T head={['Horizon', 'Days', 'Rank corr. (IC)', 'Bull hit', 'Bear hit', 'Base up', 'Bull / bear / neutral calls', 'Avg after bull / bear / neutral (%)', 'False pos / false neg / missed']}
          rows={(['short', 'medium'] as const).map((h) => { const s = bt.stats[h]; return [h, s.n, sgn(s.ic, 3), n(s.hitBull, 3), n(s.hitBear, 3), n(s.baseUp, 3), `${s.nBull} / ${s.nBear} / ${s.nNeutral}`, `${sgn(s.avgBull, 2)} / ${sgn(s.avgBear, 2)} / ${sgn(s.avgNeutral, 2)}`, `${s.falsePos} / ${s.falseNeg} / ${s.missed}`]; })} />
        <h4>Weights and each group's lead</h4>
        <T head={['Group', 'Model weight (registry)', 'Weight used in backtest', 'IC short', 'IC medium']}
          rows={model.map((g) => [g.name, g.weight, bt.weights[g.id] ?? '—', sgn(bt.stats.short.groupIC[g.id], 3), sgn(bt.stats.medium.groupIC[g.id], 3)])} />
        <h4>Last 10 days</h4>
        <T head={['Date', 'Price', 'Score short', 'Score medium', 'Fwd return short (%)', 'Fwd return medium (%)']}
          rows={bt.dates.slice(-10).map((d, i, arr) => { const k = bt.dates.length - arr.length + i; return [d, n(bt.price[k], 2), sgn(bt.score.short[k], 1), sgn(bt.score.medium[k], 1), sgn(bt.fwd.short[k], 2), sgn(bt.fwd.medium[k], 2)]; })} />
        <p className="hint">Forward returns are blank for the most recent days because the future move is not known yet.</p>
      </Section>
      <Section title="Rolling relationships (regime)" sub={<Src p="daily.regime.corr" />} open={false}>
        <T head={['Driver', 'Latest 120-day correlation with gold', 'Points']} rows={Object.entries(daily.regime.corr).map(([id, v]) => [`${IND[id]?.name ?? id} (${id})`, sgn(lastOf(v), 3), v.filter(isNum).length])} />
      </Section>
      {season && (
        <Section title={`Seasonality: ${metal}`} sub={<><Src p={`daily.seasonality.${metal}`} /> · {season.from}–{season.to}</>} open={false}>
          <T head={['Month', 'Average %', 'Median %', 'Years up', 'Best %', 'Worst %']} rows={season.months.map((m) => [MONTH_NAMES[m.m], sgn(m.avg, 2), sgn(m.median, 2), `${Math.round(m.win * m.n)}/${m.n}`, sgn(m.best, 2), sgn(m.worst, 2)])} />
        </Section>
      )}
      {history && (
        <Section title={`Saved readings (${history.snapshots.length})`} sub={<Src p="history.snapshots" />} open={false}>
          <T head={['Saved', 'Gold', 'Gold score', 'Gold bias', 'Gold conf.', 'Silver', 'Silver score', 'Silver bias', 'Silver conf.', 'Tech', 'Event risk']}
            rows={[...history.snapshots].reverse().slice(0, 48).map((s) => [s.t, n(s.gp, 2), sgn(s.gs, 0), s.gb, s.gc, n(s.sp, 3), sgn(s.ss, 0), s.sb, s.sc, sgn(s.tech, 0), s.ev])} />
        </Section>
      )}
    </>
  );
}
