---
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
---

# Design System: Gold Intelligence

## Overview

Warm and gold-forward, on the modern trading-app standard (TradingView, Robinhood/Revolut, Bloomberg/Koyfin). A warm brown-black ground for desk sessions, a clean near-white for daylight phone checks (never cream); the user's choice is remembered, otherwise the system setting wins. The page is lit from above: a wash in the gold outlook's colour (blue bullish, red bearish, faint gold neutral) and a warm gold glow on the price side. Panels are glass with a gold edge sheen. Saturated signal colour still carries the meaning; the gold carries the brand.

## Colors

Tokens live in `src/styles.css` as CSS custom properties under `[data-theme='dark']` and `[data-theme='light']`. Washes and borders are derived with `color-mix()` so both themes share one rule set.

### Primary
- **Signal Blue** (`--bull`): bullish for gold. Bars, pills, sparklines, positive scores.
- **Signal Coral-Red** (`--bear`): bearish for gold.
- **Cool Grey** (`--neutral`): neutral signals.

### Secondary
- **Brand Gold** (`--gold`, `--gold-line` for chart strokes, `--sheen`, `--glow`): the brand mark, the active tab, the gold price chart, the hero glow, card edge sheens, confidence meters, the lead scorecard pillar and the current seasonality month. Never a signal.
- **Outlook wash** (`--aura-bull`, `--aura-bear`, `--aura-neutral`): the fixed `.aura` layer at the top of every page, set from gold's short-term bias via `html[data-outlook]`; crossfades over 1.2s.

### Tertiary
- **Series** (`--s1` cyan, `--s2` amber, `--s3` violet, `--s4` pink): chart series only, in that order.
- **Status** (`--good`, `--amber`/`--warning`, `--critical`): market-check verdicts and release impact (High red, Medium amber, Low grey), always with an icon or label.

### Neutral
- `--page`, `--surface`, `--surface-2`, `--surface-3`: ground, cards, insets, raised/selected.
- `--ink`, `--ink-2`, `--ink-3`: text, all AA on every surface in both themes.

### Named Rules
- **Text shades for tints.** In light mode, coloured text on a tinted wash uses the `--*-text` shades (`--bull-text`, `--bear-text`, `--crit-text`, `--warn-text`, `--gold-text`) so pills stay AA.
- **Blue/red mean gold's direction, nothing else.**

## Typography

Manrope, one family for everything, with tabular figures on every number (`.num`).

### Hierarchy
- **Display** (800, clamp 54–84px, -0.04em): the gold price hero, on its own line with a gold glow whose strength follows the day's move (`--heat`).
- **Big / Mid** (700, 32px / 22px): scores.
- **Headline** (700, 24px): page titles.
- **Title** (650, 14px): card titles; section titles at 15px.
- **Body** (400, 14px): explanations; intros capped at 62ch.
- **Label** (500, 12px): tile names, table heads, captions (12px floor).

## Layout

12-column grid, 16px gap, 1440px max width. Below 1180px wide cards stack; below 900px the tab bar takes its own row and scrolls; below 700px tiles go two-up and low-value table columns hide (`.hide-sm`). The core-seven tiles sit seven-up at 1200px and wider.

## Elevation & Depth

Glass panels (`--glass`, a translucent surface) over the lit page, each with a 1px gold sheen ring brightest at the top-left, plus one soft ambient shadow (`--shadow`). Backdrop blur only where something sits behind: the header, tab bar, ticker, the hero card and tooltips. A stronger `--shadow-pop` only for tooltips. No hard shadows; the only glows are the hero glow and the outlook wash.

## Shapes

Cards and tiles 14px, controls 7–10px, pills fully rounded. Scorecard pillars, Coming-up items and table rows use hairline dividers, never boxes inside cards or side stripes.

## Components

- **Tab bar:** pill container; the active tab sits on a raised chip that slides between tabs (0.35s) with a short gold underline.
- **Segmented controls:** inset track, the selected option lifts onto the surface.
- **Tiles:** value counts on refresh; sparkline in the signal colour with a soft fill; lift 2px on hover.
- **Pills:** tinted wash plus 1px inset ring in the signal colour.

## Do's and Don'ts

- Do move numbers: values tween (0.65s, ease-out) and prices flash blue/red on change. Bars and meters grow in and glide to new values. Pages fade up 8px in 0.32s. All motion honours `prefers-reduced-motion`.
- Do keep every chart's colours from tokens; charts rebuild on theme change.
- Don't use blue/red decoratively, nest cards, or add one-sided stripes. Don't use gradient text or a cream/beige page.
- Don't blend the separate signals into one number.
