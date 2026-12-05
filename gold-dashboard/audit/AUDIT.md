# Gold Intelligence: audit reference

Generated 2026-12-05T18:15:17.814Z by `audit/gen-doc.mjs` from `audit/inventory.mjs` and the live public data files.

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

## 1. How to use the audit console

From the project folder (`gold-dashboard/`), after `npm install`:

```bash
node audit/check-readonly.mjs                     # verifies the console cannot write or trigger anything
npx vite --config audit/vite.config.ts            # opens the console at http://localhost:4180
node audit/gen-doc.mjs                            # regenerates this document with a fresh snapshot
npx tsc --noEmit -p audit/tsconfig.json           # type-checks the console
```

The console runs only on your own machine and has six tabs:

- **Overview & freshness:** each data file's HTTP status, size, storage timestamp, `generatedAt` and age; the deployed build version; per-source health; calendar-source status.
- **Pages & interactions:** section 5 of this document, interactive.
- **Filters, timeframes & drill-downs:** sections 6 and 7.
- **Client-side calculations:** section 8.
- **Diagnostics:** the panels in section 9, with their own Gold/Silver and Short/Medium switches. These switches are kept in memory only, not saved.
- **Raw data:** a collapsible tree of every file, with go-to-path, key/value search, copy-path and download.

"Re-read files" fetches the files again. There is no automatic polling.

## 2. Safety guarantees

- **Separate from the app.** The console lives entirely in `audit/` with its own build config (`audit/vite.config.ts`). The app's `vite.config.ts`, `package.json`, `src/`, `shared/`, `supabase/`, `shell/` and `scripts/` are unchanged. `publish-app.mjs` builds only the app, so the console cannot be published by accident.
- **Reads public files only.** It makes plain GET requests, with no credentials, to the same eight public files any visitor downloads. A test run recorded no other network requests.
- **No secrets to expose.** The console holds no keys. A defensive pass masks anything shaped like a credential before display; on the current files it masks nothing.
- **Pure functions only.** Where the app calculates in the browser, the console imports the same pure functions from `shared/`: `buildScorecard`, `nearEvents`, `dropAt`, `ema`, `sma`, `resampleHours`, `seasonRead`. They take inputs and return values, with no side effects.
- **Enforced by a check.** `audit/check-readonly.mjs` fails if the console contains any of the following:
  - a write HTTP method, or a fetch to anything but the public data URL;
  - the refresh function, the database or management API, or a non-public storage path;
  - localStorage, sessionStorage or cookie writes;
  - another network channel (beacons, web sockets, XHR or server-sent events);
  - a credential name or auth header;
  - an import of the app's polling layer.

  It also fails if the app or the engine ever imports the console. It was tested with a planted violation, and failed as expected.

## 3. Data files and timestamps

All files are served from `https://ctcqnsyjowxlbegpctkm.supabase.co/storage/v1/object/public/gold-dashboard/`. Every data file carries a `generatedAt` ISO timestamp, and the HTTP `Last-Modified` header gives the storage write time.

| File | Written by | App re-reads | Holds | Status at 2026-12-05T18:15Z | generatedAt |
|---|---|---|---|---|---|
| `data/live.json` | gold-live (every 2 min) | 60 s | Quotes and indicator readings, both metal assessments (composite scores, groups, members, confidence), technical frames, event risk, this week's calendar, headlines, "why is gold moving", narratives, previous reading, per-source health. | 200 | 2026-12-05T18:14:00.554Z |
| `data/daily.json` | gold-daily (:07 and :37 each hour) | 10 min | Five years of daily series for every indicator, the backtest (scores, group readings, forward returns, stats, weights) per metal and horizon, rolling regime correlations, seasonality. | 200 | 2026-12-05T18:07:00.901Z |
| `data/macro.json` | gold-macro (every 6 h) and release retries | 15 min | Periodic US release views (latest, history, surprise, next date), CFTC positioning rows, FOMC dates, the Fed target range. | 200 | 2026-12-05T18:13:00.090Z |
| `data/reports.json` | gold-reports (every 5 min) | 2 min | Component-level analysis of each official report (jobs, CPI, PPI, JOLTS, PCE, GDP), market-reaction checks, the track record. | 200 | 2026-12-05T18:11:01.012Z |
| `data/schedule.json` | gold-schedule (hourly) | 5 min | The next 12 months of relevant US releases with impact, basis (official / estimated / confirmed) and moved-date flags, plus calendar-source status. | 200 | 2026-12-05T17:19:00.529Z |
| `data/charts.json` | gold-live (every 2 min) | 5 min | Gold and silver futures bars: 15-minute, 1-hour and daily. Each bar is [unix seconds, open, high, low, close, volume]. | 200 | 2026-12-05T18:14:00.554Z |
| `data/history.json` | gold-live (a snapshot every 30 min) | 5 min | Saved live readings: price, score, bias and confidence for both metals, technical score and event-risk level. | 200 | 2026-12-05T18:02:01.041Z |
| `app/manifest.json` | scripts/publish-app.mjs (on each UI publish) | shell checks every 10 min | The current app build version and the paths of its JS and CSS files. A new version makes open pages reload themselves. | 200 | version ac4ead7520f4 |

The refresh schedule (Postgres pg_cron, server side) is: live every 2 min; reports at minutes 1-59/5; daily at :07 and :37; macro at :13 every 6 h; schedule at :19 hourly; prune daily at 03:41 UTC.

## 4. Behaviour on every page

- **Routing:** Hash router (src/data.tsx useRoute). The part before the first "/" picks the page; an unknown or empty route shows the Command Centre. Some pages read a second part: #/releases/&lt;report&gt;, #/calendar/year.
- **Loading:** src/data.tsx loads all seven files on start, then re-reads each on its own timer (src/config.ts POLL) while the tab is visible. Each read revalidates with the file's ETag; if generatedAt is unchanged the page is not re-rendered. Returning to the tab re-reads live and charts at once. A failed read keeps the last good data and turns the header dot amber. Until live.json arrives, a skeleton is shown.
- **Shell page:** shell/index.html (the page served by Netlify and Cloudflare) applies the saved theme before paint, loads the build named in app/manifest.json, and re-checks the manifest every 10 minutes; a new version reloads the page.
- **Writes:** The browser never writes anywhere. The only things it stores are display preferences in localStorage (listed under Preferences).

| Element | Type | What it does | What it reveals | Data |
|---|---|---|---|---|
| Brand mark "Au Gold Intelligence" | link | Goes to #/command. | Nothing new. |  |
| Tab bar (8 tabs) | tabs | Sets the hash route; the gold-edged indicator slides to the active tab and the tab scrolls into view on narrow screens. | The selected page. |  |
| XAU ticker (header) | display | Tweens to the new price on each live refresh and flashes blue (up) or red (down). | Gold spot price and 1-day change. | `live.indicators.gold.value`<br>`live.indicators.gold.d1` |
| Status dot and text (header) | display, hover title | Green pulsing = market open and data under 10 min old; green = fresh but closed; amber = last fetch failed (hover shows the error); grey = stale. | Market open/closed and the age of the live data. | `live.marketOpen`<br>`live.generatedAt` |
| Theme switch (sun/moon) | button | Toggles dark/light; saved as gi.theme. | Nothing; display only. |  |
| Indicator tiles | hover | Hovering a tile shows the indicator's explanation; hovering the sparkline shows the date and value under the pointer; the dot's title gives its signal for gold. | Indicator definition, recent daily values. | `live.indicators[id]: value, d1, d5, d20, asOf, stale, spark`<br>`daily.dates (dates for the sparkline)`<br>`signal from live.gold.horizons.short.groups[].members[]` |
| Price/time charts (TradingView lightweight-charts) | chart control | Crosshair hover updates the legend with each series' value and the time; drag to pan and scroll/pinch to zoom (vertical touch drag is disabled so the page still scrolls). Charts refit when their range or metal changes. | Exact values at any point. |  |
| Bar and column mini-charts | hover | Hovering a bar shows a tooltip with its period and value. | Exact period values. |  |
| Footer "TradingView" link | external link | Opens tradingview.com in a new tab (chart library attribution). | Nothing about the data. |  |

## 5. The eight pages

| # | Page | Route | Source file | Data files |
|---|---|---|---|---|
| 1 | Command Centre | #/command | src/pages/Command.tsx | live, charts, daily, reports, schedule, macro |
| 2 | Macro | #/macro | src/pages/Macro.tsx | live, daily, macro |
| 3 | Releases | #/releases  ·  #/releases/&lt;jobs\|cpi\|ppi\|jolts\|pce\|gdp&gt; | src/pages/Releases.tsx | reports |
| 4 | Calendar | #/calendar (this week)  ·  #/calendar/year (next 12 months) | src/pages/Calendar.tsx, src/components/schedule.tsx | live, macro, schedule |
| 5 | Global | #/global | src/pages/Global.tsx | live, daily, macro |
| 6 | Gold & Silver | #/metals | src/pages/Metals.tsx | live, charts, daily, reports, macro |
| 7 | Engine | #/engine | src/pages/Engine.tsx | live, reports |
| 8 | History | #/history | src/pages/History.tsx | daily, history, live |

### 5.1 Command Centre

- **Route:** `#/command`
- **Source:** `src/pages/Command.tsx`
- **Purpose:** The read in seconds: gold price, the fundamental outlook, technical momentum, event risk, upcoming releases, the scorecard, the seven core indicators, why gold is moving, the assessment, the latest release and headlines.
- **Data files:** live, charts, daily, reports, schedule, macro

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Gold hero card** | display, chart | Large price that tweens on refresh; the glow behind it scales with the size of the day's move (\|d1\| / 2%, capped at 1). Intraday area chart with crosshair. | Spot price, 1-day % and $ change, 5-day and 20-day %, gold futures 15-minute closes, silver price and change, gold/silver ratio, silver short-term outlook and score. | `live.indicators.gold.{value,prev,d1,d5,d20}`<br>`charts.gold.m15`<br>`live.indicators.silver.{value,d1}`<br>`live.indicators.gsr.value`<br>`live.silver.horizons.short.{outlook,score}`<br>`live.marketOpen` |
| **Gold fundamental outlook card** | segmented toggle | Horizon toggle switches between the 5-day (short) and 20-day (medium) composites. | Outlook label (5 states), conviction, score −100..+100 on a scale, confidence 0–100 with reasons, liquidity-stress warning, points by factor group, and (short horizon only) the previous saved reading. | `live.gold.horizons[hz].{outlook,bias,strength,score,confidence,confLabel,confReasons,liquidityStress,groups[].members[].contrib}`<br>`live.previous.{at,goldScore}` |
| **Technical momentum card** | display, hover | Hovering a timeframe chip shows its RSI. | Overall trend state and score, the state on 1H, 4H, D and W, a note. | `live.technical.gold.{state,score,note,frames[].{tf,state,rsi}}` |
| **Event risk card** | display | — | Low / Elevated / High, the reason, and the next high-impact event with countdown. | `live.eventRisk.{level,reason,next}` |
| **Coming up strip** | links | "Full year →" opens #/calendar/year. After a release, "Read: &lt;stance&gt;" opens #/releases/&lt;report&gt;. | Releases due within 3 days: impact, countdown, title, period, local time, publisher, forecast or actual, "estimated" or "moved from" tags (hover for detail), and after release the report reading and market-check verdict. If none, the next high-impact release. | `schedule.events (filtered client-side)`<br>`reports.reports (matched within 12 h)` |
| **Gold scorecard** | links | Each pillar is a link: Fundamental → #/engine, Economic releases → #/releases, Futures positioning → #/global, Seasonality and Technical trend → #/metals. | Five pillars on −100..+100 with labels and explanations, the agreement count, a summary sentence. Not summed. | `client-side buildScorecard() (see Client-side calculations)` |
| **The seven core indicators** | tiles, hover | See global tile behaviour. | DXY, US 10Y, US 2Y, Real 10Y (TIPS), Breakeven 10Y, S&P 500, VIX: value, 1-day change, 90-day sparkline, 5-day and 20-day change, signal for gold (blue/red/grey dot). US 10Y has no dot: it is counted through its two parts. | `live.indicators.{dxy,us10y,us2y,real10,be10,spx,vix}`<br>`member signals from live.gold.horizons.short` |
| **Why is gold moving?** | link | "Details" opens #/releases when a release was today. | Headline and detail, drivers in line with and against the move, gold's move in EUR, JPY and CNY, today's official release. | `live.why.{headline,detail,consistent,against,crossCcy}`<br>`live.narrative.gold.release` |
| **Assessment** | display | — | Assessment text, horizon text, supporting and opposing drivers, feeders, invalidation levels, what changed, price confirmation, caveats. | `live.narrative.gold` |
| **Latest official release** | link | "Full analysis" opens #/releases/&lt;report&gt;. | The most recent report, its stance and score, verdict, first takeaway and reaction text. | `reports.reports (latest by releasedAt)` |
| **Headlines** | external links | Each opens the article in a new tab. | Up to 10 headlines with source, age and topic tag. | `live.news[0..9]` |

**Filters and selectable views:** Horizon (outlook card) (Short 1–2 weeks | Medium 1–3 months; remembered as gi.hz).

### 5.2 Macro

- **Route:** `#/macro`
- **Source:** `src/pages/Macro.tsx`
- **Purpose:** Rates, inflation expectations, the dollar, risk, the Fed, and the periodic US releases.
- **Data files:** live, daily, macro

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Chart range toggle** | segmented toggle | Trims the 10-year split, Fed and dollar charts to the last 126, 252 or 520 trading days. | Longer or shorter history. | `daily.dates`<br>`daily.series.*` |
| **Rates tiles** | tiles | Global tile behaviour. | Real 10Y, breakeven 10Y, 5y5y forward inflation, US 2Y, US 10Y, 2s10s curve, 2Y − fed funds. | `live.indicators.{real10,be10,fwd5y5y,us2y,us10y,curve,policy}` |
| **10-year yield split chart** | chart | Crosshair. | Real yield, breakeven and nominal 10-year, daily. | `daily.series.{real10,be10,us10y}` |
| **Fed card** | display, chart | Crosshair on the mini chart. | Target range, effective rate, next decision date (and whether it has projections), 2Y − fed funds in bp with its wording, US 2Y vs fed funds chart. | `macro.target`<br>`live.indicators.effr.value`<br>`macro.fomc`<br>`live.indicators.policy.value`<br>`daily.series.{us2y,effr}` |
| **Dollar & risk tiles** | tiles | Global tile behaviour. | DXY, VIX, MOVE, credit appetite, S&P 500, high-yield and Treasury ETFs. | `live.indicators.{dxy,vix,move,credit,spx,hyg,ief}` |
| **US Dollar Index chart** | chart | Crosshair. | DXY daily over the selected range. | `daily.series.dxy` |
| **Release cards (12): payrolls, unemployment, hourly earnings, participation, JOLTS, CPI, core CPI, PCE, core PCE, PPI, GDP, fed funds** | button, link, hover | "Table"/"Chart" swaps the mini chart for a scrollable table of the last 24 periods (not saved). "Full report" opens #/releases/&lt;report&gt; (jobs, jolts, cpi, ppi, pce, gdp). Bars/points show their value on hover. | Latest value and period (preliminary flag), prior, forecast and whether the print was above/below, 24-period history, next release date, what it means for gold. | `macro.releases[].{latest,history,surprise,next,goldNote,unit,decimals}` |

**Filters and selectable views:** Chart range (6M (126 trading days) | 1Y (252) | 2Y (520); remembered as gi.macroRange); Release card Table/Chart (Chart | Table (not saved); not saved).

### 5.3 Releases

- **Route:** `#/releases` · `#/releases/<jobs|cpi|ppi|jolts|pce|gdp>`
- **Source:** `src/pages/Releases.tsx`
- **Purpose:** Each official report read component by component, scored dovish/hawkish for gold, then checked against how the core indicators moved.
- **Data files:** reports

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Latest reports table** | selectable rows | Clicking a row (or its report button) selects that report, saves it as gi.report and sets #/releases/&lt;id&gt;. Hover on "Released" shows the exact local time. | Each report's period (and GDP estimate), release time, reading (stance and score), market-check verdict, next release. | `reports.reports[]` |
| **Reading card** | display | — | Stance, score on −100 hawkish .. +100 dovish, the gold read, takeaways (dot colour from the takeaway's ending), coverage %. | `reports.reports[sel].{stance,score,goldRead,takeaways,coverage,releasedAt}` |
| **Market check card** | display, hover | Hover on the "day" tag explains close-to-close data. | Verdict, the market's own implied read, explanation, and for US 2Y, US 10Y, Real 10Y, Breakeven 10Y, DXY, S&P 500, VIX and Gold: expected direction, move at +30 min, +2 h and the close, and the check mark. Footnote gives the materiality thresholds and weights. | `reports.reports[sel].expected`<br>`reports.reports[sel].reaction.{verdict,implied,impliedLabel,text,cells,marks}`<br>`shared/reactions.ts MATERIAL, IMPORTANCE` |
| **Inside the report table** | segmented toggle, hover | All / Scored only hides context rows. Hovering a "For gold" bar shows the component's z-score against trend and against consensus. | Every component: latest (annualised pace where given), prior and revision, 3- and 12-period averages, consensus, push for gold, read (hawkish / dovish / neutral / context), note. | `reports.reports[sel].components[].{name,note,value,ann,prev,revision,avg3,avg12,consensus,s,zTrend,zCons,hawk,unit,decimals,signed}` |
| **Reading by period chart** | hover | Hover a column for its period and score. | The report's score for each past period against its own trend. | `reports.reports[sel].history[].{p,score}` |
| **How this report moves gold** | display | — | The expected direction of each core indicator if the reading holds, and the usual chain for this kind of report. | `reports.reports[sel].{expected,kind}` |
| **Track record** | button, links | "Show all N" / "Show fewer" expands the table (not saved). Report names link to #/releases/&lt;report&gt;. | Every scored release: date, report and period, reading, the market's implied read, 2Y / DXY / gold moves, verdict. | `reports.track[]` |

**Filters and selectable views:** Report selection (table row) (jobs | cpi | ppi | jolts | pce | gdp; remembered as gi.report and the route); Inside the report rows (All | Scored only; remembered as gi.relRows); Track record length (First 10 | Show all (not saved); not saved).

### 5.4 Calendar

- **Route:** `#/calendar (this week)` · `#/calendar/year (next 12 months)`
- **Source:** `src/pages/Calendar.tsx, src/components/schedule.tsx`
- **Purpose:** This week's releases with forecasts and actuals, and the year ahead of relevant US releases.
- **Data files:** live, macro, schedule

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **View toggle** | segmented toggle | Switches the route between #/calendar and #/calendar/year. | Week table or year-ahead table. |  |
| **This week table** | segmented toggles | Impact and Region filters. Past rows are dimmed; the next event is highlighted with a countdown. | Time, impact, event, actual (from the feed or matched from the official release), forecast, previous, grouped by local day. | `live.calendar[]`<br>`macro.releases[].surprise (actuals)` |
| **Event risk card** | display | — | Level, reason, next event. | `live.eventRisk` |
| **FOMC meetings card** | display | — | The next 8 meetings, which have projections, and countdowns. | `macro.fomc[]` |
| **Next 12 months table** | segmented toggle, links, hover | Impact filter. Titles of scored reports link to #/releases/&lt;report&gt;. Hover on tags explains "estimated", "confirmed" and "moved from". Rows due within 3 days are highlighted with a countdown. | Every release from 2 days ago through the schedule end: date, local time, impact, title and period, publisher, basis. | `schedule.events[].{time,impact,title,period,agency,report,basis,moved}`<br>`schedule.through` |
| **Impact colours and sources cards** | display | — | What counts as High/Medium/Low; each calendar source's status and coverage; when the schedule was rebuilt. | `schedule.sources[].{name,ok,through}`<br>`schedule.generatedAt` |

**Filters and selectable views:** View (This week | Next 12 months (sets the route); remembered as route); Impact (week) (High impact | High + medium | All; FOMC always shown; remembered as gi.calImp); Region (week) (US | All regions (adds a Region column); remembered as gi.calRegion); Impact (year) (High | High + medium | All; remembered as gi.yearImp).

### 5.5 Global

- **Route:** `#/global`
- **Source:** `src/pages/Global.tsx`
- **Purpose:** Drivers outside US rates: currencies, commodities, uncertainty, positioning and news.
- **Data files:** live, daily, macro

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Currency, uncertainty and alternatives tiles** | tiles | Global tile behaviour. | EUR/USD, USD/JPY, USD/CNH, economic policy uncertainty, bitcoin. | `live.indicators.{eurusd,usdjpy,usdcnh,epu,btc}` |
| **Commodity tiles** | tiles | Global tile behaviour; the dot comes from the gold model, else the silver model. | WTI, Brent, copper, copper/gold ratio, solar equities. | `live.indicators.{oil,brent,copper,cuau,tan}` |
| **Gold against other assets chart** | chart | Crosshair. | Past year of gold, copper, WTI and the S&P 500, indexed to 100. | `daily.series.{gld,copper,oil,spx} (indexed client-side)` |
| **Economic policy uncertainty chart** | chart | Crosshair. | 20-day average of the daily index. | `daily.series.epu (averaged client-side)` |
| **Futures positioning cards (gold, silver)** | chart | Crosshair. | Managed-money net long, week change, share of open interest, report date, and the net-long history. | `macro.cftc.{gold,silver}[].{d,net,oi}` |
| **News flow** | segmented toggle, external links | Topic filter; each headline opens in a new tab. | Up to 30 headlines with source, age and topic. | `live.news[]` |

**Filters and selectable views:** News topic (All | each topic present in live.news; remembered as gi.newsChan).

### 5.6 Gold & Silver

- **Route:** `#/metals`
- **Source:** `src/pages/Metals.tsx`
- **Purpose:** Price structure and momentum by timeframe, plus each metal's own model, scorecard and seasonality.
- **Data files:** live, charts, daily, reports, macro

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Metal toggle** | segmented toggle | Switches every card on the page between gold and silver. | The other metal's data and model. |  |
| **Timeframe toggle** | segmented toggle | Changes the candle chart's bars. | 15-minute, hourly, 4-hour or daily candles. | `charts[metal].{m15,h1,d1}` |
| **Candle chart** | chart | Crosshair; legend shows OHLC close and each moving average. | Futures candles with EMA 20, EMA 50 and MA 200 (simple). | `charts[metal][tf] (MAs computed client-side)` |
| **Technical momentum card and Timeframes table** | display, hover | Chip hover shows RSI. | Per timeframe (1H, 4H, D, W): trend, RSI 14, distance from EMA 50 and MA 200, MACD histogram sign. | `live.technical[metal].frames[].{tf,state,rsi,close,ema50,ma200,macdHist}` |
| **Related markets tiles** | tiles | Global tile behaviour. | Gold: GLD, gold futures, miners (GDX), gold volatility (GVZ), gold/silver ratio, CFTC net. Silver: SLV, silver futures, ratio, copper, solar equities, CFTC net. | `live.indicators.{gld,gc,gdx,gvz,gsr,cftcGold} or {slv,si,gsr,copper,tan,cftcSilver}` |
| **Scorecard** | links | Same as Command Centre, for the selected metal. | Five pillars for the selected metal. | `client-side buildScorecard()` |
| **Seasonality card** | hover | Hover a month for average, median, years up, best and worst. | Average monthly return over 15 years plus this year, years up, current month marked. | `daily.seasonality[metal].{from,to,months[]}` |
| **Outlook card and Assessment** | segmented toggle | Horizon toggle as on the Command Centre. | The selected metal's composite and narrative. | `live[metal].horizons[hz]`<br>`live.narrative[metal]` |

**Filters and selectable views:** Metal (Gold | Silver; remembered as gi.metal); Timeframe (15m | 1H | 4H (built from 1H) | Daily; remembered as gi.tf); Horizon (outlook card) (Short | Medium; remembered as gi.hz).

### 5.7 Engine

- **Route:** `#/engine`
- **Source:** `src/pages/Engine.tsx`
- **Purpose:** How the outlook is built: the composite, confidence parts, the seven core indicators, every factor group and member, and the feeders.
- **Data files:** live, reports

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Metal and Horizon toggles** | segmented toggles | Switch every table on the page. | The selected composite. |  |
| **Composite score card** | display | — | Outlook and strength, score, thresholds (bias beyond ±20, lean beyond ±8), counts of bullish / bearish / neutral / no-data drivers. | `live[metal].horizons[hz].{outlook,strength,score,counts}`<br>`shared/registry.ts BIAS_THRESHOLD, LEAN_THRESHOLD` |
| **Confidence card** | display | — | Each confidence part as a 0–1 meter and its points out of 30/20/10/20/20. | `live[metal].horizons[hz].{confidence,confLabel,confParts}` |
| **Seven core indicators table** | display | — | Latest value, 5- or 20-day change, signal, points, how it counts (US 10Y: via real yield and breakeven). | `live.indicators[core7]`<br>`live[metal].horizons[hz].groups[].members[]`<br>`shared/registry.ts CORE7` |
| **Factor groups table** | expandable rows, hover | Clicking a group name expands its members (not saved). Hover on the reading bar shows the group score. | Group: base weight, weight after overlap and which group it is shared with, score −1..1, signal, points, recent fit (holding / weak / inverted, with ρ). Member: share of the group, transform (level vs change), direction, z-score, oriented signal −1..1, points, stale flag. | `live[metal].horizons[hz].groups[].{baseWeight,effWeight,overlap,score,signal,regime,members[].{w,dir,transform,z,s,signal,contrib,fresh}}`<br>`shared/registry.ts MODELS (explanations)` |
| **Feeders table** | link | "Official releases" links to #/releases. | Each feeder's value, 5-day change, which core indicator it feeds and why; the latest report stance. | `live.indicators[feeders]`<br>`shared/registry.ts FEEDERS`<br>`reports.reports (latest)` |
| **Method and Kept separate cards** | display | — | Plain-language method and what is kept separate. |  |

**Filters and selectable views:** Metal (Gold | Silver; remembered as gi.metal); Horizon (Short (5-day moves) | Medium (20-day moves); remembered as gi.hz); Factor group rows (Collapsed | Expanded (per group, not saved); not saved).

### 5.8 History

- **Route:** `#/history`
- **Source:** `src/pages/History.tsx`
- **Purpose:** How the model's calls have played out (look-ahead-safe backtest), a weight lab, rolling relationships and saved live readings.
- **Data files:** daily, history, live

| Element | Type | What it does | What it reveals | Data (JSON paths) |
|---|---|---|---|---|
| **Metal and Horizon toggles** | segmented toggles | Switch the statistics and charts. | The selected backtest. |  |
| **Statistic tiles** | display | — | Rank correlation with the next move (n days), bullish and bearish hit rates against the base rate, average move after each call, misses. | `daily.backtest[metal].stats[hz]` |
| **Price and model score charts** | chart | Crosshair. | ETF price and the daily model score; with custom weights, your score as a second line. | `daily.backtest[metal].{dates,price,score[hz]}` |
| **Weight lab** | sliders, button | Sliders set each group's weight; the score and statistics are recomputed in this browser. "Reset" restores the model weights. Nothing is saved or sent; the live model is unaffected. | How rank correlation, hit rates and call counts would change with other weights. | `daily.backtest[metal].{groups[hz],fwd[hz]}`<br>`shared/registry.ts MODELS weights` |
| **Which groups have led** | display | — | Each group's rank correlation with the next move. | `daily.backtest[metal].stats[hz].groupIC` |
| **Relationship charts (6)** | chart | Crosshair. | Rolling 120-day correlation of real 10Y, DXY, US 2Y, breakeven 10Y, S&P 500 and WTI with gold, and the latest value. | `daily.regime.{dates,corr}` |
| **Saved readings charts and table** | chart, scroll | Crosshair; the table scrolls. | Price and short-term score saved every 30 minutes; the last 60 readings with bias. | `history.snapshots[].{t,gp,gs,gb,sp,ss,sb}` |

**Filters and selectable views:** Metal (Gold | Silver; remembered as gi.metal); Horizon (Short | Medium; remembered as gi.hz); Weight lab sliders (0–50 per factor group (not saved); not saved).

## 6. Filters, timeframes and drill-downs

| Page | Control | Options | Remembered as |
|---|---|---|---|
| Command Centre | Horizon (outlook card) | Short 1–2 weeks \| Medium 1–3 months | gi.hz |
| Macro | Chart range | 6M (126 trading days) \| 1Y (252) \| 2Y (520) | gi.macroRange |
| Macro | Release card Table/Chart | Chart \| Table (not saved) | not saved |
| Releases | Report selection (table row) | jobs \| cpi \| ppi \| jolts \| pce \| gdp | gi.report and the route |
| Releases | Inside the report rows | All \| Scored only | gi.relRows |
| Releases | Track record length | First 10 \| Show all (not saved) | not saved |
| Calendar | View | This week \| Next 12 months (sets the route) | route |
| Calendar | Impact (week) | High impact \| High + medium \| All; FOMC always shown | gi.calImp |
| Calendar | Region (week) | US \| All regions (adds a Region column) | gi.calRegion |
| Calendar | Impact (year) | High \| High + medium \| All | gi.yearImp |
| Global | News topic | All \| each topic present in live.news | gi.newsChan |
| Gold & Silver | Metal | Gold \| Silver | gi.metal |
| Gold & Silver | Timeframe | 15m \| 1H \| 4H (built from 1H) \| Daily | gi.tf |
| Gold & Silver | Horizon (outlook card) | Short \| Medium | gi.hz |
| Engine | Metal | Gold \| Silver | gi.metal |
| Engine | Horizon | Short (5-day moves) \| Medium (20-day moves) | gi.hz |
| Engine | Factor group rows | Collapsed \| Expanded (per group, not saved) | not saved |
| History | Metal | Gold \| Silver | gi.metal |
| History | Horizon | Short \| Medium | gi.hz |
| History | Weight lab sliders | 0–50 per factor group (not saved) | not saved |

**Drill-down routes and in-place expansions**

| Route or control | Opens |
|---|---|
| #/releases/&lt;jobs\|cpi\|ppi\|jolts\|pce\|gdp&gt; | One report's full analysis (Reading, Market check, Inside the report, Reading by period, How it moves gold) |
| #/calendar/year | Next 12 months of releases |
| Scorecard pillars (Command Centre, Gold & Silver) | Fundamental → #/engine · Economic releases → #/releases · Futures positioning → #/global · Seasonality and Technical trend → #/metals |
| "Full year →" (Coming up) | #/calendar/year |
| "Read: &lt;stance&gt;" (Coming up, after release) and "Full analysis" (Latest official release) | #/releases/&lt;report&gt; |
| Engine factor groups | Expand in place to show every member input |
| Macro release cards | "Table" shows 24 periods in place; "Full report" opens #/releases/&lt;report&gt; |
| Releases track record | "Show all N" expands in place |
| Headlines | Open the source article in a new tab |

## 7. Saved display preferences

These are stored in the browser's localStorage, on this device only. Nothing is sent anywhere.

| Key | Values | Default | Used by |
|---|---|---|---|
| `gi.theme` | dark \| light | system setting | Theme switch (all pages) |
| `gi.hz` | short \| medium | short | Horizon toggle: Command Centre and Gold & Silver outlook cards, Engine, History (shared) |
| `gi.metal` | gold \| silver | gold | Metal toggle: Gold & Silver, Engine, History (shared) |
| `gi.tf` | m15 \| h1 \| h4 \| d1 | h1 | Gold & Silver chart timeframe |
| `gi.macroRange` | 6m \| 1y \| 2y | 1y | Macro chart range |
| `gi.calImp` | high \| med \| all | med | Calendar (this week) impact filter |
| `gi.calRegion` | us \| all | us | Calendar (this week) region filter |
| `gi.yearImp` | high \| med \| all | med | Calendar (next 12 months) impact filter |
| `gi.relRows` | all \| scored | all | Releases "Inside the report" rows |
| `gi.report` | jobs \| cpi \| ppi \| jolts \| pce \| gdp | most recent release | Releases: last selected report |
| `gi.newsChan` | all \| a topic in live.news[].channel | all | Global news topic filter |

## 8. Numbers calculated in the browser

These values do not appear in any data file. The app computes them from the files when a page renders. An auditor comparing the screen with the JSON should expect them to be absent from the JSON.

| What | Shown on | Code | Inputs and rule |
|---|---|---|---|
| **Scorecard (5 pillars, agreement count, summary)** | Command Centre, Gold & Silver | `shared/scorecard.ts buildScorecard()` | live[metal].horizons.short (fundamental), reports.reports (economic releases: last 3 periods of each report weighted 1, 1/2, 1/4; jobs and CPI weigh most), macro.cftc[metal] (positioning: 4-week change in net longs vs its usual size, trimmed 40% at a 3-year extreme), daily.seasonality[metal] (current month), live.technical[metal].score |
| **Coming up list** | Command Centre | `shared/schedule.ts nearEvents(), dropAt()` | schedule.events: due within 3 days, or released and not yet past the hold (3 h after release; high impact until the New York close). Released items are matched to reports.reports within 12 h for the reading and verdict. |
| **Group contribution bars** | Outlook card (Command Centre, Gold & Silver) | `src/components/widgets.tsx groupContrib()` | Sum of member contrib in each live[metal].horizons[hz].groups[] |
| **Day change in dollars on the hero** | Command Centre | `src/pages/Command.tsx` | live.indicators.gold.value − live.indicators.gold.prev |
| **Intraday gold chart** | Command Centre | `src/pages/Command.tsx, barsToCandles()` | charts.gold.m15, last 200 bars, close prices |
| **EMA 20, EMA 50 (exponential) and MA 200 (simple) on the candle chart** | Gold & Silver | `shared/util.ts ema(), sma()` | Close prices of charts[metal][tf]; 4H bars are built from 1H bars by shared/technical.ts resampleHours(h1, 4) |
| **Close vs EMA 50 and vs MA 200 (%)** | Gold & Silver timeframe table | `src/pages/Metals.tsx` | live.technical[metal].frames[]: (close / ema50 − 1) × 100, (close / ma200 − 1) × 100 |
| **Gold against other assets (indexed to 100)** | Global | `src/pages/Global.tsx indexed()` | daily.series gld, copper, oil, spx; last 252 days, each divided by its first value |
| **Policy uncertainty 20-day average** | Global | `src/pages/Global.tsx` | daily.series.epu; needs at least 10 values in the 20-day window |
| **Positioning: week change and share of open interest** | Global | `src/pages/Global.tsx` | macro.cftc[metal] last two rows: net − previous net; net / oi × 100 |
| **2-year minus fed funds, in basis points, and its wording** | Macro | `src/pages/Macro.tsx` | live.indicators.policy.value × 100; below −0.10 = cuts priced, above +0.10 = higher rates priced |
| **Next FOMC decision** | Macro, Calendar | `src/pages/Macro.tsx` | First macro.fomc[] whose end date at 19:00 UTC is in the future |
| **Confidence points per part** | Engine | `src/pages/Engine.tsx` | confParts[k] × weight (agreement 30, coverage 20, freshness 10, regime 20, confirmation 20) |
| **Weight lab rescoring and its statistics** | History | `shared/backtest.ts rescore(), computeStats()` | daily.backtest[metal].groups[hz], .fwd[hz] and the slider weights; runs in this browser only and is never saved or sent |
| **Seasonality hit count** | Gold & Silver | `src/components/scorecard.tsx` | round(win × n) of n years per month |

## 9. Diagnostic panels

| Panel | Shows | Built-in checks |
|---|---|---|
| Fundamental composite | Score, bias, outlook, strength and thresholds; every factor group (base weight, weight after overlap with ρ, score, coverage, regime, points); every member input joined to its indicator reading (value, change, as-of, stale) with share, transform, direction, z, oriented signal and points; narrative drivers | Outlook label matches the score and thresholds; Σ member points equals the score (within rounding) |
| Confidence | The five parts, their weights and points, published confidence, reasons, how each part is set | Σ points (less 15 under liquidity stress) equals the published confidence ±1 |
| Scorecard | All five pillars with score, label, link and detail; agreement count; every input path and rule | Rebuilt with the app's own buildScorecard() |
| Technical | Each timeframe: close, EMA 9/20/50, MA 200 (simple), RSI 14, MACD histogram, state, frame score | — |
| Event risk & why | Event-risk level, reason and next event; why gold is moving (cross-currency, drivers); previous reading; full narrative text | — |
| Indicators | Every indicator (value, prev, d1/d5/d20, as-of, live, stale, spark length, gold and silver signals, role: core 7 / feeder / context), filterable | — |
| Releases | Per report: every component (weight, hawkish direction, value, prior, revision, 3- and 12-period averages, annualised pace, consensus, z vs trend and consensus, s); the reaction (status, window, verdict, implied read, moves at +30 min / +2 h / close, marks); score history; full track record | — |
| Calendar | The "coming up" list recomputed now with its drop times; the full year-ahead schedule with basis and moved flags; this week's calendar; FOMC dates and target range | Rebuilt with the app's own nearEvents() and dropAt() |
| Macro & positioning | Every periodic release view (latest, prior, change, preliminary flag, forecast, actual, surprise, next date, source); last 8 CFTC rows per metal with net % of open interest | — |
| Price bars | Bar counts, first and last bar times, last OHLC, and the EMA 20 / EMA 50 / MA 200 the chart draws, per metal and timeframe | Recomputed with the app's own ema(), sma() and resampleHours() |
| Backtest & history | Statistics for both horizons, registry vs backtest weights, each group's IC, last 10 days of scores and forward returns, rolling regime correlations, seasonality table, last 48 saved readings | — |

## 10. Inspecting values without the console

Every file is public JSON:

```bash
curl -s https://ctcqnsyjowxlbegpctkm.supabase.co/storage/v1/object/public/gold-dashboard/data/live.json | jq '.gold.horizons.short | {score, outlook, confidence, confParts}'
curl -s https://ctcqnsyjowxlbegpctkm.supabase.co/storage/v1/object/public/gold-dashboard/data/live.json | jq '.health'
curl -sI https://ctcqnsyjowxlbegpctkm.supabase.co/storage/v1/object/public/gold-dashboard/data/live.json | grep -i last-modified
```

The JSON paths in sections 4–9 locate every displayed value. The type definitions are in `shared/types.ts` and `shared/schedule.ts` (`ScheduleBundle`). Model weights, thresholds, indicators and feeders are in `shared/registry.ts`.

**Not exposed, by design:**
- the refresh function's key;
- the Supabase service key;
- the database (`gold.cache`, `gold.runs`, `gold.ticks`, `gold.releases`);
- deploy tokens.

None of these is needed to audit what the dashboard displays. Server-side run history (`gold.runs`) can be shared by the owner as an export if the audit needs it.

## 11. Snapshot at generation time

Values as published at 2026-12-05T18:15:17.814Z. They change every few minutes; re-run `node audit/gen-doc.mjs` or open the console for current values.

### Composite scores

| Metal, horizon | Score | Outlook | Strength | Confidence | Drivers bull/bear/neutral/none | Σ member points |
|---|---|---|---|---|---|---|
| gold, short | -63.9 | Bearish | strong | 71 (High) | 0/5/1/0 | -63.9 |
| gold, medium | -85.4 | Bearish | strong | 91 (High) | 0/5/1/0 | -85.4 |
| silver, short | -23.9 | Bearish | moderate | 68 (Medium) | 4/4/2/0 | -23.9 |
| silver, medium | -64.5 | Bearish | strong | 88 (High) | 2/7/1/0 | -64.4 |

### Gold, short horizon: factor groups

| Group | Base weight | After overlap | Score −1..1 | Coverage | Regime (ρ) | Points |
|---|---|---|---|---|---|---|
| Real yields | 29 | 22.4 | -0.910 | 100% | weak (+0.02) | -20.4 |
| US dollar | 29 | 34.9 | -0.568 | 100% | holding (+0.17) | -19.8 |
| Fed expectations | 18 | 13.9 | -0.537 | 100% | weak (+0.10) | -7.5 |
| Inflation expectations | 12 | 14.4 | -0.964 | 100% | inverted (-0.14) | -13.9 |
| Risk sentiment | 12 | 14.4 | -0.161 | 100% | inverted (-0.52) | -2.3 |

### Gold, short horizon: confidence parts

| Part | Value 0..1 | Weight | Points |
|---|---|---|---|
| agreement | 1.000 | 30 | 30.0 |
| coverage | 1.000 | 20 | 20.0 |
| freshness | 1.000 | 10 | 10.0 |
| regime | 0.530 | 20 | 10.6 |
| confirmation | 0.040 | 20 | 0.8 |

### Other components

| Component | Value |
|---|---|
| Gold spot (live.indicators.gold) | 3790.05 (+1.19% today) |
| Technical momentum, gold | range, score +6; frames 1H up, 4H range, D range, W down |
| Event risk | Elevated: FOMC decision within a week |
| Market open | false |
| Latest report | Employment report November 2026: Leaning dovish +11, verdict Consistent |

### Source health (live.health)

| Source | OK | Last attempt | Note |
|---|---|---|---|
| BEA releases | ok | 2026-12-05T15:51:01.955Z |  |
| BEA schedule | ok | 2026-12-05T09:47:31.106Z |  |
| BLS release calendar | **failing** | — | https://www.bls.gov/schedule/news_release/bls.ics: HTTP 403 \| https://www.bls.gov/schedule/2026_sched_list.htm: HTTP 403 |
| BLS releases | ok | 2026-12-05T09:47:34.691Z |  |
| CFTC positioning | ok | 2026-12-05T15:07:01.573Z |  |
| Census indicator calendar | ok | 2026-12-05T10:04:05.254Z |  |
| Daily charts | ok | 2026-12-05T17:14:02.372Z |  |
| Economic calendar (next week) | **failing** | — | HTTP 404 |
| Economic calendar | ok | 2026-12-05T17:52:02.652Z |  |
| FOMC calendar | ok | 2026-12-05T09:02:05.946Z |  |
| Headlines | **failing** | 2026-12-05T17:18:03.331Z | no headlines |
| Intraday charts | ok | 2026-12-05T18:14:01.409Z |  |
| Live quotes | ok | 2026-12-05T18:14:01.255Z |  |
| Market history | ok | 2026-12-05T18:07:01.212Z |  |
| Monthly history | ok | 2026-12-05T13:18:42.268Z |  |
| NY Fed rates | ok | 2026-12-05T15:37:01.937Z |  |
| Policy uncertainty | ok | 2026-12-05T15:07:01.271Z |  |
| Treasury nominal yields | ok | 2026-12-05T18:07:01.370Z |  |
| Treasury real yields | ok | 2026-12-05T18:07:01.388Z |  |


## 12. Observations

- **Reconciliation:** for all four composites (gold and silver, short and medium), the member points sum to the published score. The largest difference is 0.10 points, which is rounding.
- **Source health:** 3 source(s) reporting a failure at generation time:
  - Headlines: no headlines (last attempt 2026-12-05T17:18:03.331Z). Not a known limitation: the news source returned no headlines at its last attempt, so the page keeps showing the last good headlines. Worth checking server-side.
  - BLS release calendar: HTTP 403. Known and documented: bls.gov refuses automated requests, so BLS dates beyond the current week are estimates until the weekly calendar confirms them.
  - Economic calendar (next week): HTTP 404. The next-week calendar file was not found; this week's feed is reported separately. Whether the file is simply not published yet should be checked; until it appears, next week's events come only from the year-ahead schedule.
  The app keeps showing the last good data for a failing source.
- **Confidence vs price confirmation (gold, short):** confidence is 71 (High) while price confirmation is 0.04 of 1, because gold moved against the bearish read (today +1.19%). Agreement, coverage and freshness supply 60 of the points; confirmation carries only 20% of the weight. This is how the model is specified (shared/engine.ts), but an auditor may want to judge whether "High" confidence should be possible when price is not confirming.
- **Browser-side calculations:** the scorecard and some chart overlays exist only in the browser (section 8), not in the data files. The console reproduces them with the same code; an auditor working from the JSON alone must recompute them.
- **Two different "technical" calculations:** the moving averages on the Gold & Silver candle chart are computed in the browser from `charts.json` bars. The Technical momentum card and timeframe table come from `live.technical`, computed by the refresh function on its own 1H/4H/D/W frames. Small differences between the two are expected.
- **Weight lab:** the History weight lab is a client-side what-if. It does not change the live model or the published data.
