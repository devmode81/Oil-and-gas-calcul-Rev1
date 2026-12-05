# Gold Intelligence: handover

Status on 5 Dec 2026:

- Live. The refresh runs every two minutes and every run so far has succeeded.
- 50 automated tests pass.
- The page loads through the permanent link with no console errors.

## What changed from the original plan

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

## Scorecard and seasonality (inspired by EdgeFinder)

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

## Datapoints added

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

## Data sources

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

## Hosting decisions

- **Vercel:** the connected account is not allowed to create projects (the API refused), so the build could not go there without your input.
- **aweshell.ai:** free static hosting whose links expire unless claimed into an account. It cannot run the two-minute data refresh, which browsers cannot do themselves because the data sites block cross-site requests.
- **A new Supabase project:** refused by the API, the same as Vercel.
- **Chosen setup:**
  - The approved existing project, isolated: the `gold` schema, the `gold-dashboard` bucket, the `gold-refresh` function, `gold-*` cron jobs and the `GOLD_REFRESH_KEY` secret. The existing `manna_*` tables and everything else are untouched.
  - The page itself is served by Netlify's free tier at https://gold-intelligence-app.netlify.app (the name gold-intelligence was already taken there). The same file is still served by githack from this repo as a backup.
  - Cloudflare Pages is set up as a second host for networks that block Netlify: `scripts/deploy-cloudflare.mjs` → https://gold-intelligence-8f6.pages.dev. It needs a token with Cloudflare Pages: Edit.
  - That page loads the current app build from storage, so the link stays the same when the UI changes.

## Free-tier budget

| Resource | Use |
|---|---|
| Function invocations | about 32k a month (limit 500k). Each run takes 1–6 s, mostly waiting on the network. |
| Database | well under 50 MB. Cache rows are replaced in place, readings take about 17k rows a year, ticks are kept 120 days (about 25k rows), and the run log is pruned after 7 days. |
| Bandwidth | data is compressed (live data about 24 KB). The page revalidates with ETags and only polls while visible. A tab left open 8 hours a day uses roughly 0.4 GB a month (limit 5 GB). |
| Project pausing | Supabase pauses free projects with no activity. The two-minute schedule and the page's requests keep it active. If it is ever paused, restoring it in the Supabase dashboard brings everything back. |

## Maintenance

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

## Known limits

- **Quote delays.** Live quotes come from public feeds and can lag by a few minutes; the free ForexFactory feed has no actuals.
  - Calendar actuals are filled from the official releases where they match: payrolls, unemployment, earnings and JOLTS.
  - Other events show forecast and previous only.
- **Next-release dates.** Release cards show the next date only once that week's calendar is published.
- **Treasury basis.** Treasury curves post after the close. During the day, the live yield is the last official print plus today's market change, so the two methodologies never show up as a fake move.
- **Reaction windows.** No free intraday 2-year yield exists, so the 2Y and real 10Y are checked on official close-to-close data; the verdict stays partial until those post. Reports released before tracking began show "Not tracked".
- **BLS dates.** The BLS website blocks automated requests, so BLS dates beyond the current week are estimates from the bureau's usual timing (payrolls by its fixed rule are usually exact; CPI and PPI can be a day or two off) until the weekly calendar confirms them. To make them exact a year ahead, the BLS schedule would need to be read from a source that allows automated access.
- **Weekends.** Spot ticks over the weekend are assigned to Friday, and day changes fall back to Friday's session.
