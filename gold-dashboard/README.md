# Gold Intelligence

A live gold and silver macro dashboard. It keeps three things separate: the fundamental bias, technical momentum and event risk. It refreshes on its own every two minutes, costs nothing to run and needs no login to view.

**Link:** https://gold-intelligence-app.netlify.app

The link never changes, and the page is the same one kept in `shell/` (the earlier githack link still works as a backup). Redeploy it only if `shell/index.html` changes: `NETLIFY_AUTH_TOKEN=… node scripts/deploy-netlify.mjs`.

**Cloudflare Pages link (works where Netlify is blocked):** https://gold-intelligence-8f6.pages.dev. Redeploy with `CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/deploy-cloudflare.mjs`. The token needs *Account → Cloudflare Pages → Edit*. (The name gold-intelligence was taken on pages.dev, so Cloudflare added a suffix.) UI updates are published to storage, and an open page picks them up automatically.

## Pages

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

## How it runs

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

## Commands

```bash
npm install
npm test                # parser, engine, report, reaction, schedule and scorecard tests (50)
npm run dev             # local UI against the live data
SUPABASE_ACCESS_TOKEN=… npm run deploy        # schema, schedules, bucket, function (idempotent)
SUPABASE_ACCESS_TOKEN=… npm run publish:app   # build and publish the UI (link unchanged)
SUPABASE_ACCESS_TOKEN=… npm run teardown      # remove everything listed above
```

Design notes, data sources and the decision log are in [docs/HANDOVER.md](docs/HANDOVER.md).
