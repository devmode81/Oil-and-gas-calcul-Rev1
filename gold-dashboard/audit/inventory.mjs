// Gold Intelligence: audit inventory.
// One structured description of every page, route, interactive element, data source, client-side calculation,
// filter and saved preference in the live app. The audit console renders it and gen-doc.mjs turns it into AUDIT.md.
// Read-only reference: nothing here is imported by the app (src/) or the engine (shared/).
// Paths such as `live.gold.horizons[hz].score` are JSON paths inside the published data files.

export const DATA_BASE = 'https://ctcqnsyjowxlbegpctkm.supabase.co/storage/v1/object/public/gold-dashboard/';

/** The seven public data files the app reads (plain GET, no credentials), plus the build manifest the shell page reads. */
export const FILES = [
  { id: 'live', path: 'data/live.json', writtenBy: 'gold-live (every 2 min)', appPoll: '60 s',
    holds: 'Quotes and indicator readings, both metal assessments (composite scores, groups, members, confidence), technical frames, event risk, this week\'s calendar, headlines, "why is gold moving", narratives, previous reading, per-source health.' },
  { id: 'daily', path: 'data/daily.json', writtenBy: 'gold-daily (:07 and :37 each hour)', appPoll: '10 min',
    holds: 'Five years of daily series for every indicator, the backtest (scores, group readings, forward returns, stats, weights) per metal and horizon, rolling regime correlations, seasonality.' },
  { id: 'macro', path: 'data/macro.json', writtenBy: 'gold-macro (every 6 h) and release retries', appPoll: '15 min',
    holds: 'Periodic US release views (latest, history, surprise, next date), CFTC positioning rows, FOMC dates, the Fed target range.' },
  { id: 'reports', path: 'data/reports.json', writtenBy: 'gold-reports (every 5 min)', appPoll: '2 min',
    holds: 'Component-level analysis of each official report (jobs, CPI, PPI, JOLTS, PCE, GDP), market-reaction checks, the track record.' },
  { id: 'schedule', path: 'data/schedule.json', writtenBy: 'gold-schedule (hourly)', appPoll: '5 min',
    holds: 'The next 12 months of relevant US releases with impact, basis (official / estimated / confirmed) and moved-date flags, plus calendar-source status.' },
  { id: 'charts', path: 'data/charts.json', writtenBy: 'gold-live (every 2 min)', appPoll: '5 min',
    holds: 'Gold and silver futures bars: 15-minute, 1-hour and daily. Each bar is [unix seconds, open, high, low, close, volume].' },
  { id: 'history', path: 'data/history.json', writtenBy: 'gold-live (a snapshot every 30 min)', appPoll: '5 min',
    holds: 'Saved live readings: price, score, bias and confidence for both metals, technical score and event-risk level.' },
  { id: 'manifest', path: 'app/manifest.json', writtenBy: 'scripts/publish-app.mjs (on each UI publish)', appPoll: 'shell checks every 10 min',
    holds: 'The current app build version and the paths of its JS and CSS files. A new version makes open pages reload themselves.' },
];

/** Behaviour shared by every page. */
export const GLOBAL = {
  routing: 'Hash router (src/data.tsx useRoute). The part before the first "/" picks the page; an unknown or empty route shows the Command Centre. Some pages read a second part: #/releases/<report>, #/calendar/year.',
  loading: 'src/data.tsx loads all seven files on start, then re-reads each on its own timer (src/config.ts POLL) while the tab is visible. Each read revalidates with the file\'s ETag; if generatedAt is unchanged the page is not re-rendered. Returning to the tab re-reads live and charts at once. A failed read keeps the last good data and turns the header dot amber. Until live.json arrives, a skeleton is shown.',
  shell: 'shell/index.html (the page served by Netlify and Cloudflare) applies the saved theme before paint, loads the build named in app/manifest.json, and re-checks the manifest every 10 minutes; a new version reloads the page.',
  writes: 'The browser never writes anywhere. The only things it stores are display preferences in localStorage (listed under Preferences).',
  elements: [
    { el: 'Brand mark "Au Gold Intelligence"', type: 'link', does: 'Goes to #/command.', reveals: 'Nothing new.' },
    { el: 'Tab bar (8 tabs)', type: 'tabs', does: 'Sets the hash route; the gold-edged indicator slides to the active tab and the tab scrolls into view on narrow screens.', reveals: 'The selected page.' },
    { el: 'XAU ticker (header)', type: 'display', does: 'Tweens to the new price on each live refresh and flashes blue (up) or red (down).', reveals: 'Gold spot price and 1-day change.', data: ['live.indicators.gold.value', 'live.indicators.gold.d1'] },
    { el: 'Status dot and text (header)', type: 'display, hover title', does: 'Green pulsing = market open and data under 10 min old; green = fresh but closed; amber = last fetch failed (hover shows the error); grey = stale.', reveals: 'Market open/closed and the age of the live data.', data: ['live.marketOpen', 'live.generatedAt'] },
    { el: 'Theme switch (sun/moon)', type: 'button', does: 'Toggles dark/light; saved as gi.theme.', reveals: 'Nothing; display only.' },
    { el: 'Indicator tiles', type: 'hover', does: 'Hovering a tile shows the indicator\'s explanation; hovering the sparkline shows the date and value under the pointer; the dot\'s title gives its signal for gold.', reveals: 'Indicator definition, recent daily values.', data: ['live.indicators[id]: value, d1, d5, d20, asOf, stale, spark', 'daily.dates (dates for the sparkline)', 'signal from live.gold.horizons.short.groups[].members[]'] },
    { el: 'Price/time charts (TradingView lightweight-charts)', type: 'chart control', does: 'Crosshair hover updates the legend with each series\' value and the time; drag to pan and scroll/pinch to zoom (vertical touch drag is disabled so the page still scrolls). Charts refit when their range or metal changes.', reveals: 'Exact values at any point.' },
    { el: 'Bar and column mini-charts', type: 'hover', does: 'Hovering a bar shows a tooltip with its period and value.', reveals: 'Exact period values.' },
    { el: 'Footer data-source status', type: 'expandable section', does: 'Click to expand a list of every data source with its status and when it last updated.', reveals: 'How many sources are delayed, which ones, and for how long the page has been showing their last good data; BLS is marked as a known limitation.', data: ['live.health'] },
    { el: 'Footer "TradingView" link', type: 'external link', does: 'Opens tradingview.com in a new tab (chart library attribution).', reveals: 'Nothing about the data.' },
  ],
};

/** Saved display preferences (localStorage, this browser only). None is sent anywhere. */
export const PREFS = [
  { key: 'gi.theme', values: 'dark | light', default: 'system setting', usedBy: 'Theme switch (all pages)' },
  { key: 'gi.hz', values: 'short | medium', default: 'short', usedBy: 'Horizon toggle: Command Centre and Gold & Silver outlook cards, Engine, History (shared)' },
  { key: 'gi.metal', values: 'gold | silver', default: 'gold', usedBy: 'Metal toggle: Gold & Silver, Engine, History (shared)' },
  { key: 'gi.tf', values: 'm15 | h1 | h4 | d1', default: 'h1', usedBy: 'Gold & Silver chart timeframe' },
  { key: 'gi.macroRange', values: '6m | 1y | 2y', default: '1y', usedBy: 'Macro chart range' },
  { key: 'gi.calImp', values: 'high | med | all', default: 'med', usedBy: 'Calendar (this week) impact filter' },
  { key: 'gi.calRegion', values: 'us | all', default: 'us', usedBy: 'Calendar (this week) region filter' },
  { key: 'gi.yearImp', values: 'high | med | all', default: 'med', usedBy: 'Calendar (next 12 months) impact filter' },
  { key: 'gi.relRows', values: 'all | scored', default: 'all', usedBy: 'Releases "Inside the report" rows' },
  { key: 'gi.report', values: 'jobs | cpi | ppi | jolts | pce | gdp', default: 'most recent release', usedBy: 'Releases: last selected report' },
  { key: 'gi.newsChan', values: 'all | a topic in live.news[].channel', default: 'all', usedBy: 'Global news topic filter' },
];

/** Numbers the browser calculates itself (not stored in any data file). The audit console reproduces each with the same code. */
export const CLIENT_CALCS = [
  { what: 'Scorecard (5 pillars, agreement count, summary)', where: 'Command Centre, Gold & Silver', code: 'shared/scorecard.ts buildScorecard(); published as live.scorecard by the refresh function, the page computes it only if that is missing', inputs: 'live[metal].horizons.short (fundamental), reports.reports (economic releases: last 3 periods of each report weighted 1, 1/2, 1/4; jobs and CPI weigh most), macro.cftc[metal] (positioning: 4-week change in net longs vs its usual size, trimmed 40% at a 3-year extreme), daily.seasonality[metal] (current month), live.technical[metal].score' },
  { what: 'Coming up list', where: 'Command Centre', code: 'shared/schedule.ts nearEvents(), dropAt()', inputs: 'schedule.events: due within 3 days, or released and not yet past the hold (3 h after release; high impact until the New York close). Released items are matched to reports.reports within 12 h for the reading and verdict.' },
  { what: 'Group contribution bars', where: 'Outlook card (Command Centre, Gold & Silver)', code: 'src/components/widgets.tsx groupContrib()', inputs: 'Sum of member contrib in each live[metal].horizons[hz].groups[]' },
  { what: 'Day change in dollars on the hero', where: 'Command Centre', code: 'src/pages/Command.tsx', inputs: 'live.indicators.gold.value − live.indicators.gold.prev' },
  { what: 'Intraday gold chart', where: 'Command Centre', code: 'src/pages/Command.tsx, barsToCandles()', inputs: 'charts.gold.m15, last 200 bars, close prices' },
  { what: 'EMA 20, EMA 50 (exponential) and MA 200 (simple) on the candle chart', where: 'Gold & Silver', code: 'shared/util.ts ema(), sma()', inputs: 'Close prices of charts[metal][tf]; 4H bars are built from 1H bars by shared/technical.ts resampleHours(h1, 4)' },
  { what: 'Close vs EMA 50 and vs MA 200 (%)', where: 'Gold & Silver timeframe table', code: 'src/pages/Metals.tsx', inputs: 'live.technical[metal].frames[]: (close / ema50 − 1) × 100, (close / ma200 − 1) × 100' },
  { what: 'Gold against other assets (indexed to 100)', where: 'Global', code: 'src/pages/Global.tsx indexed()', inputs: 'daily.series gld, copper, oil, spx; last 252 days, each divided by its first value' },
  { what: 'Policy uncertainty 20-day average', where: 'Global', code: 'src/pages/Global.tsx', inputs: 'daily.series.epu; needs at least 10 values in the 20-day window' },
  { what: 'Positioning: week change and share of open interest', where: 'Global', code: 'src/pages/Global.tsx', inputs: 'macro.cftc[metal] last two rows: net − previous net; net / oi × 100' },
  { what: '2-year minus fed funds, in basis points, and its wording', where: 'Macro', code: 'src/pages/Macro.tsx', inputs: 'live.indicators.policy.value × 100; below −0.10 = cuts priced, above +0.10 = higher rates priced' },
  { what: 'Next FOMC decision', where: 'Macro, Calendar', code: 'src/pages/Macro.tsx', inputs: 'First macro.fomc[] whose end date at 19:00 UTC is in the future' },
  { what: 'Confidence points per part', where: 'Engine', code: 'src/pages/Engine.tsx', inputs: 'confParts[k] × weight (agreement 30, coverage 20, freshness 10, regime 20, confirmation 20)' },
  { what: 'Weight lab rescoring and its statistics', where: 'History', code: 'shared/backtest.ts rescore(), computeStats()', inputs: 'daily.backtest[metal].groups[hz], .fwd[hz] and the slider weights; runs in this browser only and is never saved or sent' },
  { what: 'Seasonality hit count', where: 'Gold & Silver', code: 'src/components/scorecard.tsx', inputs: 'round(win × n) of n years per month' },
];

/** The eight pages. */
export const PAGES = [
  {
    id: 'command', label: 'Command Centre', route: '#/command', file: 'src/pages/Command.tsx',
    purpose: 'The read in seconds: gold price, the fundamental outlook, technical momentum, event risk, upcoming releases, the scorecard, the seven core indicators, why gold is moving, the assessment, the latest release and headlines.',
    files: ['live', 'charts', 'daily', 'reports', 'schedule', 'macro'],
    filters: [{ control: 'Horizon (outlook card)', options: 'Short 1–2 weeks | Medium 1–3 months', pref: 'gi.hz' }],
    elements: [
      { el: 'Gold hero card', type: 'display, chart', does: 'Large price that tweens on refresh; the glow behind it scales with the size of the day\'s move (|d1| / 2%, capped at 1). Intraday area chart with crosshair.', reveals: 'Spot price, 1-day % and $ change, 5-day and 20-day %, gold futures 15-minute closes, silver price and change, gold/silver ratio, silver short-term outlook and score.', data: ['live.indicators.gold.{value,prev,d1,d5,d20}', 'charts.gold.m15', 'live.indicators.silver.{value,d1}', 'live.indicators.gsr.value', 'live.silver.horizons.short.{outlook,score}', 'live.marketOpen'] },
      { el: 'Gold fundamental outlook card', type: 'segmented toggle', does: 'Horizon toggle switches between the 5-day (short) and 20-day (medium) composites.', reveals: 'Outlook label (5 states), conviction, score −100..+100 on a scale, confidence 0–100 with reasons, liquidity-stress warning, points by factor group, and (short horizon only) the previous saved reading.', data: ['live.gold.horizons[hz].{outlook,bias,strength,score,confidence,confLabel,confReasons,liquidityStress,groups[].members[].contrib}', 'live.previous.{at,goldScore}'] },
      { el: 'Technical momentum card', type: 'display, hover', does: 'Hovering a timeframe chip shows its RSI.', reveals: 'Overall trend state and score, the state on 1H, 4H, D and W, a note.', data: ['live.technical.gold.{state,score,note,frames[].{tf,state,rsi}}'] },
      { el: 'Event risk card', type: 'display', does: '—', reveals: 'Low / Elevated / High, the reason, and the next high-impact event with countdown.', data: ['live.eventRisk.{level,reason,next}'] },
      { el: 'Coming up strip', type: 'links', does: '"Full year →" opens #/calendar/year. After a release, "Read: <stance>" opens #/releases/<report>.', reveals: 'Releases due within 3 days: impact, countdown, title, period, local time, publisher, forecast or actual, "estimated" or "moved from" tags (hover for detail), and after release the report reading and market-check verdict. If none, the next high-impact release.', data: ['schedule.events (filtered client-side)', 'reports.reports (matched within 12 h)'] },
      { el: 'Gold scorecard', type: 'links', does: 'Each pillar is a link: Fundamental → #/engine, Economic releases → #/releases, Futures positioning → #/global, Seasonality and Technical trend → #/metals.', reveals: 'Five pillars on −100..+100 with labels and explanations, the agreement count, a summary sentence. Not summed.', data: ['live.scorecard.gold (published); fallback client-side buildScorecard()'] },
      { el: 'The seven core indicators', type: 'tiles, hover', does: 'See global tile behaviour.', reveals: 'DXY, US 10Y, US 2Y, Real 10Y (TIPS), Breakeven 10Y, S&P 500, VIX: value, 1-day change, 90-day sparkline, 5-day and 20-day change, signal for gold (blue/red/grey dot). US 10Y has no dot: it is counted through its two parts.', data: ['live.indicators.{dxy,us10y,us2y,real10,be10,spx,vix}', 'member signals from live.gold.horizons.short'] },
      { el: 'Why is gold moving?', type: 'link', does: '"Details" opens #/releases when a release was today.', reveals: 'Headline and detail, drivers in line with and against the move, gold\'s move in EUR, JPY and CNY, today\'s official release.', data: ['live.why.{headline,detail,consistent,against,crossCcy}', 'live.narrative.gold.release'] },
      { el: 'Assessment', type: 'display', does: '—', reveals: 'Assessment text, horizon text, supporting and opposing drivers, feeders, invalidation levels, what changed, price confirmation, caveats.', data: ['live.narrative.gold'] },
      { el: 'Latest official release', type: 'link', does: '"Full analysis" opens #/releases/<report>.', reveals: 'The most recent report, its stance and score, verdict, first takeaway and reaction text.', data: ['reports.reports (latest by releasedAt)'] },
      { el: 'Headlines', type: 'external links', does: 'Each opens the article in a new tab.', reveals: 'Up to 10 headlines with source, age and topic tag.', data: ['live.news[0..9]'] },
    ],
  },
  {
    id: 'macro', label: 'Macro', route: '#/macro', file: 'src/pages/Macro.tsx',
    purpose: 'Rates, inflation expectations, the dollar, risk, the Fed, and the periodic US releases.',
    files: ['live', 'daily', 'macro'],
    filters: [{ control: 'Chart range', options: '6M (126 trading days) | 1Y (252) | 2Y (520)', pref: 'gi.macroRange' }, { control: 'Release card Table/Chart', options: 'Chart | Table (not saved)', pref: null }],
    elements: [
      { el: 'Chart range toggle', type: 'segmented toggle', does: 'Trims the 10-year split, Fed and dollar charts to the last 126, 252 or 520 trading days.', reveals: 'Longer or shorter history.', data: ['daily.dates', 'daily.series.*'] },
      { el: 'Rates tiles', type: 'tiles', does: 'Global tile behaviour.', reveals: 'Real 10Y, breakeven 10Y, 5y5y forward inflation, US 2Y, US 10Y, 2s10s curve, 2Y − fed funds.', data: ['live.indicators.{real10,be10,fwd5y5y,us2y,us10y,curve,policy}'] },
      { el: '10-year yield split chart', type: 'chart', does: 'Crosshair.', reveals: 'Real yield, breakeven and nominal 10-year, daily.', data: ['daily.series.{real10,be10,us10y}'] },
      { el: 'Fed card', type: 'display, chart', does: 'Crosshair on the mini chart.', reveals: 'Target range, effective rate, next decision date (and whether it has projections), 2Y − fed funds in bp with its wording, US 2Y vs fed funds chart.', data: ['macro.target', 'live.indicators.effr.value', 'macro.fomc', 'live.indicators.policy.value', 'daily.series.{us2y,effr}'] },
      { el: 'Dollar & risk tiles', type: 'tiles', does: 'Global tile behaviour.', reveals: 'DXY, VIX, MOVE, credit appetite, S&P 500, high-yield and Treasury ETFs.', data: ['live.indicators.{dxy,vix,move,credit,spx,hyg,ief}'] },
      { el: 'US Dollar Index chart', type: 'chart', does: 'Crosshair.', reveals: 'DXY daily over the selected range.', data: ['daily.series.dxy'] },
      { el: 'Release cards (12): payrolls, unemployment, hourly earnings, participation, JOLTS, CPI, core CPI, PCE, core PCE, PPI, GDP, fed funds', type: 'button, link, hover', does: '"Table"/"Chart" swaps the mini chart for a scrollable table of the last 24 periods (not saved). "Full report" opens #/releases/<report> (jobs, jolts, cpi, ppi, pce, gdp). Bars/points show their value on hover.', reveals: 'Latest value and period (preliminary flag), prior, forecast and whether the print was above/below, 24-period history, next release date, what it means for gold.', data: ['macro.releases[].{latest,history,surprise,next,goldNote,unit,decimals}'] },
    ],
  },
  {
    id: 'releases', label: 'Releases', route: '#/releases  ·  #/releases/<jobs|cpi|ppi|jolts|pce|gdp>', file: 'src/pages/Releases.tsx',
    purpose: 'Each official report read component by component, scored dovish/hawkish for gold, then checked against how the core indicators moved.',
    files: ['reports'],
    filters: [{ control: 'Report selection (table row)', options: 'jobs | cpi | ppi | jolts | pce | gdp', pref: 'gi.report and the route' }, { control: 'Inside the report rows', options: 'All | Scored only', pref: 'gi.relRows' }, { control: 'Track record length', options: 'First 10 | Show all (not saved)', pref: null }],
    elements: [
      { el: 'Latest reports table', type: 'selectable rows', does: 'Clicking a row (or its report button) selects that report, saves it as gi.report and sets #/releases/<id>. Hover on "Released" shows the exact local time.', reveals: 'Each report\'s period (and GDP estimate), release time, reading (stance and score), market-check verdict, next release.', data: ['reports.reports[]'] },
      { el: 'Reading card', type: 'display', does: '—', reveals: 'Stance, score on −100 hawkish .. +100 dovish, the gold read, takeaways (dot colour from the takeaway\'s ending), coverage %.', data: ['reports.reports[sel].{stance,score,goldRead,takeaways,coverage,releasedAt}'] },
      { el: 'Market check card', type: 'display, hover', does: 'Hover on the "day" tag explains close-to-close data.', reveals: 'Verdict, the market\'s own implied read, explanation, and for US 2Y, US 10Y, Real 10Y, Breakeven 10Y, DXY, S&P 500, VIX and Gold: expected direction, move at +30 min, +2 h and the close, and the check mark. Footnote gives the materiality thresholds and weights.', data: ['reports.reports[sel].expected', 'reports.reports[sel].reaction.{verdict,implied,impliedLabel,text,cells,marks}', 'shared/reactions.ts MATERIAL, IMPORTANCE'] },
      { el: 'Inside the report table', type: 'segmented toggle, hover', does: 'All / Scored only hides context rows. Hovering a "For gold" bar shows the component\'s z-score against trend and against consensus.', reveals: 'Every component: latest (annualised pace where given), prior and revision, 3- and 12-period averages, consensus, push for gold, read (hawkish / dovish / neutral / context), note.', data: ['reports.reports[sel].components[].{name,note,value,ann,prev,revision,avg3,avg12,consensus,s,zTrend,zCons,hawk,unit,decimals,signed}'] },
      { el: 'Reading by period chart', type: 'hover', does: 'Hover a column for its period and score.', reveals: 'The report\'s score for each past period against its own trend.', data: ['reports.reports[sel].history[].{p,score}'] },
      { el: 'How this report moves gold', type: 'display', does: '—', reveals: 'The expected direction of each core indicator if the reading holds, and the usual chain for this kind of report.', data: ['reports.reports[sel].{expected,kind}'] },
      { el: 'Track record', type: 'button, links', does: '"Show all N" / "Show fewer" expands the table (not saved). Report names link to #/releases/<report>.', reveals: 'Every scored release: date, report and period, reading, the market\'s implied read, 2Y / DXY / gold moves, verdict.', data: ['reports.track[]'] },
    ],
  },
  {
    id: 'calendar', label: 'Calendar', route: '#/calendar (this week)  ·  #/calendar/year (next 12 months)', file: 'src/pages/Calendar.tsx, src/components/schedule.tsx',
    purpose: 'This week\'s releases with forecasts and actuals, and the year ahead of relevant US releases.',
    files: ['live', 'macro', 'schedule'],
    filters: [{ control: 'View', options: 'This week | Next 12 months (sets the route)', pref: 'route' }, { control: 'Impact (week)', options: 'High impact | High + medium | All; FOMC always shown', pref: 'gi.calImp' }, { control: 'Region (week)', options: 'US | All regions (adds a Region column)', pref: 'gi.calRegion' }, { control: 'Impact (year)', options: 'High | High + medium | All', pref: 'gi.yearImp' }],
    elements: [
      { el: 'View toggle', type: 'segmented toggle', does: 'Switches the route between #/calendar and #/calendar/year.', reveals: 'Week table or year-ahead table.' },
      { el: 'This week table', type: 'segmented toggles', does: 'Impact and Region filters. Past rows are dimmed; the next event is highlighted with a countdown.', reveals: 'Time, impact, event, actual (from the feed or matched from the official release), forecast, previous, grouped by local day.', data: ['live.calendar[]', 'macro.releases[].surprise (actuals)'] },
      { el: 'Event risk card', type: 'display', does: '—', reveals: 'Level, reason, next event.', data: ['live.eventRisk'] },
      { el: 'FOMC meetings card', type: 'display', does: '—', reveals: 'The next 8 meetings, which have projections, and countdowns.', data: ['macro.fomc[]'] },
      { el: 'Next 12 months table', type: 'segmented toggle, links, hover', does: 'Impact filter. Titles of scored reports link to #/releases/<report>. Hover on tags explains "estimated", "confirmed" and "moved from". Rows due within 3 days are highlighted with a countdown.', reveals: 'Every release from 2 days ago through the schedule end: date, local time, impact, title and period, publisher, basis.', data: ['schedule.events[].{time,impact,title,period,agency,report,basis,moved}', 'schedule.through'] },
      { el: 'Impact colours and sources cards', type: 'display', does: '—', reveals: 'What counts as High/Medium/Low; each calendar source\'s status and coverage; when the schedule was rebuilt.', data: ['schedule.sources[].{name,ok,through}', 'schedule.generatedAt'] },
    ],
  },
  {
    id: 'global', label: 'Global', route: '#/global', file: 'src/pages/Global.tsx',
    purpose: 'Drivers outside US rates: currencies, commodities, uncertainty, positioning and news.',
    files: ['live', 'daily', 'macro'],
    filters: [{ control: 'News topic', options: 'All | each topic present in live.news', pref: 'gi.newsChan' }],
    elements: [
      { el: 'Currency, uncertainty and alternatives tiles', type: 'tiles', does: 'Global tile behaviour.', reveals: 'EUR/USD, USD/JPY, USD/CNH, economic policy uncertainty, bitcoin.', data: ['live.indicators.{eurusd,usdjpy,usdcnh,epu,btc}'] },
      { el: 'Commodity tiles', type: 'tiles', does: 'Global tile behaviour; the dot comes from the gold model, else the silver model.', reveals: 'WTI, Brent, copper, copper/gold ratio, solar equities.', data: ['live.indicators.{oil,brent,copper,cuau,tan}'] },
      { el: 'Gold against other assets chart', type: 'chart', does: 'Crosshair.', reveals: 'Past year of gold, copper, WTI and the S&P 500, indexed to 100.', data: ['daily.series.{gld,copper,oil,spx} (indexed client-side)'] },
      { el: 'Economic policy uncertainty chart', type: 'chart', does: 'Crosshair.', reveals: '20-day average of the daily index.', data: ['daily.series.epu (averaged client-side)'] },
      { el: 'Futures positioning cards (gold, silver)', type: 'chart', does: 'Crosshair.', reveals: 'Managed-money net long, week change, share of open interest, report date, and the net-long history.', data: ['macro.cftc.{gold,silver}[].{d,net,oi}'] },
      { el: 'News flow', type: 'segmented toggle, external links', does: 'Topic filter; each headline opens in a new tab.', reveals: 'Up to 30 headlines with source, age and topic.', data: ['live.news[]'] },
    ],
  },
  {
    id: 'metals', label: 'Gold & Silver', route: '#/metals', file: 'src/pages/Metals.tsx',
    purpose: 'Price structure and momentum by timeframe, plus each metal\'s own model, scorecard and seasonality.',
    files: ['live', 'charts', 'daily', 'reports', 'macro'],
    filters: [{ control: 'Metal', options: 'Gold | Silver', pref: 'gi.metal' }, { control: 'Timeframe', options: '15m | 1H | 4H (built from 1H) | Daily', pref: 'gi.tf' }, { control: 'Horizon (outlook card)', options: 'Short | Medium', pref: 'gi.hz' }],
    elements: [
      { el: 'Metal toggle', type: 'segmented toggle', does: 'Switches every card on the page between gold and silver.', reveals: 'The other metal\'s data and model.' },
      { el: 'Timeframe toggle', type: 'segmented toggle', does: 'Changes the candle chart\'s bars.', reveals: '15-minute, hourly, 4-hour or daily candles.', data: ['charts[metal].{m15,h1,d1}'] },
      { el: 'Candle chart', type: 'chart', does: 'Crosshair; legend shows OHLC close and each moving average.', reveals: 'Futures candles with EMA 20, EMA 50 and MA 200 (simple).', data: ['charts[metal][tf] (MAs computed client-side)'] },
      { el: 'Technical momentum card and Timeframes table', type: 'display, hover', does: 'Chip hover shows RSI.', reveals: 'Per timeframe (1H, 4H, D, W): trend, RSI 14, distance from EMA 50 and MA 200, MACD histogram sign.', data: ['live.technical[metal].frames[].{tf,state,rsi,close,ema50,ma200,macdHist}'] },
      { el: 'Related markets tiles', type: 'tiles', does: 'Global tile behaviour.', reveals: 'Gold: GLD, gold futures, miners (GDX), gold volatility (GVZ), gold/silver ratio, CFTC net. Silver: SLV, silver futures, ratio, copper, solar equities, CFTC net.', data: ['live.indicators.{gld,gc,gdx,gvz,gsr,cftcGold} or {slv,si,gsr,copper,tan,cftcSilver}'] },
      { el: 'Scorecard', type: 'links', does: 'Same as Command Centre, for the selected metal.', reveals: 'Five pillars for the selected metal.', data: ['live.scorecard[metal] (published); fallback client-side buildScorecard()'] },
      { el: 'Seasonality card', type: 'hover', does: 'Hover a month for average, median, years up, best and worst.', reveals: 'Average monthly return over 15 years plus this year, years up, current month marked.', data: ['daily.seasonality[metal].{from,to,months[]}'] },
      { el: 'Outlook card and Assessment', type: 'segmented toggle', does: 'Horizon toggle as on the Command Centre.', reveals: 'The selected metal\'s composite and narrative.', data: ['live[metal].horizons[hz]', 'live.narrative[metal]'] },
    ],
  },
  {
    id: 'engine', label: 'Engine', route: '#/engine', file: 'src/pages/Engine.tsx',
    purpose: 'How the outlook is built: the composite, confidence parts, the seven core indicators, every factor group and member, and the feeders.',
    files: ['live', 'reports'],
    filters: [{ control: 'Metal', options: 'Gold | Silver', pref: 'gi.metal' }, { control: 'Horizon', options: 'Short (5-day moves) | Medium (20-day moves)', pref: 'gi.hz' }, { control: 'Factor group rows', options: 'Collapsed | Expanded (per group, not saved)', pref: null }],
    elements: [
      { el: 'Metal and Horizon toggles', type: 'segmented toggles', does: 'Switch every table on the page.', reveals: 'The selected composite.' },
      { el: 'Composite score card', type: 'display', does: '—', reveals: 'Outlook and strength, score, thresholds (bias beyond ±20, lean beyond ±8), counts of bullish / bearish / neutral / no-data drivers.', data: ['live[metal].horizons[hz].{outlook,strength,score,counts}', 'shared/registry.ts BIAS_THRESHOLD, LEAN_THRESHOLD'] },
      { el: 'Confidence card', type: 'display', does: '—', reveals: 'Each confidence part as a 0–1 meter and its points out of 30/20/10/20/20.', data: ['live[metal].horizons[hz].{confidence,confLabel,confParts}'] },
      { el: 'Seven core indicators table', type: 'display', does: '—', reveals: 'Latest value, 5- or 20-day change, signal, points, how it counts (US 10Y: via real yield and breakeven).', data: ['live.indicators[core7]', 'live[metal].horizons[hz].groups[].members[]', 'shared/registry.ts CORE7'] },
      { el: 'Factor groups table', type: 'expandable rows, hover', does: 'Clicking a group name expands its members (not saved). Hover on the reading bar shows the group score.', reveals: 'Group: base weight, weight after overlap and which group it is shared with, score −1..1, signal, points, recent fit (holding / weak / inverted, with ρ). Member: share of the group, transform (level vs change), direction, z-score, oriented signal −1..1, points, stale flag.', data: ['live[metal].horizons[hz].groups[].{baseWeight,effWeight,overlap,score,signal,regime,members[].{w,dir,transform,z,s,signal,contrib,fresh}}', 'shared/registry.ts MODELS (explanations)'] },
      { el: 'Feeders table', type: 'link', does: '"Official releases" links to #/releases.', reveals: 'Each feeder\'s value, 5-day change, which core indicator it feeds and why; the latest report stance.', data: ['live.indicators[feeders]', 'shared/registry.ts FEEDERS', 'reports.reports (latest)'] },
      { el: 'Method and Kept separate cards', type: 'display', does: '—', reveals: 'Plain-language method and what is kept separate.' },
    ],
  },
  {
    id: 'history', label: 'History', route: '#/history', file: 'src/pages/History.tsx',
    purpose: 'How the model\'s calls have played out (look-ahead-safe backtest), a weight lab, rolling relationships and saved live readings.',
    files: ['daily', 'history', 'live'],
    filters: [{ control: 'Metal', options: 'Gold | Silver', pref: 'gi.metal' }, { control: 'Horizon', options: 'Short | Medium', pref: 'gi.hz' }, { control: 'Weight lab sliders', options: '0–50 per factor group (not saved)', pref: null }],
    elements: [
      { el: 'Metal and Horizon toggles', type: 'segmented toggles', does: 'Switch the statistics and charts.', reveals: 'The selected backtest.' },
      { el: 'Statistic tiles', type: 'display', does: '—', reveals: 'Rank correlation with the next move (n days), bullish and bearish hit rates against the base rate, average move after each call, misses.', data: ['daily.backtest[metal].stats[hz]'] },
      { el: 'Price and model score charts', type: 'chart', does: 'Crosshair.', reveals: 'ETF price and the daily model score; with custom weights, your score as a second line.', data: ['daily.backtest[metal].{dates,price,score[hz]}'] },
      { el: 'Weight lab', type: 'sliders, button', does: 'Sliders set each group\'s weight; the score and statistics are recomputed in this browser. "Reset" restores the model weights. Nothing is saved or sent; the live model is unaffected.', reveals: 'How rank correlation, hit rates and call counts would change with other weights.', data: ['daily.backtest[metal].{groups[hz],fwd[hz]}', 'shared/registry.ts MODELS weights'] },
      { el: 'Which groups have led', type: 'display', does: '—', reveals: 'Each group\'s rank correlation with the next move.', data: ['daily.backtest[metal].stats[hz].groupIC'] },
      { el: 'Relationship charts (6)', type: 'chart', does: 'Crosshair.', reveals: 'Rolling 120-day correlation of real 10Y, DXY, US 2Y, breakeven 10Y, S&P 500 and WTI with gold, and the latest value.', data: ['daily.regime.{dates,corr}'] },
      { el: 'Saved readings charts and table', type: 'chart, scroll', does: 'Crosshair; the table scrolls.', reveals: 'Price and short-term score saved every 30 minutes; the last 60 readings with bias.', data: ['history.snapshots[].{t,gp,gs,gb,sp,ss,sb}'] },
    ],
  },
];
