# Gold Intelligence: complete handover for the next AI session

This one file holds everything needed to understand, run, change and redeploy the project. The full source is in the companion archive `gold-intelligence-source.zip` (unzip it; it is the `gold-dashboard/` folder of the GitHub repo `devmode81/Oil-and-gas-calcul-Rev1`, branch `claude/dashboard-review-deploy-unoi8u`).

Status on 5 Dec 2026: live, refreshing on its own, 50 tests passing, no console errors on any page.

## 1. Quick orientation

- **What it is:** a free, public, auto-refreshing gold and silver macro dashboard. Fundamental bias (from 7 core indicators: DXY, US10Y, US02Y, DFII10, T10YIE, SPX, VIX), technical momentum and event risk are kept **separate**, never blended. Silver has its own model.
- **Live links:**
  - https://gold-intelligence-8f6.pages.dev (Cloudflare Pages)
  - https://gold-intelligence-app.netlify.app (Netlify)
- **Stack:**
  - Front end: React 18 + TypeScript + Vite, with TradingView lightweight-charts 4.2.3 and the Manrope font.
  - Back end: one Supabase Edge Function (Deno) and Postgres `pg_cron`, all on Supabase's free tier.
- **Supabase project ref:** `ctcqnsyjowxlbegpctkm`. That project also holds unrelated `manna_*` tables; **never touch them**. Everything for this app is isolated in:
  - the `gold` schema
  - the public storage bucket `gold-dashboard`
  - the Edge Function `gold-refresh`
  - cron jobs named `gold-*`
  - the function secret `GOLD_REFRESH_KEY`

### How data flows

```
pg_cron  ──►  Edge Function gold-refresh?task=…  (supabase/functions/gold-refresh/index.ts, imports ../../shared/*)
                 fetches sources → caches raw in gold.cache → runs the engine (shared/) → writes JSON
         ──►  public bucket gold-dashboard/data/*.json   (live, daily, macro, reports, schedule, charts, history)

Browser  ──►  shell/index.html (the permanent page on Netlify/Cloudflare)
                 1. applies the saved theme before paint
                 2. fetches gold-dashboard/app/manifest.json → loads the current app CSS + JS build from the bucket
                 3. re-checks the manifest every 10 min and reloads when a new build is published
         ──►  the app polls data/*.json (src/config.ts POLL): live 60 s, reports 2 min, schedule/charts/history 5 min,
              daily 10 min, macro 15 min; pauses while the tab is hidden, catches up on return
```

So **UI changes never need a redeploy of the host**: `npm run publish:app` uploads a new build and every open page picks it up. Redeploy the host only when `shell/index.html` changes.

### Cron jobs (in Postgres; see supabase/sql/setup.sql)

| Job | Schedule | Task |
|---|---|---|
| gold-live | `*/2 * * * *` | quotes, ticks, live.json, charts |
| gold-reports | `1-59/5 * * * *` | release reports and market-reaction checks |
| gold-daily | `7,37 * * * *` | daily history, Treasury curves, scorecard, seasonality |
| gold-macro | `13 */6 * * *` | macro, CFTC, policy uncertainty |
| gold-schedule | `19 * * * *` | year-ahead release calendar |
| gold-prune | `41 3 * * *` | prune run log and old ticks |

Health check: `select task, ok, ms, ran_at, errors from gold.runs order by id desc limit 20;`. On 5 Dec 2026, live ran about 30 times an hour with 0 failures in 24 h.

## 2. File map

| Path | What it is |
|---|---|
| `shared/` | The engine, shared by the Edge Function and the tests. Key files: `registry.ts` (indicators, factor groups, weights, releases: **edit the model here**), `engine.ts` (scoring, overlap-adjusted weights, confidence), `reports.ts` (component-level release reading), `reactions.ts` (market-reaction verdicts), `schedule.ts` (year-ahead calendar), `scorecard.ts`, `seasonality.ts`, `technical.ts`, `backtest.ts`, `narrative.ts`, `parsers.ts` (one parser per data source), `pipeline.ts`, `types.ts` |
| `supabase/functions/gold-refresh/index.ts` | The Edge Function: tasks live, daily, macro, reports, schedule, backfill, prune |
| `supabase/sql/setup.sql` / `teardown.sql` | Schema, tables, `gold.invoke()`, cron jobs / removal |
| `src/` | The React app. `App.tsx` (shell, header, tabs, outlook wash), `theme.tsx` (dark/light, saved in localStorage `gi.theme`), `data.tsx` (polling, routing), `config.ts` (data URL, poll intervals), `pages/*.tsx` (8 pages), `components/` (`ui.tsx`: Card, Tile, Pill, Num tween, Spark; `charts.tsx`: lightweight-charts wrapper; `widgets.tsx`, `scorecard.tsx`, `schedule.tsx`), `styles.css` (all styling and design tokens) |
| `shell/index.html` | The permanent page served by Netlify and Cloudflare: boot screen, favicon, Open Graph tags, manifest loader |
| `scripts/` | `deploy.mjs` (schema, cron, bucket, function, secret; idempotent), `publish-app.mjs` (build and upload the UI), `deploy-netlify.mjs`, `deploy-cloudflare.mjs`, `upload-og.mjs` (link-preview image), `teardown.mjs`, `lib.mjs` (Supabase management API helpers) |
| `tests/` | Vitest: parsers, engine, reports, schedule, scorecard (50 tests) with recorded fixtures |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/src-app-tsx.md`, `docs/HANDOVER.md`, `README.md` | Product, design and decision docs, all reproduced below |

## 3. Commands

```bash
npm install
npm test                 # 50 tests
npm run typecheck
npm run dev              # local UI against the live data (no credentials needed to view)
npm run build            # typecheck + vite build to dist/

# These need credentials (see section 4):
SUPABASE_ACCESS_TOKEN=… npm run deploy        # schema, cron, bucket, function, secret (idempotent)
SUPABASE_ACCESS_TOKEN=… npm run publish:app   # build and publish the UI; open pages update within 10 min
SUPABASE_ACCESS_TOKEN=… node scripts/upload-og.mjs path/to/og.png   # 1200x630 link-preview image
NETLIFY_AUTH_TOKEN=… node scripts/deploy-netlify.mjs                 # only when shell/index.html changes
CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/deploy-cloudflare.mjs   # same; token needs Cloudflare Pages: Edit
SUPABASE_ACCESS_TOKEN=… npm run teardown      # removes everything this app created, nothing else
```

Run a refresh by hand in SQL: `select gold.invoke('live');` (or daily, macro, reports, schedule, backfill).

Deploy-script notes:
- `deploy-cloudflare.mjs` deploys a `_worker.js` with the HTML inlined plus security headers, through the Pages deployments API. It does not use Wrangler's upload flow, because that broke behind an HTTPS proxy that rewrites the Authorization header. Wrangler works fine elsewhere.
- Behind a corporate or agent HTTPS proxy, Node needs `NODE_USE_ENV_PROXY=1` (and `NODE_EXTRA_CA_CERTS=…` if the proxy uses its own CA).

## 4. Credentials (none are in the repo; ask the owner for them)

| Variable | What it is | Needed for |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase personal access token (management API) for the account that owns project `ctcqnsyjowxlbegpctkm` | deploy, publish:app, upload-og, teardown |
| `NETLIFY_AUTH_TOKEN` | Netlify personal access token | Netlify host redeploys |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Cloudflare account ID and an API token with Account → Cloudflare Pages → Edit | Cloudflare host redeploys |
| `GOLD_REFRESH_KEY` | Shared key between cron and the function. `deploy.mjs` generates it and stores it as a function secret and in `gold.settings` | nothing to do by hand |

The function's own service-role key is fetched at runtime through the management API; never commit it. The public bucket URL and project ref in `src/config.ts` and `shell/index.html` are public by design.

## 5. Owner's rules and preferences (binding)

- **Signals:** blue = bullish for gold, red = bearish, grey = neutral. These colours mean gold's direction and nothing else.
- **Pages and tab order are fixed:** Command Centre, Macro, Releases, Calendar, Global, Gold & Silver, Engine, History.
- **Calendar impact colours:** High red, Medium yellow/amber, Low grey. Releases due within 3 days are highlighted on the Command Centre ("Coming up").
- **Kept separate:** fundamental bias, technical momentum and event risk are never blended into one number. The scorecard shows pillars side by side with an agreement count.
- **Moving averages:** MA 200 is a simple moving average; EMA 9/20/50 are exponential.
- **No source labels in the UI.** Sources are documented in this file only.
- **No invented evidence:** no testimonials, no performance claims beyond the labelled backtest.
- **Cost:** must stay on free tiers.
- **Visual direction:** the owner chose a **warm, gold-forward** look on the modern trading-app standard (benchmarks: TradingView, Robinhood/Revolut, Bloomberg/Koyfin):
  - a warm brown-black ground in dark mode, clean near-white in light mode;
  - a top-of-page wash that turns blue or red with gold's short-term outlook;
  - glass cards with a gold edge sheen;
  - a large gold price (84px) with a glow;
  - bolder charts, and motion on numbers.
- **Looks the owner rejected:** a generic "Geist + beige/cream + muted gold" redesign ("slop"). The design checker also flags a cream/beige page, so **don't** use cream/beige backgrounds or generic template dashboards.
- **Design tooling:** design changes were made with the Impeccable design skill (impeccable.style). `DESIGN.md` is the source of truth for tokens and rules.

## 6. Recent work, in order

1. Built the engine, data pipeline and 8 pages; hosted on Netlify, plus githack as a backup.
2. Added release intelligence, market-reaction checks, the year-ahead calendar, the scorecard and seasonality.
3. Added Cloudflare Pages as a second host.
4. Redesigned to a modern trading-app look (Manrope, dark/light themes, tweening numbers, sliding tab indicator).
5. Ship pass:
   - new gold "Au" favicon and boot screen;
   - no theme flash on load;
   - Open Graph / Twitter link-preview tags plus a 1200×630 preview image at `gold-dashboard/app/og.png`.
6. Warm gold-forward restyle (the current look).
   - Verified: no horizontal overflow on any page at desktop 1440, tablet 820 and phone 390, in both themes; text contrast meets AA on every surface; no console errors.
7. Read-only audit console in `audit/` (not part of the app build; see `audit/AUDIT.md`).
8. Fixes from the audit:
   - Headlines: Google News feeds load with staggered starts, Bing News RSS is a fallback when Google returns too little, and the failure note says which feeds failed and why.
   - Any failing source now waits min(its cache time, 10 min) before being asked again, serving the last good copy, instead of retrying every 2-minute run.
   - Health entries for retired sources, or not checked for 3 days, are dropped (removed the stale "Economic calendar (next week)").
   - Confidence is capped below High while price action does not confirm the call; the Engine page says so when it applies.
   - The scorecard is computed by the refresh function and published as `live.scorecard` (the page falls back to computing it).
   - Footer shows data-source status (expandable list; BLS marked as a known limitation); Headlines cards say when the feed is delayed.

## 7. Open items and ideas (not started)

- **BLS dates:** BLS release dates beyond the current week are estimates, because bls.gov blocks automated requests; the weekly calendar confirms them. Don't scrape around the block; find a source that permits access.
- **Pending task:** "Core-7 outlook restructure (model, 5-state label, feeders)". It is largely done already (see the handover below, item 0); double-check before starting.
- **Possible next steps:**
  - a PWA manifest and home-screen icon;
  - alerts or notifications when a high-impact release lands;
  - an accessible table view behind each chart.
- **Old link:** the githack backup link serves an old commit of `shell/index.html` and is superseded by Netlify and Cloudflare.

---

The project's own documents follow, unchanged: PRODUCT.md, DESIGN.md, the design-direction brief, README.md and docs/HANDOVER.md.



# Appendix: PRODUCT.md

## Product

<!-- impeccable:product-schema 1 -->

### Platform

web

### Users

A small group of active gold and silver traders (the owner and trader friends) who check the dashboard before and during trades. They use it equally as quick phone glances during the day, often in daylight, and in longer desk sessions on a laptop or monitor beside their charts, sometimes at night. They know the markets; they want the read fast and the reasoning one tap away.

### Product Purpose

Gold Intelligence turns the seven core macro indicators (DXY, US 10Y, US 2Y, real 10Y / DFII10, 10Y breakeven / T10YIE, S&P 500, VIX) into a short- and medium-term fundamental outlook for gold, with silver on its own model. It reads official US releases component by component and checks them against how the core seven actually moved. Success: a trader knows within seconds whether the macro backdrop is for or against gold, how strong that read is, what event is coming, and why.

### Positioning

Fundamental bias, technical momentum and event risk are kept separate rather than blended into one number. The scorecard shows each pillar (fundamental, economic releases, futures positioning, seasonality, technical trend) on its own scale with an agreement count. Every release reading is checked against the market's own reaction.

### Operating Context

- Refreshes on its own every two minutes from public data (Supabase edge function and storage); no login.
- Shared by link: Cloudflare Pages (gold-intelligence-8f6.pages.dev), Netlify, githack.
- A year-ahead release calendar; releases due within three days are highlighted on the main page (high impact red, medium yellow, low grey) and dropped three hours after release, high-impact ones at the New York close.

### Capabilities and Constraints

- Pages, in this order, in a top tab bar: Command Centre, Macro, Releases, Calendar, Global, Gold & Silver, Engine, History. (Binding.)
- Signal colours: bullish blue, bearish red, neutral grey. (Binding.)
- Moving averages: EMA 9/20/50 and a simple MA 200.
- Information is not labelled official or unofficial.
- React + Vite single bundle published to storage; the shell page loads it, so UI changes need no redeploy of the host.
- Charts by TradingView Lightweight Charts.

### Brand Commitments

- Name: Gold Intelligence.
- The owner asked for a bright, modern palette and modern, purposeful animation, and rejected a beige-gold "premium terminal" restyle as slop.
- Standing preference (chosen over a distinctive direction): the modern trading-app standard, played straight. Craft bar: TradingView (charts, dense dark panels, data tables), Robinhood / Revolut (big numbers, bright colour, smooth transitions, mobile), Bloomberg / Koyfin (macro density).

### Evidence on Hand

Live market data, release history and scores from the refresh function. No testimonials, users or performance claims exist; none may be invented. The backtest on the History page is the only performance evidence and is labelled as such.

### Product Principles

1. The verdict first, the reasoning one step away.
2. Separate signals stay separate; never blend them into a single score.
3. Every claim is traceable to a number on screen.
4. Works as well on a phone in daylight as on a desk monitor at night.
5. Analysis only, never advice.


# Appendix: DESIGN.md (design system; the YAML block holds the tokens)

```yaml
name: Gold Intelligence
colors:
  page-dark: "#0e0b07"
  surface-dark: "#18140e"
  surface-2-dark: "#211b13"
  surface-3-dark: "#2d251a"
  ink-dark: "#f7f1e6"
  ink-2-dark: "#c4b9a6"
  ink-3-dark: "#9d917d"
  page-light: "#f6f6f4"
  surface-light: "#ffffff"
  surface-2-light: "#f2f1ee"
  surface-3-light: "#e6e3dc"
  ink-light: "#1d160b"
  ink-2-light: "#574a37"
  ink-3-light: "#6c5e48"
  bullish-dark: "#4c8dff"
  bearish-dark: "#ff5a6e"
  neutral-dark: "#8f99ab"
  bullish-light: "#1a64e8"
  bearish-light: "#d92843"
  neutral-light: "#7c8697"
  brand-gold-dark: "#ffc23d"
  brand-gold-light: "#9a6500"
  amber: "#ffb020"
  good-dark: "#19c37d"
  series-cyan: "#22d3ee"
  series-violet: "#a78bfa"
  series-pink: "#f472b6"
typography:
  display:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: 84px
    fontWeight: 800
    letterSpacing: -0.04em
    lineHeight: 0.98
  headline:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: 24px
    fontWeight: 700
    letterSpacing: -0.02em
  title:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 650
  body:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: 12px
    fontWeight: 500
rounded:
  sm: 7px
  md: 10px
  lg: 14px
  pill: 999px
spacing:
  grid-gap: 16px
  card-pad: 18px
  page-pad: 20px
components:
  card:
    backgroundColor: "{colors.surface-dark}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-pad}"
  pill-bullish:
    textColor: "{colors.bullish-dark}"
    rounded: "{rounded.pill}"
  pill-bearish:
    textColor: "{colors.bearish-dark}"
    rounded: "{rounded.pill}"
  tab-active:
    backgroundColor: "{colors.surface-3-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.sm}"
```

## Design System: Gold Intelligence

### Overview

Warm and gold-forward, on the modern trading-app standard (TradingView, Robinhood/Revolut, Bloomberg/Koyfin). A warm brown-black ground for desk sessions, a clean near-white for daylight phone checks (never cream); the user's choice is remembered, otherwise the system setting wins. The page is lit from above: a wash in the gold outlook's colour (blue bullish, red bearish, faint gold neutral) and a warm gold glow on the price side. Panels are glass with a gold edge sheen. Saturated signal colour still carries the meaning; the gold carries the brand.

### Colors

Tokens live in `src/styles.css` as CSS custom properties under `[data-theme='dark']` and `[data-theme='light']`. Washes and borders are derived with `color-mix()` so both themes share one rule set.

#### Primary
- **Signal Blue** (`--bull`): bullish for gold. Bars, pills, sparklines, positive scores.
- **Signal Coral-Red** (`--bear`): bearish for gold.
- **Cool Grey** (`--neutral`): neutral signals.

#### Secondary
- **Brand Gold** (`--gold`, `--gold-line` for chart strokes, `--sheen`, `--glow`): the brand mark, the active tab, the gold price chart, the hero glow, card edge sheens, confidence meters, the lead scorecard pillar and the current seasonality month. Never a signal.
- **Outlook wash** (`--aura-bull`, `--aura-bear`, `--aura-neutral`): the fixed `.aura` layer at the top of every page, set from gold's short-term bias via `html[data-outlook]`; crossfades over 1.2s.

#### Tertiary
- **Series** (`--s1` cyan, `--s2` amber, `--s3` violet, `--s4` pink): chart series only, in that order.
- **Status** (`--good`, `--amber`/`--warning`, `--critical`): market-check verdicts and release impact (High red, Medium amber, Low grey), always with an icon or label.

#### Neutral
- `--page`, `--surface`, `--surface-2`, `--surface-3`: ground, cards, insets, raised/selected.
- `--ink`, `--ink-2`, `--ink-3`: text, all AA on every surface in both themes.

#### Named Rules
- **Text shades for tints.** In light mode, coloured text on a tinted wash uses the `--*-text` shades (`--bull-text`, `--bear-text`, `--crit-text`, `--warn-text`, `--gold-text`) so pills stay AA.
- **Blue/red mean gold's direction, nothing else.**

### Typography

Manrope, one family for everything, with tabular figures on every number (`.num`).

#### Hierarchy
- **Display** (800, clamp 54–84px, -0.04em): the gold price hero, on its own line with a gold glow whose strength follows the day's move (`--heat`).
- **Big / Mid** (700, 32px / 22px): scores.
- **Headline** (700, 24px): page titles.
- **Title** (650, 14px): card titles; section titles at 15px.
- **Body** (400, 14px): explanations; intros capped at 62ch.
- **Label** (500, 12px): tile names, table heads, captions (12px floor).

### Layout

12-column grid, 16px gap, 1440px max width. Below 1180px wide cards stack; below 900px the tab bar takes its own row and scrolls; below 700px tiles go two-up and low-value table columns hide (`.hide-sm`). The core-seven tiles sit seven-up at 1200px and wider.

### Elevation & Depth

Glass panels (`--glass`, a translucent surface) over the lit page, each with a 1px gold sheen ring brightest at the top-left, plus one soft ambient shadow (`--shadow`). Backdrop blur only where something sits behind: the header, tab bar, ticker, the hero card and tooltips. A stronger `--shadow-pop` only for tooltips. No hard shadows; the only glows are the hero glow and the outlook wash.

### Shapes

Cards and tiles 14px, controls 7–10px, pills fully rounded. Scorecard pillars, Coming-up items and table rows use hairline dividers, never boxes inside cards or side stripes.

### Components

- **Tab bar:** pill container; the active tab sits on a raised chip that slides between tabs (0.35s) with a short gold underline.
- **Segmented controls:** inset track, the selected option lifts onto the surface.
- **Tiles:** value counts on refresh; sparkline in the signal colour with a soft fill; lift 2px on hover.
- **Pills:** tinted wash plus 1px inset ring in the signal colour.

### Do's and Don'ts

- Do move numbers: values tween (0.65s, ease-out) and prices flash blue/red on change. Bars and meters grow in and glide to new values. Pages fade up 8px in 0.32s. All motion honours `prefers-reduced-motion`.
- Do keep every chart's colours from tokens; charts rebuild on theme change.
- Don't use blue/red decoratively, nest cards, or add one-sided stripes. Don't use gradient text or a cream/beige page.
- Don't blend the separate signals into one number.


# Appendix: Design-direction brief (.impeccable/surfaces/src-app-tsx.md)

```yaml
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
```

## Surface: Gold Intelligence app (all pages)

Scope: the whole web app shell and its eight pages. Visitor mode: Operate.
Audience and task: active gold/silver traders; read the gold bias, its strength, upcoming events and why, in seconds; drill into releases, macro and charts.
Constraints: page set and tab order; bullish blue / bearish red / neutral grey; every metric and explanation kept; works on a daylight phone and a night desk monitor.

### Direction contract

THESIS: The verdict for gold, readable in two seconds, on the familiar modern trading-app standard. Refuses the grey, flat "admin template" dashboard where every card weighs the same.

OWN-WORLD: Canon, warmed and gold-forward (owner's choice, Dec 2026). Warm brown-black ground lit from above by an outlook-coloured wash and a gold glow, glass panels with a gold edge sheen, the price at 84px. Previously: deep charcoal ground with vivid, saturated signal colour (electric blue bullish, coral-red bearish, cool grey neutral), a bright gold brand accent used only for brand, the active tab and the current-month marker. Rounded 14px panels on a slightly lifted surface, hairline borders, one UI sans with tabular figures. Light theme for daylight, same roles.

STORY: Open the app, see gold's price and the fundamental verdict at hero scale, then the scorecard, then what is coming up; every number links to its reasoning.

FIRST VIEWPORT: Top bar: brand mark, pill tab bar with a sliding active indicator, live price ticker, theme toggle. Row one: gold price hero (large figure, day change, intraday area chart tinted by direction), fundamental outlook (verdict pill, score, meter, factor bars), momentum and event risk stacked. Coming up and scorecard follow.

FORM: canon (standing exit, user-chosen over the assigned direction). seed:9f4a9ef4b66f9b04. Bar: TradingView, Robinhood/Revolut, Bloomberg/Koyfin.

SIGNATURE: Numbers that move like a trading app: figures tween on refresh and flash their direction colour; meters and bars glide to new values; tabs slide; pages fade in. All motion 150-300ms, reduced-motion respected.


# Appendix: README.md

## Gold Intelligence

A live gold and silver macro dashboard. It keeps three things separate: the fundamental bias, technical momentum and event risk. It refreshes on its own every two minutes, costs nothing to run and needs no login to view.

**Link:** https://gold-intelligence-app.netlify.app

The link never changes, and the page is the same one kept in `shell/` (the earlier githack link still works as a backup). Redeploy it only if `shell/index.html` changes: `NETLIFY_AUTH_TOKEN=… node scripts/deploy-netlify.mjs`.

**Cloudflare Pages link (works where Netlify is blocked):** https://gold-intelligence-8f6.pages.dev. Redeploy with `CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/deploy-cloudflare.mjs`. The token needs *Account → Cloudflare Pages → Edit*. (The name gold-intelligence was taken on pages.dev, so Cloudflare added a suffix.) UI updates are published to storage, and an open page picks them up automatically.

### Pages

| Page | What it shows |
|---|---|
| Command Centre | A **scorecard** of five pillars (fundamental, economic releases, futures positioning, seasonality, technical trend), each on its own −100..+100 scale with an alignment count, not summed. A **Coming up** strip of releases due within three days (colour-coded by impact; kept three hours after release, high-impact until the New York close). Gold price, short- and medium-term fundamental outlook (bullish / bearish / neutral with a bullish or bearish lean, from the seven core indicators) with confidence, technical momentum, event risk, "why is gold moving?", core drivers (DXY, US10Y, US02Y, real 10Y, breakeven 10Y, S&P 500, VIX), assessment and invalidation levels, headlines |
| Macro | Real/breakeven/nominal yield split, Fed target and next decision, dollar and risk gauges, and the history of jobs, earnings, inflation, GDP and policy-rate releases with surprise against forecast |
| Releases | Jobs, CPI, PPI, JOLTS, PCE and GDP read component by component (not just the headline), scored dovish/hawkish for gold, then checked against how the seven core indicators actually moved: consistent, mixed or inconsistent. Track record of past releases |
| Calendar | This week's releases with forecasts and actuals, and a **Next 12 months** view of every relevant official release, colour-coded by market impact (red high, yellow medium, grey low), with moved dates flagged |
| Global | FX, commodities, policy uncertainty, futures positioning for gold and silver, filtered news flow |
| Gold & Silver | Candles on 15m/1H/4H/daily with EMA 20, EMA 50 and MA 200, a timeframe table, related markets, the metal's scorecard, **seasonality** (average return and hit rate by calendar month over 15 years) and each metal's own model |
| Engine | The seven core indicators and their points, the feeders that move them, every factor group: weights, the overlap adjustment, readings, points, recent fit, and the confidence breakdown |
| History | Look-ahead-safe backtest, a weight lab, the rolling relationships, and readings saved every 30 minutes |

### How it runs

```
pg_cron (live every 2 min, reports every 5 min, daily 30 min, schedule hourly, macro 6 h)
  → Edge Function gold-refresh (fetch sources, cache in schema `gold`, run the engine in shared/)
  → public storage bucket gold-dashboard/data/*.json
  ← web page (shell/index.html on Netlify / Cloudflare Pages) loads the app from gold-dashboard/app/, polls the JSON
```

Everything sits inside the existing Supabase project and is kept separate from the rest of it:

- the `gold` schema
- the `gold-dashboard` bucket
- the `gold-refresh` function
- the `gold-*` cron jobs
- the `GOLD_REFRESH_KEY` secret

### Commands

```bash
npm install
npm test                # parser, engine, report, reaction, schedule and scorecard tests (50)
npm run dev             # local UI against the live data
SUPABASE_ACCESS_TOKEN=… npm run deploy        # schema, schedules, bucket, function (idempotent)
SUPABASE_ACCESS_TOKEN=… npm run publish:app   # build and publish the UI (link unchanged)
SUPABASE_ACCESS_TOKEN=… npm run teardown      # remove everything listed above
```

Design notes, data sources and the decision log are in [docs/HANDOVER.md](docs/HANDOVER.md).


# Appendix: docs/HANDOVER.md (model decisions, data sources, hosting, budget, maintenance, known limits)

## Gold Intelligence: handover

Status on 5 Dec 2026:

- Live. The refresh runs every two minutes and every run so far has succeeded.
- 50 automated tests pass.
- The page loads through the permanent link with no console errors.

### What changed from the original plan

The original plan had seven areas, seven core indicators and a fixed weighting:

| Factor | Weight |
|---|---|
| Real yields | 25 |
| USD | 25 |
| Fed | 15 |
| Inflation expectations | 10 |
| Risk | 10 |
| Global | 15 |

Those weights, the seven areas, the ORB rules and the no-bot rule are all kept. The changes below fix weaknesses that would have made the score misleading.

0. **The outlook comes from the seven core indicators only** (DXY, US10Y, US02Y, DFII10, T10YIE, SPX, VIX).
   - The brief's 15% global share is spread pro rata over the other groups: real yields 29, dollar 29, Fed 18, inflation 12, risk 12.
   - Everything else (oil, 5y5y, yuan, euro, yen, fed funds, MOVE, credit, policy uncertainty, copper, CFTC) is a **feeder**: shown on the Engine page and in the assessment as "what fed the core moves", never scored on top, because its effect already shows up in the core indicators.
   - Five-step label: Bullish (score ≥ +20), Neutral with a bullish lean (+8 to +20), Neutral, Neutral with a bearish lean, Bearish (≤ −20).
1. **No double counting of yields.**
   - US10Y, DFII10 and T10YIE overlap: the nominal 10Y is the real yield plus breakeven inflation.
   - The engine scores the real yield and breakeven separately. The nominal 10Y is shown but not scored again.
   - The Fed group uses the 2-year yield and the 2Y − fed funds spread (what the market prices for policy), not the 10Y.
2. **Comparable units.**
   - Every driver's move over the horizon is divided by its typical move over the past year (a z-score), then capped at ±1.
   - As a result, a 10 bp yield move and a 1% dollar move count on the same scale.
3. **Correlation-aware weights.** When two groups have moved together over the past year (real yields and the dollar often do), their weights are shared. One story then can't be counted twice. The Engine page shows each group's weight before and after this adjustment.
4. **Confidence separate from the score.**
   - Agreement between groups: 30
   - Data coverage: 20
   - Freshness: 10
   - Whether the usual relationships are holding right now: 20
   - Whether the metal's own price confirms: 20

   A strong score with broken relationships gets low confidence. A volatility spike takes off 15. Confidence cannot be High (it is capped at 69) while the metal's price moves clearly against a bullish or bearish read (price confirmation 0.3 or less).
5. **Regime awareness.**
   - The textbook links break for long stretches. For example, gold rallied with high real yields in 2023–24 on central-bank buying.
   - The History page plots the rolling 120-day correlation of each driver with gold.
   - The engine marks each group as holding, weak or inverted.
6. **Two horizons:**
   - Short-term: 5-day moves, 1–2 weeks.
   - Medium-term: 20-day moves, 1–3 months.
7. **Kept separate, as asked:**
   - Fundamental bias
   - Technical momentum: EMA 9/20/50, the 200-period simple moving average (MA 200), RSI 14 and MACD on 1H, 4H, daily and weekly charts.
   - Event risk: high-impact US releases and FOMC decisions.
   - Each has its own card. None feeds the others.
8. **Silver has its own model:**

   | Factor | Weight |
   |---|---|
   | Real yields | 15 |
   | Dollar | 20 |
   | Fed | 10 |
   | Inflation | 10 |
   | Industrial demand (copper, solar equities) | 25 |
   | Risk appetite | 10 |
   | Positioning and value (CFTC, gold/silver ratio) | 10 |

9. **"Why is gold moving?"**
   - Compares today's gold move with today's driver moves.
   - Also checks gold in euro, yen and yuan terms. If gold is up in every currency, the move is demand for gold, not only a weaker dollar.
10. **Invalidation levels.** Every assessment states what would change the view: the real yield and DXY levels one typical weekly move away, and the daily 50-EMA.
11. **Liquidity-stress override.** If the VIX is above 30 and jumped sharply while the metal falls, the card warns that forced selling can override the macro picture (March 2020 style).
12. **Honest backtest.**
    - The History page scores every day using only data public at that close. Treasury, fed funds and uncertainty data are lagged a day; CFTC data is taken from its Friday release.
    - It reports four things: rank correlation with the next move, hit rates against the base rate, misses, and which groups have led.
    - The weight lab replays the same history with your own weights.
    - On the core-7 model, short-term rank correlation is +0.085 for gold and medium-term +0.114 (silver +0.045 / +0.105): modest and positive. Treat the bias as context, as the dashboard says, not as a signal.
14. **Release intelligence (Releases page).**
    - Each report is read from its full component set, not the headline: payrolls (cyclical, private, health, government, temp help, revisions), unemployment and U-6, part-time for economic reasons, prime-age employment, household survey, earnings (all workers and non-supervisory, with 3-month annualised pace), hours; CPI and PCE core, supercore, shelter and core goods; PPI services vs goods; JOLTS openings, quits, layoffs and openings per unemployed; GDP composition, final sales and price indexes.
    - Each component is compared with its 3-period trend (robust z-score) and, where available, the consensus. Components are weighted by how much the Fed watches them, giving a report score: positive = dovish (supportive for gold), negative = hawkish. Report-specific takeaways explain breadth, wage pressure, revisions and conflicts between surveys.
    - Revisions use the stored previous vintage when available, else the calendar's prior figure.
15. **Market reaction check.**
    - Every 2 minutes during trading hours the core indicators are recorded (`gold.ticks`); missing ticks are backfilled from 5-minute bars.
    - After each release, the expected direction of the 2Y, 10Y, real 10Y, DXY and gold is compared with the actual move at +30 minutes, +2 hours and the New York close (close-to-close official yields once posted).
    - Verdict: Consistent, Partly consistent, Mixed, Inconsistent, Muted, As expected (for balanced readings), Bigger than implied. The market's own implied read is shown next to the report's.
    - Every release, its score and its reaction are stored in `gold.releases` and listed in the track record.
16. **Year-ahead release calendar (Calendar → Next 12 months).**
    - Sources, rebuilt every hour into `data/schedule.json`:
      - BEA's published calendar (GDP, PCE, trade), Census's indicator calendar (retail sales, durable goods, housing starts, new home sales) and the Federal Reserve's FOMC calendar, each re-read at least daily;
      - fixed timing rules for weekly jobless claims (Thursday 8:30 ET, Wednesday when Thursday is a holiday), ISM manufacturing and services (first and third business day, 10:00 ET), FOMC minutes (three weeks after each decision) and the Beige Book (two weeks before each meeting);
      - BLS releases (payrolls, CPI, PPI, JOLTS, employment cost index) from the bureau's usual timing, marked "estimated", because the BLS website refuses automated requests.
    - Every hour the schedule is checked against the weekly calendar feed. It confirms or corrects times (this is how estimated BLS dates become exact in the week they fall due), adds forecasts and actuals, and adds US events no calendar covers, such as testimony.
    - Any date that changes is flagged "moved from …" for 30 days.
    - Impact: High = payrolls, CPI, PCE, advance GDP, FOMC decisions; Medium = PPI, JOLTS, ECI, retail sales, claims, ISM, later GDP estimates, FOMC minutes; Low = housing, durable goods, trade, import prices, Beige Book.
17. **Coming up (Command Centre).** Releases due within three days appear with their impact colour and a countdown. After release they show the report's reading and market check, and leave the strip three hours after release. High-impact releases stay until the New York close of the release day, because that is when the market check on them is complete.
13. **Saved readings.** Every 30 minutes the live reading is saved, so the dashboard's own calls build up a track record (History → Saved readings).

### Scorecard and seasonality (inspired by EdgeFinder)

- **Scorecard:** five pillars side by side, each on −100..+100, never added into one number, so fundamental bias, timing and positioning stay separate.
  - Fundamental: the core-seven short-term score (this drives the outlook).
  - Economic releases: component-level release scores, the last three periods of each report weighted 1, ½, ¼; jobs and CPI weigh most.
  - Futures positioning: the four-week change in managed-money net longs against its usual size; trimmed by 40% when positioning is at a three-year extreme in the same direction (crowded).
  - Seasonality: the current month's average return and hit rate over the last 15 years.
  - Technical trend: the multi-timeframe technical score.
  - Alignment: how many of the other pillars agree with the fundamental side.
- **Seasonality:** 20 years of daily futures closes reduced to month-ends (refreshed daily), per-month average, median, hit rate, best and worst.
- **Moving averages:** EMA 9/20/50 are exponential; the 200 is a simple moving average (MA 200).
- Not copied: retail sentiment (no free source) and a single combined score.

### Datapoints added

These come on top of the seven core series:

- **Rates and Fed:** 5y5y forward inflation, 2s10s curve, 2Y − fed funds, effective fed funds, target range, FOMC dates with projection meetings.
- **Risk:** MOVE (bond volatility), credit appetite (high-yield vs Treasuries), GVZ (gold volatility).
- **FX:** USD/CNY (China is the largest physical buyer), EUR/USD, USD/JPY.
- **Commodities:** WTI, Brent, copper, copper/gold ratio, solar equities (silver's industrial demand).
- **Gold market:** gold miners (GDX), gold/silver ratio, gold and silver futures, CFTC managed-money positioning for gold and silver.
- **Uncertainty:** economic policy uncertainty (daily).
- **Alternatives:** bitcoin.
- **Periodic US releases** (as requested), each with up to three years of history, the change from the prior period, the surprise against forecast and the next release date:
  - nonfarm payrolls, unemployment rate, average hourly earnings, participation rate, JOLTS openings
  - CPI, core CPI, PPI
  - PCE, core PCE
  - real GDP, fed funds

### Data sources

The interface carries no source labels (per the brief). They are listed here for maintenance.

| Data | Source | Refresh |
|---|---|---|
| Live quotes (spot metals, yields, DXY, indices, FX, futures) | CNBC quote service | every run (2 min) |
| Daily history, 5 years | Yahoo Finance | 30 min |
| Intraday and daily candles (GC=F, SI=F) | Yahoo Finance chart | 2 min / 10 min / 60 min |
| Nominal and real Treasury yield curves | US Treasury daily CSVs | 30 min |
| Effective fed funds and target range | New York Fed | 3 h |
| Economic policy uncertainty | policyuncertainty.com daily CSV | 6 h |
| Futures positioning | CFTC disaggregated report (public API) | 6 h |
| Jobs, earnings, CPI, PPI, JOLTS (about 54 component series) | BLS public API v1 (no key, ~25 queries a day; about 10–15 used) | 12 h, then every 10 min after a release until new data lands |
| PCE and GDP components | BEA tables via DBnomics | 6 h, same release retry |
| BEA release schedule | bea.gov calendar (ics) | 24 h |
| Economic calendar and forecasts | ForexFactory weekly feed | 30 min |
| FOMC dates | Federal Reserve calendar page | 24 h |
| Headlines | Google News RSS, local retail-price pages filtered out | 10 min |

Each source is cached in `gold.cache`. When a fetch fails, the last good copy is used, so one bad source never blanks the page.

Some sources were deliberately not used:

- **SPDR GLD holdings file:** its terms prohibit redistribution.
- **FRED:** blocked from Supabase's servers. The Treasury, New York Fed and policy-uncertainty sources above carry the same series.
- **Rejected as unreliable or stale:** GDELT, Stooq, the BLS consumer-sentiment series, ISM/China PMI mirrors and the weekly claims file.

### Hosting decisions

- **Vercel:** the connected account is not allowed to create projects (the API refused), so the build could not go there without your input.
- **aweshell.ai:** free static hosting whose links expire unless claimed into an account. It cannot run the two-minute data refresh, which browsers cannot do themselves because the data sites block cross-site requests.
- **A new Supabase project:** refused by the API, the same as Vercel.
- **Chosen setup:**
  - The approved existing project, isolated: the `gold` schema, the `gold-dashboard` bucket, the `gold-refresh` function, `gold-*` cron jobs and the `GOLD_REFRESH_KEY` secret. The existing `manna_*` tables and everything else are untouched.
  - The page itself is served by Netlify's free tier at https://gold-intelligence-app.netlify.app (the name gold-intelligence was already taken there). The same file is still served by githack from this repo as a backup.
  - Cloudflare Pages is set up as a second host for networks that block Netlify: `scripts/deploy-cloudflare.mjs` → https://gold-intelligence-8f6.pages.dev. It needs a token with Cloudflare Pages: Edit.
  - That page loads the current app build from storage, so the link stays the same when the UI changes.

### Free-tier budget

| Resource | Use |
|---|---|
| Function invocations | about 32k a month (limit 500k). Each run takes 1–6 s, mostly waiting on the network. |
| Database | well under 50 MB. Cache rows are replaced in place, readings take about 17k rows a year, ticks are kept 120 days (about 25k rows), and the run log is pruned after 7 days. |
| Bandwidth | data is compressed (live data about 24 KB). The page revalidates with ETags and only polls while visible. A tab left open 8 hours a day uses roughly 0.4 GB a month (limit 5 GB). |
| Project pausing | Supabase pauses free projects with no activity. The two-minute schedule and the page's requests keep it active. If it is ever paused, restoring it in the Supabase dashboard brings everything back. |

### Maintenance

- **Check health:**

  ```sql
  select task, ok, ms, ran_at, errors from gold.runs order by id desc limit 20;
  ```

- **Run a task by hand:**

  ```sql
  select gold.invoke('live');   -- or 'daily', 'macro', 'reports', 'schedule', 'backfill'
  select report, period, score, stance, reaction->>'verdict' from gold.releases order by released_at desc;
  ```

- **Change the model:**
  1. Edit `shared/registry.ts` (indicators, groups, weights, releases).
  2. Run `npm test`.
  3. Run `npm run deploy`, then `npm run publish:app`.
- **Remove everything:** run `npm run teardown`. It runs `supabase/sql/teardown.sql`, empties and deletes the bucket, and deletes the function and its secret.

### Known limits

- **Quote delays.** Live quotes come from public feeds and can lag by a few minutes; the free ForexFactory feed has no actuals.
  - Calendar actuals are filled from the official releases where they match: payrolls, unemployment, earnings and JOLTS.
  - Other events show forecast and previous only.
- **Next-release dates.** Release cards show the next date only once that week's calendar is published.
- **Treasury basis.** Treasury curves post after the close. During the day, the live yield is the last official print plus today's market change, so the two methodologies never show up as a fake move.
- **Reaction windows.** No free intraday 2-year yield exists, so the 2Y and real 10Y are checked on official close-to-close data; the verdict stays partial until those post. Reports released before tracking began show "Not tracked".
- **BLS dates.** The BLS website blocks automated requests, so BLS dates beyond the current week are estimates from the bureau's usual timing (payrolls by its fixed rule are usually exact; CPI and PPI can be a day or two off) until the weekly calendar confirms them. To make them exact a year ahead, the BLS schedule would need to be read from a source that allows automated access.
- **Weekends.** Spot ticks over the weekend are assigned to Friday, and day changes fall back to Friday's session.
