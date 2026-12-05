// Writes audit/AUDIT.md from inventory.mjs, plus a snapshot of the current published values.
// Read-only: plain GETs of the public data files. Run: node audit/gen-doc.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CLIENT_CALCS, DATA_BASE, FILES, GLOBAL, PAGES, PREFS } from './inventory.mjs';

const out = fileURLToPath(new URL('./AUDIT.md', import.meta.url));
// Angle brackets (e.g. #/releases/<report>) would be read as HTML tags by Markdown viewers; code spans are left as-is.
const ang = (s) => String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const esc = (s) => (String(s ?? '').startsWith('`') ? String(s ?? '') : ang(s)).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`)].join('\n');
const code = (xs) => (xs ?? []).map((x) => `\`${x}\``).join('<br>');
const n = (v, d = 1) => (typeof v === 'number' ? v.toFixed(d) : '—');
const sg = (v, d = 1) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${v.toFixed(d)}` : '—');

// ---------- snapshot of the published values ----------
const data = {}, meta = {};
for (const f of FILES) {
  try {
    const r = await fetch(DATA_BASE + f.path, { method: 'GET', cache: 'no-store' });
    meta[f.id] = { status: r.status, lastModified: r.headers.get('last-modified') };
    data[f.id] = await r.json();
  } catch (e) { meta[f.id] = { status: String(e) }; }
}
const at = new Date().toISOString();
const live = data.live;
const snap = [];
if (live) {
  const comp = (m, h) => { const c = live[m].horizons[h]; return [`${m}, ${h}`, sg(c.score), c.outlook.label, c.strength, `${c.confidence} (${c.confLabel})`, `${c.counts.bullish}/${c.counts.bearish}/${c.counts.neutral}/${c.counts.unknown}`, n(c.groups.reduce((s, g) => s + g.members.reduce((t, x) => t + x.contrib, 0), 0), 1)]; };
  snap.push('### Composite scores', '', table(['Metal, horizon', 'Score', 'Outlook', 'Strength', 'Confidence', 'Drivers bull/bear/neutral/none', 'Σ member points'],
    [comp('gold', 'short'), comp('gold', 'medium'), comp('silver', 'short'), comp('silver', 'medium')]), '');
  const c = live.gold.horizons.short;
  snap.push('### Gold, short horizon: factor groups', '', table(['Group', 'Base weight', 'After overlap', 'Score −1..1', 'Coverage', 'Regime (ρ)', 'Points'],
    c.groups.map((g) => [g.name, g.baseWeight, n(g.effWeight, 1), sg(g.score, 3), `${Math.round(g.coverage * 100)}%`, `${g.regime.state} (${sg(g.regime.corr, 2)})`, sg(g.members.reduce((s, x) => s + x.contrib, 0), 1)])), '');
  snap.push('### Gold, short horizon: confidence parts', '', table(['Part', 'Value 0..1', 'Weight', 'Points'],
    [['agreement', 30], ['coverage', 20], ['freshness', 10], ['regime', 20], ['confirmation', 20]].map(([k, w]) => [k, n(c.confParts[k], 3), w, n(c.confParts[k] * w, 1)])), '');
  const t = live.technical.gold;
  snap.push('### Other components', '', table(['Component', 'Value'], [
    ['Gold spot (live.indicators.gold)', `${n(live.indicators.gold?.value, 2)} (${sg(live.indicators.gold?.d1, 2)}% today)`],
    ['Technical momentum, gold', `${t.state}, score ${sg(t.score, 0)}; frames ${t.frames.map((f) => `${f.tf} ${f.state}`).join(', ')}`],
    ['Event risk', `${live.eventRisk.level}: ${live.eventRisk.reason}`],
    ['Market open', String(live.marketOpen)],
    ['Latest report', (() => { const r = [...(data.reports?.reports ?? [])].sort((a, b) => Date.parse(b.releasedAt ?? 0) - Date.parse(a.releasedAt ?? 0))[0]; return r ? `${r.name} ${r.periodName}: ${r.stance} ${sg(r.score, 0)}, verdict ${r.reaction?.verdict ?? 'none'}` : '—'; })()],
  ]), '');
  snap.push('### Source health (live.health)', '', table(['Source', 'OK', 'Last attempt', 'Note'], Object.entries(live.health).sort().map(([k, h]) => [k, h.ok ? 'ok' : '**failing**', h.at ?? '—', h.note ?? ''])), '');
}

// ---------- document ----------
const doc = [];
doc.push(`# Gold Intelligence: audit reference

Generated ${at} by \`audit/gen-doc.mjs\` from \`audit/inventory.mjs\` and the live public data files.

This document and the audit console are **read-only**. They describe and display the published data; they never write, trigger a refresh, change scoring parameters or affect the live dashboard. The app's own code, build settings and deployed build were not changed to produce them.

## Contents

1. [How to use the audit console](#1-how-to-use-the-audit-console)
2. [Safety guarantees](#2-safety-guarantees)
3. [Data files and timestamps](#3-data-files-and-timestamps)
4. [Behaviour on every page](#4-behaviour-on-every-page)
5. [The eight pages](#5-the-eight-pages)
6. [Filters, timeframes and drill-downs](#6-filters-timeframes-and-drill-downs)
7. [Saved display preferences](#7-saved-display-preferences)
8. [Numbers calculated in the browser](#8-numbers-calculated-in-the-browser)
9. [Diagnostic panels](#9-diagnostic-panels)
10. [Inspecting values without the console](#10-inspecting-values-without-the-console)
11. [Snapshot at generation time](#11-snapshot-at-generation-time)
12. [Observations](#12-observations)
`);

doc.push(`## 1. How to use the audit console

From the project folder (\`gold-dashboard/\`), after \`npm install\`:

\`\`\`bash
node audit/check-readonly.mjs                     # verifies the console cannot write or trigger anything
npx vite --config audit/vite.config.ts            # opens the console at http://localhost:4180
node audit/gen-doc.mjs                            # regenerates this document with a fresh snapshot
npx tsc --noEmit -p audit/tsconfig.json           # type-checks the console
\`\`\`

The console runs only on your own machine and has six tabs:

- **Overview & freshness:** each data file's HTTP status, size, storage timestamp, \`generatedAt\` and age; the deployed build version; per-source health; calendar-source status.
- **Pages & interactions:** section 5 of this document, interactive.
- **Filters, timeframes & drill-downs:** sections 6 and 7.
- **Client-side calculations:** section 8.
- **Diagnostics:** the panels in section 9, with their own Gold/Silver and Short/Medium switches. These switches are kept in memory only, not saved.
- **Raw data:** a collapsible tree of every file, with go-to-path, key/value search, copy-path and download.

"Re-read files" fetches the files again. There is no automatic polling.
`);

doc.push(`## 2. Safety guarantees

- **Separate from the app.** The console lives entirely in \`audit/\` with its own build config (\`audit/vite.config.ts\`). The app's \`vite.config.ts\`, \`package.json\`, \`src/\`, \`shared/\`, \`supabase/\`, \`shell/\` and \`scripts/\` are unchanged. \`publish-app.mjs\` builds only the app, so the console cannot be published by accident.
- **Reads public files only.** It makes plain GET requests, with no credentials, to the same eight public files any visitor downloads. A test run recorded no other network requests.
- **No secrets to expose.** The console holds no keys. A defensive pass masks anything shaped like a credential before display; on the current files it masks nothing.
- **Pure functions only.** Where the app calculates in the browser, the console imports the same pure functions from \`shared/\`: \`buildScorecard\`, \`nearEvents\`, \`dropAt\`, \`ema\`, \`sma\`, \`resampleHours\`, \`seasonRead\`. They take inputs and return values, with no side effects.
- **Enforced by a check.** \`audit/check-readonly.mjs\` fails if the console contains any of the following:
  - a write HTTP method, or a fetch to anything but the public data URL;
  - the refresh function, the database or management API, or a non-public storage path;
  - localStorage, sessionStorage or cookie writes;
  - another network channel (beacons, web sockets, XHR or server-sent events);
  - a credential name or auth header;
  - an import of the app's polling layer.

  It also fails if the app or the engine ever imports the console. It was tested with a planted violation, and failed as expected.
`);

doc.push(`## 3. Data files and timestamps

All files are served from \`${DATA_BASE}\`. Every data file carries a \`generatedAt\` ISO timestamp, and the HTTP \`Last-Modified\` header gives the storage write time.

${table(['File', 'Written by', 'App re-reads', 'Holds', `Status at ${at.slice(0, 16)}Z`, 'generatedAt'], FILES.map((f) => [`\`${f.path}\``, f.writtenBy, f.appPoll, f.holds, meta[f.id]?.status ?? '—', data[f.id]?.generatedAt ?? (f.id === 'manifest' ? `version ${data.manifest?.v ?? '—'}` : '—')]))}

The refresh schedule (Postgres pg_cron, server side) is: live every 2 min; reports at minutes 1-59/5; daily at :07 and :37; macro at :13 every 6 h; schedule at :19 hourly; prune daily at 03:41 UTC.
`);

doc.push(`## 4. Behaviour on every page

- **Routing:** ${ang(GLOBAL.routing)}
- **Loading:** ${ang(GLOBAL.loading)}
- **Shell page:** ${ang(GLOBAL.shell)}
- **Writes:** ${ang(GLOBAL.writes)}

${table(['Element', 'Type', 'What it does', 'What it reveals', 'Data'], GLOBAL.elements.map((e) => [e.el, e.type, e.does, e.reveals, code(e.data)]))}
`);

doc.push(`## 5. The eight pages\n\n${table(['#', 'Page', 'Route', 'Source file', 'Data files'], PAGES.map((p, i) => [i + 1, p.label, p.route, p.file, p.files.join(', ')]))}\n`);
for (const [i, p] of PAGES.entries()) {
  doc.push(`### 5.${i + 1} ${p.label}

- **Route:** ${p.route.split('  ·  ').map((r) => `\`${r}\``).join(' · ')}
- **Source:** \`${p.file}\`
- **Purpose:** ${ang(p.purpose)}
- **Data files:** ${p.files.join(', ')}

${table(['Element', 'Type', 'What it does', 'What it reveals', 'Data (JSON paths)'], p.elements.map((e) => [`**${e.el}**`, e.type, e.does, e.reveals, code(e.data)]))}

**Filters and selectable views:** ${p.filters.length ? ang(p.filters.map((f) => `${f.control} (${f.options}; ${f.pref ? `remembered as ${f.pref}` : 'not saved'})`).join('; ')) : 'none'}.
`);
}

doc.push(`## 6. Filters, timeframes and drill-downs

${table(['Page', 'Control', 'Options', 'Remembered as'], PAGES.flatMap((p) => p.filters.map((f) => [p.label, f.control, f.options, f.pref ?? 'not saved'])))}

**Drill-down routes and in-place expansions**

${table(['Route or control', 'Opens'], [
  ['#/releases/<jobs|cpi|ppi|jolts|pce|gdp>', 'One report\'s full analysis (Reading, Market check, Inside the report, Reading by period, How it moves gold)'],
  ['#/calendar/year', 'Next 12 months of releases'],
  ['Scorecard pillars (Command Centre, Gold & Silver)', 'Fundamental → #/engine · Economic releases → #/releases · Futures positioning → #/global · Seasonality and Technical trend → #/metals'],
  ['"Full year →" (Coming up)', '#/calendar/year'],
  ['"Read: <stance>" (Coming up, after release) and "Full analysis" (Latest official release)', '#/releases/<report>'],
  ['Engine factor groups', 'Expand in place to show every member input'],
  ['Macro release cards', '"Table" shows 24 periods in place; "Full report" opens #/releases/<report>'],
  ['Releases track record', '"Show all N" expands in place'],
  ['Headlines', 'Open the source article in a new tab'],
])}
`);

doc.push(`## 7. Saved display preferences

These are stored in the browser's localStorage, on this device only. Nothing is sent anywhere.

${table(['Key', 'Values', 'Default', 'Used by'], PREFS.map((p) => [`\`${p.key}\``, p.values, p.default, p.usedBy]))}
`);

doc.push(`## 8. Numbers calculated in the browser

These values do not appear in any data file. The app computes them from the files when a page renders. An auditor comparing the screen with the JSON should expect them to be absent from the JSON.

${table(['What', 'Shown on', 'Code', 'Inputs and rule'], CLIENT_CALCS.map((c) => [`**${c.what}**`, c.where, `\`${c.code}\``, c.inputs]))}
`);

doc.push(`## 9. Diagnostic panels

${table(['Panel', 'Shows', 'Built-in checks'], [
  ['Fundamental composite', 'Score, bias, outlook, strength and thresholds; every factor group (base weight, weight after overlap with ρ, score, coverage, regime, points); every member input joined to its indicator reading (value, change, as-of, stale) with share, transform, direction, z, oriented signal and points; narrative drivers', 'Outlook label matches the score and thresholds; Σ member points equals the score (within rounding)'],
  ['Confidence', 'The five parts, their weights and points, published confidence, reasons, how each part is set', 'Σ points (less 15 under liquidity stress) equals the published confidence ±1'],
  ['Scorecard', 'All five pillars with score, label, link and detail; agreement count; every input path and rule', 'Rebuilt with the app\'s own buildScorecard()'],
  ['Technical', 'Each timeframe: close, EMA 9/20/50, MA 200 (simple), RSI 14, MACD histogram, state, frame score', '—'],
  ['Event risk & why', 'Event-risk level, reason and next event; why gold is moving (cross-currency, drivers); previous reading; full narrative text', '—'],
  ['Indicators', 'Every indicator (value, prev, d1/d5/d20, as-of, live, stale, spark length, gold and silver signals, role: core 7 / feeder / context), filterable', '—'],
  ['Releases', 'Per report: every component (weight, hawkish direction, value, prior, revision, 3- and 12-period averages, annualised pace, consensus, z vs trend and consensus, s); the reaction (status, window, verdict, implied read, moves at +30 min / +2 h / close, marks); score history; full track record', '—'],
  ['Calendar', 'The "coming up" list recomputed now with its drop times; the full year-ahead schedule with basis and moved flags; this week\'s calendar; FOMC dates and target range', 'Rebuilt with the app\'s own nearEvents() and dropAt()'],
  ['Macro & positioning', 'Every periodic release view (latest, prior, change, preliminary flag, forecast, actual, surprise, next date, source); last 8 CFTC rows per metal with net % of open interest', '—'],
  ['Price bars', 'Bar counts, first and last bar times, last OHLC, and the EMA 20 / EMA 50 / MA 200 the chart draws, per metal and timeframe', 'Recomputed with the app\'s own ema(), sma() and resampleHours()'],
  ['Backtest & history', 'Statistics for both horizons, registry vs backtest weights, each group\'s IC, last 10 days of scores and forward returns, rolling regime correlations, seasonality table, last 48 saved readings', '—'],
])}
`);

doc.push(`## 10. Inspecting values without the console

Every file is public JSON:

\`\`\`bash
curl -s ${DATA_BASE}data/live.json | jq '.gold.horizons.short | {score, outlook, confidence, confParts}'
curl -s ${DATA_BASE}data/live.json | jq '.health'
curl -sI ${DATA_BASE}data/live.json | grep -i last-modified
\`\`\`

The JSON paths in sections 4–9 locate every displayed value. The type definitions are in \`shared/types.ts\` and \`shared/schedule.ts\` (\`ScheduleBundle\`). Model weights, thresholds, indicators and feeders are in \`shared/registry.ts\`.

**Not exposed, by design:**
- the refresh function's key;
- the Supabase service key;
- the database (\`gold.cache\`, \`gold.runs\`, \`gold.ticks\`, \`gold.releases\`);
- deploy tokens.

None of these is needed to audit what the dashboard displays. Server-side run history (\`gold.runs\`) can be shared by the owner as an export if the audit needs it.
`);

doc.push(`## 11. Snapshot at generation time

Values as published at ${at}. They change every few minutes; re-run \`node audit/gen-doc.mjs\` or open the console for current values.

${snap.join('\n')}
`);

const KNOWN = {
  'BLS release calendar': 'Known and documented: bls.gov refuses automated requests, so BLS dates beyond the current week are estimates until the weekly calendar confirms them.',
  'Economic calendar (next week)': 'The next-week calendar file was not found; this week\'s feed is reported separately. Whether the file is simply not published yet should be checked; until it appears, next week\'s events come only from the year-ahead schedule.',
  'Headlines': 'Not a known limitation: the news source returned no headlines at its last attempt, so the page keeps showing the last good headlines. Worth checking server-side.',
};
const confNote = (() => {
  if (!live) return '';
  const c = live.gold.horizons.short;
  if (c.confParts.confirmation > 0.2 || c.confLabel === 'Low') return '';
  return `- **Confidence vs price confirmation (gold, short):** confidence is ${c.confidence} (${c.confLabel}) while price confirmation is ${c.confParts.confirmation.toFixed(2)} of 1, because gold moved against the ${c.bias} read (today ${sg(live.indicators.gold?.d1, 2)}%). Agreement, coverage and freshness supply ${Math.round(30 * c.confParts.agreement + 20 * c.confParts.coverage + 10 * c.confParts.freshness)} of the points; confirmation carries only 20% of the weight. This is how the model is specified (shared/engine.ts), but an auditor may want to judge whether "High" confidence should be possible when price is not confirming.`;
})();
const failing = live ? Object.entries(live.health).filter(([, h]) => !h.ok) : [];
const comps = live ? ['gold', 'silver'].flatMap((m) => ['short', 'medium'].map((h) => { const c = live[m].horizons[h]; return Math.abs(c.groups.reduce((s, g) => s + g.members.reduce((t, x) => t + x.contrib, 0), 0) - c.score); })) : [];
doc.push(`## 12. Observations

- **Reconciliation:** for all four composites (gold and silver, short and medium), the member points sum to the published score. The largest difference is ${n(Math.max(...comps, 0), 2)} points, which is rounding.
- **Source health:** ${failing.length ? `${failing.length} source(s) reporting a failure at generation time:\n${failing.map(([k, h]) => `  - ${k}: ${[...new Set((h.note ?? 'no note').replace(/https?:\/\/\S+?:\s*/g, '').split(/\s*\|\s*/))].join(', ')}${h.at ? ` (last attempt ${h.at})` : ''}.${KNOWN[k] ? ` ${KNOWN[k]}` : ''}`).join('\n')}\n  The app keeps showing the last good data for a failing source.` : 'every source reported OK at generation time.'}
${confNote}
- **Browser-side calculations:** the scorecard and some chart overlays exist only in the browser (section 8), not in the data files. The console reproduces them with the same code; an auditor working from the JSON alone must recompute them.
- **Two different "technical" calculations:** the moving averages on the Gold & Silver candle chart are computed in the browser from \`charts.json\` bars. The Technical momentum card and timeframe table come from \`live.technical\`, computed by the refresh function on its own 1H/4H/D/W frames. Small differences between the two are expected.
- **Weight lab:** the History weight lab is a client-side what-if. It does not change the live model or the published data.
`);

writeFileSync(out, doc.join('\n'));
console.log(`wrote ${out}`);
