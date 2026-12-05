// Gold Intelligence audit console. Read-only: it reads the public data files, shows them, and never writes,
// triggers a refresh, or changes any setting. Selections here are kept in memory only.
import { useCallback, useEffect, useState } from 'react';
import type { ChartsBundle, DailyBundle, HistoryBundle, LiveBundle, MacroBundle, ReportsBundle } from '../../shared/types.ts';
import type { ScheduleBundle } from '../../shared/schedule.ts';
import type { HorizonId, Metal } from '../../shared/registry.ts';
import { CLIENT_CALCS, FILES, GLOBAL, PAGES, PREFS } from '../inventory.mjs';
import { loadAll, type Loaded } from './loader';
import { JsonInspector } from './JsonInspector';
import {
  BacktestPanel, CalendarPanel, ChartsPanel, CompositePanel, ConfidencePanel, EventPanel, FreshnessPanel, IndicatorsPanel,
  MacroPanel, NarrativePanel, ReleasesPanel, ScorecardPanel, Section, T, TechnicalPanel, age,
} from './panels';

const TABS = [
  { id: 'overview', label: 'Overview & freshness' },
  { id: 'pages', label: 'Pages & interactions' },
  { id: 'filters', label: 'Filters, timeframes & drill-downs' },
  { id: 'calcs', label: 'Client-side calculations' },
  { id: 'diag', label: 'Diagnostics' },
  { id: 'raw', label: 'Raw data' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const DIAG = [
  { id: 'composite', label: 'Fundamental composite' }, { id: 'confidence', label: 'Confidence' }, { id: 'scorecard', label: 'Scorecard' },
  { id: 'technical', label: 'Technical' }, { id: 'event', label: 'Event risk & why' }, { id: 'indicators', label: 'Indicators' },
  { id: 'releases', label: 'Releases' }, { id: 'calendar', label: 'Calendar' }, { id: 'macro', label: 'Macro & positioning' },
  { id: 'charts', label: 'Price bars' }, { id: 'backtest', label: 'Backtest & history' },
] as const;
type Diag = (typeof DIAG)[number]['id'];

function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.v} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} aria-pressed={o.v === value}>{o.l}</button>)}
    </div>
  );
}

export function AuditApp() {
  const [state, setState] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [diag, setDiag] = useState<Diag>('composite');
  const [metal, setMetal] = useState<Metal>('gold');
  const [hz, setHz] = useState<HorizonId>('short');

  const read = useCallback(async () => { setBusy(true); try { setState(await loadAll()); } finally { setBusy(false); } }, []);
  useEffect(() => { void read(); }, [read]);

  const d = state?.data ?? {};
  const live = d.live as LiveBundle | undefined;
  const daily = (d.daily as DailyBundle | undefined) ?? null;
  const macro = (d.macro as MacroBundle | undefined) ?? null;
  const reports = (d.reports as ReportsBundle | undefined) ?? null;
  const schedule = (d.schedule as ScheduleBundle | undefined) ?? null;
  const charts = (d.charts as ChartsBundle | undefined) ?? null;
  const history = (d.history as HistoryBundle | undefined) ?? null;

  return (
    <div className="wrap">
      <header className="head">
        <div>
          <h1>Gold Intelligence · Audit console</h1>
          <p className="ro">Read-only. Reads the same public data files any visitor downloads; never writes, never triggers a refresh, never changes scoring. Selections here are not saved.</p>
        </div>
        <div className="head-r">
          <button className="btn" onClick={read} disabled={busy}>{busy ? 'Reading…' : 'Re-read files'}</button>
          <span className="hint">{state ? `Read ${age(state.at)} · live data ${age(live?.generatedAt)}` : 'Reading…'}</span>
        </div>
      </header>

      <nav className="tabs">{TABS.map((t) => <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>

      {!state ? <p className="hint">Reading the data files…</p> : (
        <main className="stack">
          {tab === 'overview' && (
            <>
              <Section title="How the app gets its data">
                <ul className="plain">
                  <li><b>Routing.</b> {GLOBAL.routing}</li>
                  <li><b>Loading.</b> {GLOBAL.loading}</li>
                  <li><b>Shell page.</b> {GLOBAL.shell}</li>
                  <li><b>Writes.</b> {GLOBAL.writes}</li>
                </ul>
              </Section>
              <FreshnessPanel meta={state.meta} data={d} loadedAt={state.at} />
              <Section title="What each file holds" open={false}>
                <T mono={false} head={['File', 'Holds']} rows={FILES.map((f) => [<b>{f.path}</b>, f.holds])} />
              </Section>
            </>
          )}

          {tab === 'pages' && (
            <>
              <Section title="On every page">
                <T mono={false} head={['Element', 'Type', 'What it does', 'What it reveals', 'Data']} rows={GLOBAL.elements.map((e) => [e.el, e.type, e.does, e.reveals, (e.data ?? []).join('; ')])} />
              </Section>
              {PAGES.map((p) => (
                <Section key={p.id} title={`${p.label} · ${p.route}`} sub={p.file} open={false}>
                  <p>{p.purpose}</p>
                  <p className="hint">Data files: {p.files.join(', ')}</p>
                  <T mono={false} head={['Element', 'Type', 'What it does', 'What it reveals', 'Data (JSON paths)']}
                    rows={p.elements.map((e) => [<b>{e.el}</b>, e.type, e.does, e.reveals, <code className="src">{(e.data ?? []).join('\n')}</code>])} />
                </Section>
              ))}
            </>
          )}

          {tab === 'filters' && (
            <>
              <Section title="Filters, timeframes and drill-downs by page">
                <T mono={false} head={['Page', 'Control', 'Options', 'Remembered as']} rows={PAGES.flatMap((p) => p.filters.map((f) => [p.label, f.control, f.options, f.pref ?? 'not saved']))} />
              </Section>
              <Section title="Drill-down routes">
                <T mono={false} head={['Route', 'Opens']} rows={[
                  ['#/releases/<jobs|cpi|ppi|jolts|pce|gdp>', 'One report\'s full analysis'],
                  ['#/calendar/year', 'Next 12 months of releases'],
                  ['Scorecard pillars', 'Fundamental → #/engine · Economic releases → #/releases · Positioning → #/global · Seasonality, Technical → #/metals'],
                  ['Engine factor groups', 'Expand in place to show every member'],
                  ['Macro release cards', 'Table view in place; "Full report" → #/releases/<report>'],
                ]} />
              </Section>
              <Section title="Saved display preferences (localStorage, this browser only)">
                <T mono={false} head={['Key', 'Values', 'Default', 'Used by']} rows={PREFS.map((p) => [<code>{p.key}</code>, p.values, p.default, p.usedBy])} />
              </Section>
            </>
          )}

          {tab === 'calcs' && (
            <Section title="Numbers the browser calculates (not stored in any data file)">
              <T mono={false} head={['What', 'Shown on', 'Code', 'Inputs and rule']} rows={CLIENT_CALCS.map((c) => [<b>{c.what}</b>, c.where, <code>{c.code}</code>, c.inputs])} />
              <p className="hint">The Diagnostics tab reproduces the scorecard, "coming up" list and chart moving averages with this same code.</p>
            </Section>
          )}

          {tab === 'diag' && (
            <>
              <div className="toolbar">
                <div className="row wr">{DIAG.map((x) => <button key={x.id} className={`btn-sm ${x.id === diag ? 'on' : ''}`} onClick={() => setDiag(x.id)}>{x.label}</button>)}</div>
                <div className="row wr">
                  <Toggle label="Metal" value={metal} onChange={setMetal} options={[{ v: 'gold', l: 'Gold' }, { v: 'silver', l: 'Silver' }]} />
                  <Toggle label="Horizon" value={hz} onChange={setHz} options={[{ v: 'short', l: 'Short (5-day)' }, { v: 'medium', l: 'Medium (20-day)' }]} />
                </div>
              </div>
              {!live ? <p className="warn">live.json could not be read.</p> : (
                <>
                  {diag === 'composite' && <CompositePanel live={live} metal={metal} hz={hz} />}
                  {diag === 'confidence' && <ConfidencePanel live={live} metal={metal} hz={hz} />}
                  {diag === 'scorecard' && <ScorecardPanel live={live} reports={reports} macro={macro} daily={daily} metal={metal} />}
                  {diag === 'technical' && <TechnicalPanel live={live} metal={metal} />}
                  {diag === 'event' && <><EventPanel live={live} /><NarrativePanel live={live} metal={metal} /></>}
                  {diag === 'indicators' && <IndicatorsPanel live={live} />}
                  {diag === 'releases' && (reports ? <ReleasesPanel reports={reports} /> : <p className="warn">reports.json could not be read.</p>)}
                  {diag === 'calendar' && <CalendarPanel live={live} schedule={schedule} macro={macro} />}
                  {diag === 'macro' && (macro ? <MacroPanel macro={macro} /> : <p className="warn">macro.json could not be read.</p>)}
                  {diag === 'charts' && (charts ? <ChartsPanel charts={charts} /> : <p className="warn">charts.json could not be read.</p>)}
                  {diag === 'backtest' && (daily ? <BacktestPanel daily={daily} history={history} metal={metal} /> : <p className="warn">daily.json could not be read.</p>)}
                </>
              )}
            </>
          )}

          {tab === 'raw' && <JsonInspector data={d} />}
        </main>
      )}
      <footer className="foot hint">Audit console · runs on your machine from the project's audit/ folder · not part of the published app.</footer>
    </div>
  );
}
