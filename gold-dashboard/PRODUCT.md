# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A small group of active gold and silver traders (the owner and trader friends) who check the dashboard before and during trades. They use it equally as quick phone glances during the day, often in daylight, and in longer desk sessions on a laptop or monitor beside their charts, sometimes at night. They know the markets; they want the read fast and the reasoning one tap away.

## Product Purpose

Gold Intelligence turns the seven core macro indicators (DXY, US 10Y, US 2Y, real 10Y / DFII10, 10Y breakeven / T10YIE, S&P 500, VIX) into a short- and medium-term fundamental outlook for gold, with silver on its own model. It reads official US releases component by component and checks them against how the core seven actually moved. Success: a trader knows within seconds whether the macro backdrop is for or against gold, how strong that read is, what event is coming, and why.

## Positioning

Fundamental bias, technical momentum and event risk are kept separate rather than blended into one number. The scorecard shows each pillar (fundamental, economic releases, futures positioning, seasonality, technical trend) on its own scale with an agreement count. Every release reading is checked against the market's own reaction.

## Operating Context

- Refreshes on its own every two minutes from public data (Supabase edge function and storage); no login.
- Shared by link: Cloudflare Pages (gold-intelligence-8f6.pages.dev), Netlify, githack.
- A year-ahead release calendar; releases due within three days are highlighted on the main page (high impact red, medium yellow, low grey) and dropped three hours after release, high-impact ones at the New York close.

## Capabilities and Constraints

- Pages, in this order, in a top tab bar: Command Centre, Macro, Releases, Calendar, Global, Gold & Silver, Engine, History. (Binding.)
- Signal colours: bullish blue, bearish red, neutral grey. (Binding.)
- Moving averages: EMA 9/20/50 and a simple MA 200.
- Information is not labelled official or unofficial.
- React + Vite single bundle published to storage; the shell page loads it, so UI changes need no redeploy of the host.
- Charts by TradingView Lightweight Charts.

## Brand Commitments

- Name: Gold Intelligence.
- The owner asked for a bright, modern palette and modern, purposeful animation, and rejected a beige-gold "premium terminal" restyle as slop.
- Standing preference (chosen over a distinctive direction): the modern trading-app standard, played straight. Craft bar: TradingView (charts, dense dark panels, data tables), Robinhood / Revolut (big numbers, bright colour, smooth transitions, mobile), Bloomberg / Koyfin (macro density).

## Evidence on Hand

Live market data, release history and scores from the refresh function. No testimonials, users or performance claims exist; none may be invented. The backtest on the History page is the only performance evidence and is labelled as such.

## Product Principles

1. The verdict first, the reasoning one step away.
2. Separate signals stay separate; never blend them into a single score.
3. Every claim is traceable to a number on screen.
4. Works as well on a phone in daylight as on a desk monitor at night.
5. Analysis only, never advice.
