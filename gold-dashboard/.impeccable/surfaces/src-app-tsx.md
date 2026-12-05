---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Surface: Gold Intelligence app (all pages)

Scope: the whole web app shell and its eight pages. Visitor mode: Operate.
Audience and task: active gold/silver traders; read the gold bias, its strength, upcoming events and why, in seconds; drill into releases, macro and charts.
Constraints: page set and tab order; bullish blue / bearish red / neutral grey; every metric and explanation kept; works on a daylight phone and a night desk monitor.

## Direction contract

THESIS: The verdict for gold, readable in two seconds, on the familiar modern trading-app standard. Refuses the grey, flat "admin template" dashboard where every card weighs the same.

OWN-WORLD: Canon, warmed and gold-forward (owner's choice, Dec 2026). Warm brown-black ground lit from above by an outlook-coloured wash and a gold glow, glass panels with a gold edge sheen, the price at 84px. Previously: deep charcoal ground with vivid, saturated signal colour (electric blue bullish, coral-red bearish, cool grey neutral), a bright gold brand accent used only for brand, the active tab and the current-month marker. Rounded 14px panels on a slightly lifted surface, hairline borders, one UI sans with tabular figures. Light theme for daylight, same roles.

STORY: Open the app, see gold's price and the fundamental verdict at hero scale, then the scorecard, then what is coming up; every number links to its reasoning.

FIRST VIEWPORT: Top bar: brand mark, pill tab bar with a sliding active indicator, live price ticker, theme toggle. Row one: gold price hero (large figure, day change, intraday area chart tinted by direction), fundamental outlook (verdict pill, score, meter, factor bars), momentum and event risk stacked. Coming up and scorecard follow.

FORM: canon (standing exit, user-chosen over the assigned direction). seed:9f4a9ef4b66f9b04. Bar: TradingView, Robinhood/Revolut, Bloomberg/Koyfin.

SIGNATURE: Numbers that move like a trading app: figures tween on refresh and flash their direction colour; meters and bars glide to new values; tabs slide; pages fade in. All motion 150-300ms, reduced-motion respected.
