// Indicator registry: what we track, where it comes from, and how it maps to Gold / Silver.
// Weights are hypotheses from the project brief. They are configurable here and testable on the History page.

export type GroupId =
  | 'realYields' | 'usd' | 'fed' | 'inflation' | 'risk'
  | 'industrial' | 'riskAppetite' | 'positioning';

export type Metal = 'gold' | 'silver';
export type ChangeKind = 'log' | 'abs';
export type Transform = 'change' | 'level';

export interface IndicatorDef {
  id: string;
  name: string;
  short: string;
  unit: '%' | 'idx' | 'usd' | 'ratio' | 'k' | 'contracts';
  decimals: number;
  chg: ChangeKind;            // log for prices, abs for rates/spreads/levels
  yahoo?: string;             // daily history symbol
  cnbc?: string;              // live quote symbol
  page: 'macro' | 'global' | 'metals';
  explain: string;            // plain-English transmission to Gold
}

export const INDICATORS: IndicatorDef[] = [
  { id: 'gold', name: 'Gold spot', short: 'Gold', unit: 'usd', decimals: 2, chg: 'log', cnbc: 'XAU=', page: 'metals',
    explain: 'Spot gold in US dollars.' },
  { id: 'silver', name: 'Silver spot', short: 'Silver', unit: 'usd', decimals: 3, chg: 'log', cnbc: 'XAG=', page: 'metals',
    explain: 'Spot silver in US dollars.' },
  { id: 'gld', name: 'Gold (GLD-tracked)', short: 'GLD', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'GLD', cnbc: 'GLD', page: 'metals',
    explain: 'Spot-tracking gold series used for returns, so futures roll gaps never distort the statistics.' },
  { id: 'slv', name: 'Silver (SLV-tracked)', short: 'SLV', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'SLV', cnbc: 'SLV', page: 'metals',
    explain: 'Spot-tracking silver series used for returns.' },
  { id: 'gc', name: 'Gold futures (COMEX)', short: 'GC', unit: 'usd', decimals: 1, chg: 'log', yahoo: 'GC=F', page: 'metals',
    explain: 'Front-month COMEX gold futures.' },
  { id: 'si', name: 'Silver futures (COMEX)', short: 'SI', unit: 'usd', decimals: 3, chg: 'log', yahoo: 'SI=F', page: 'metals',
    explain: 'Front-month COMEX silver futures.' },

  { id: 'real10', name: '10-year real yield', short: 'Real 10Y', unit: '%', decimals: 2, chg: 'abs', cnbc: 'US10YTIP', page: 'macro',
    explain: 'Inflation-adjusted yield on 10-year TIPS: the opportunity cost of holding a metal that pays no income. Higher real yields usually weigh on gold.' },
  { id: 'us10y', name: '10-year Treasury yield', short: 'US 10Y', unit: '%', decimals: 3, chg: 'abs', cnbc: 'US10Y', page: 'macro',
    explain: 'Nominal 10-year yield = real yield + breakeven inflation. Shown for context; its two parts are scored separately so it is not counted twice.' },
  { id: 'us2y', name: '2-year Treasury yield', short: 'US 2Y', unit: '%', decimals: 3, chg: 'abs', cnbc: 'US2Y', page: 'macro',
    explain: 'Most sensitive to expected Fed policy over the next two years. A falling 2-year usually means the market expects easier policy, which helps gold.' },
  { id: 'us5y', name: '5-year Treasury yield', short: 'US 5Y', unit: '%', decimals: 3, chg: 'abs', cnbc: 'US5Y', page: 'macro',
    explain: 'Medium-term rate expectations.' },
  { id: 'be10', name: '10-year breakeven inflation', short: 'Breakeven 10Y', unit: '%', decimals: 2, chg: 'abs', page: 'macro',
    explain: 'Market-implied inflation (10Y nominal minus 10Y TIPS). Rising inflation expectations tend to support gold as a store of value.' },
  { id: 'fwd5y5y', name: '5y5y forward inflation', short: '5y5y fwd', unit: '%', decimals: 2, chg: 'abs', page: 'macro',
    explain: 'Expected inflation for the five years starting five years ahead; a gauge of long-run inflation credibility.' },
  { id: 'effr', name: 'Effective fed funds rate', short: 'EFFR', unit: '%', decimals: 2, chg: 'abs', page: 'macro',
    explain: 'The overnight rate the Fed targets.' },
  { id: 'policy', name: '2-year minus fed funds', short: '2Y − EFFR', unit: '%', decimals: 2, chg: 'abs', page: 'macro',
    explain: 'A free stand-in for rate-futures pricing. Negative means the market expects cuts (gold-supportive); positive means hikes are being priced.' },
  { id: 'curve', name: '2s10s yield curve', short: '10Y − 2Y', unit: '%', decimals: 2, chg: 'abs', page: 'macro',
    explain: 'Steepening from falling short rates often accompanies easing cycles; steepening from rising long rates (term premium, fiscal worries) is a different story.' },
  { id: 'dxy', name: 'US Dollar Index', short: 'DXY', unit: 'idx', decimals: 2, chg: 'log', yahoo: 'DX-Y.NYB', cnbc: '.DXY', page: 'macro',
    explain: 'Gold is priced in dollars, so a stronger dollar usually pressures gold. They can rise together in a flight to safety.' },
  { id: 'spx', name: 'S&P 500', short: 'S&P 500', unit: 'idx', decimals: 0, chg: 'log', yahoo: '^GSPC', cnbc: '.SPX', page: 'macro',
    explain: 'Equity risk appetite. Context only: falling stocks can bring safe-haven demand, but forced selling can hit gold too.' },
  { id: 'vix', name: 'VIX', short: 'VIX', unit: 'idx', decimals: 2, chg: 'log', yahoo: '^VIX', cnbc: '.VIX', page: 'macro',
    explain: 'Expected S&P 500 volatility. Not a direct gold-demand measure; spikes can initially trigger liquidation before haven demand appears.' },
  { id: 'move', name: 'MOVE (bond volatility)', short: 'MOVE', unit: 'idx', decimals: 1, chg: 'log', yahoo: '^MOVE', cnbc: '.MOVE', page: 'macro',
    explain: 'Treasury-market volatility. Bond stress often coincides with demand for hard assets.' },
  { id: 'gvz', name: 'Gold volatility (GVZ)', short: 'GVZ', unit: 'idx', decimals: 1, chg: 'log', yahoo: '^GVZ', cnbc: '.GVZ', page: 'metals',
    explain: 'Implied volatility of gold options: how large a move the options market expects.' },
  { id: 'hyg', name: 'High-yield bonds (HYG)', short: 'HYG', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'HYG', cnbc: 'HYG', page: 'macro',
    explain: 'High-yield corporate bond ETF.' },
  { id: 'ief', name: 'Treasuries 7-10Y (IEF)', short: 'IEF', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'IEF', cnbc: 'IEF', page: 'macro',
    explain: 'Intermediate Treasury ETF.' },
  { id: 'credit', name: 'Credit risk appetite (HYG/IEF)', short: 'Credit', unit: 'ratio', decimals: 4, chg: 'log', page: 'macro',
    explain: 'Junk bonds relative to Treasuries. A falling ratio signals widening credit spreads and financial stress.' },
  { id: 'usdcnh', name: 'USD / Chinese yuan', short: 'USD/CNY', unit: 'idx', decimals: 4, chg: 'log', yahoo: 'CNY=X', cnbc: 'CNY=', page: 'global',
    explain: 'A firmer yuan (falling USD/CNY) raises Chinese purchasing power for gold; China is the largest physical buyer.' },
  { id: 'usdjpy', name: 'USD / Japanese yen', short: 'USD/JPY', unit: 'idx', decimals: 2, chg: 'log', yahoo: 'JPY=X', cnbc: 'JPY=', page: 'global',
    explain: 'Yen moves feed into DXY and global carry trades.' },
  { id: 'eurusd', name: 'EUR / USD', short: 'EUR/USD', unit: 'idx', decimals: 4, chg: 'log', yahoo: 'EURUSD=X', cnbc: 'EUR=', page: 'global',
    explain: 'The euro is 58% of DXY.' },
  { id: 'oil', name: 'WTI crude oil', short: 'WTI', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'CL=F', cnbc: '@CL.1', page: 'global',
    explain: 'Oil shocks lift inflation expectations and often carry a geopolitical premium.' },
  { id: 'brent', name: 'Brent crude oil', short: 'Brent', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'BZ=F', cnbc: '@LCO.1', page: 'global',
    explain: 'Global oil benchmark.' },
  { id: 'copper', name: 'Copper', short: 'Copper', unit: 'usd', decimals: 3, chg: 'log', yahoo: 'HG=F', cnbc: '@HG.1', page: 'global',
    explain: 'The industrial bellwether. Strong copper signals healthy factory demand, which matters far more for silver than gold.' },
  { id: 'tan', name: 'Solar equities (TAN)', short: 'Solar', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'TAN', cnbc: 'TAN', page: 'global',
    explain: 'Solar is the fastest-growing source of industrial silver demand.' },
  { id: 'gdx', name: 'Gold miners (GDX)', short: 'GDX', unit: 'usd', decimals: 2, chg: 'log', yahoo: 'GDX', cnbc: 'GDX', page: 'metals',
    explain: 'Miners tend to lead or confirm gold. Miners lagging a gold rally is a warning sign.' },
  { id: 'btc', name: 'Bitcoin', short: 'BTC', unit: 'usd', decimals: 0, chg: 'log', yahoo: 'BTC-USD', page: 'global',
    explain: 'A competing "debasement hedge" for some investors.' },
  { id: 'epu', name: 'Economic policy uncertainty', short: 'Policy uncertainty', unit: 'idx', decimals: 0, chg: 'abs', page: 'global',
    explain: 'News-based US policy-uncertainty index (20-day average). Elevated uncertainty supports haven demand.' },
  { id: 'cftcGold', name: 'Managed-money net long (gold)', short: 'Funds net long Au', unit: 'k', decimals: 1, chg: 'abs', page: 'metals',
    explain: 'Speculative positioning from the CFTC Commitments of Traders report (thousand contracts). Rising = momentum support; extremes = crowded.' },
  { id: 'cftcSilver', name: 'Managed-money net long (silver)', short: 'Funds net long Ag', unit: 'k', decimals: 1, chg: 'abs', page: 'metals',
    explain: 'Speculative silver positioning (thousand contracts).' },
  { id: 'gsr', name: 'Gold/Silver ratio', short: 'Au/Ag ratio', unit: 'ratio', decimals: 1, chg: 'log', page: 'metals',
    explain: 'Ounces of silver per ounce of gold. A historically high ratio means silver is cheap relative to gold.' },
  { id: 'cuau', name: 'Copper/Gold ratio', short: 'Cu/Au ratio', unit: 'ratio', decimals: 5, chg: 'log', page: 'global',
    explain: 'Growth optimism vs safety. Tends to move with 10-year yields.' },
];

export const IND: Record<string, IndicatorDef> = Object.fromEntries(INDICATORS.map((d) => [d.id, d]));

export interface ModelMember {
  id: string;
  w: number;               // weight inside the group
  dir: 1 | -1;             // effect of a RISE on the metal
  transform: Transform;
  levelSmooth?: number;    // for level transforms: moving-average window before z-scoring
}

export interface GroupDef {
  id: GroupId;
  name: string;
  weight: number;          // % of the model
  members: ModelMember[];
  explain: string;
}

// The fundamental outlook is derived from the seven core indicators only (DXY, US10Y, US02Y, DFII10, T10YIE, SPX, VIX).
// US10Y is the sum of the real yield and breakeven inflation, so it counts through those two and is not scored again.
// The brief's "global" 15% is spread pro rata; everything else (oil, CNY, credit, MOVE, uncertainty, positioning,
// official releases) is a feeder that explains why the core indicators moved, not an extra vote.
export const GOLD_MODEL: GroupDef[] = [
  { id: 'realYields', name: 'Real yields', weight: 29, explain: 'DFII10: the opportunity cost of holding gold.',
    members: [{ id: 'real10', w: 1, dir: -1, transform: 'change' }] },
  { id: 'usd', name: 'US dollar', weight: 29, explain: 'DXY: gold is priced in dollars; a softer dollar makes it cheaper for the rest of the world.',
    members: [{ id: 'dxy', w: 1, dir: -1, transform: 'change' }] },
  { id: 'fed', name: 'Fed expectations', weight: 18, explain: 'US02Y: the market\'s expected path of policy rates.',
    members: [{ id: 'us2y', w: 1, dir: -1, transform: 'change' }] },
  { id: 'inflation', name: 'Inflation expectations', weight: 12, explain: 'T10YIE: demand for a store of value.',
    members: [{ id: 'be10', w: 1, dir: 1, transform: 'change' }] },
  { id: 'risk', name: 'Risk sentiment', weight: 12, explain: 'VIX and S&P 500: haven demand. Context, not a mechanical rule.',
    members: [{ id: 'vix', w: 0.5, dir: 1, transform: 'change' }, { id: 'spx', w: 0.5, dir: -1, transform: 'change' }] },
];

/** The seven core indicators in the brief's order, and how each enters the gold outlook. */
export const CORE7: { id: string; via: GroupId | null; note: string }[] = [
  { id: 'dxy', via: 'usd', note: 'Scored directly.' },
  { id: 'us10y', via: null, note: 'Counted through the real yield and breakeven, its two parts.' },
  { id: 'us2y', via: 'fed', note: 'Scored directly.' },
  { id: 'real10', via: 'realYields', note: 'Scored directly.' },
  { id: 'be10', via: 'inflation', note: 'Scored directly.' },
  { id: 'spx', via: 'risk', note: 'Half of risk sentiment.' },
  { id: 'vix', via: 'risk', note: 'Half of risk sentiment.' },
];

/** Feeders: tracked inputs that move the core indicators. Shown as explanation, never scored on top. */
export const FEEDERS: { id: string; feeds: string[]; how: string }[] = [
  { id: 'oil', feeds: ['be10'], how: 'Energy prices pass through to inflation expectations.' },
  { id: 'fwd5y5y', feeds: ['be10'], how: 'Long-run inflation credibility.' },
  { id: 'usdcnh', feeds: ['dxy'], how: 'Yuan strength weighs on the dollar and lifts Chinese buying power.' },
  { id: 'eurusd', feeds: ['dxy'], how: 'The euro is 58% of DXY.' },
  { id: 'usdjpy', feeds: ['dxy'], how: 'Yen and carry-trade flows.' },
  { id: 'policy', feeds: ['us2y'], how: '2Y minus fed funds: cuts or hikes being priced.' },
  { id: 'effr', feeds: ['us2y'], how: 'Where policy actually sits.' },
  { id: 'move', feeds: ['vix', 'us10y'], how: 'Bond-market stress.' },
  { id: 'credit', feeds: ['vix', 'spx'], how: 'Credit spreads lead equity stress.' },
  { id: 'epu', feeds: ['vix'], how: 'Policy uncertainty drives haven demand.' },
  { id: 'copper', feeds: ['be10', 'us10y'], how: 'Growth and reflation signal.' },
  { id: 'cftcGold', feeds: [], how: 'Speculative flows into gold itself; context only.' },
];

export const SILVER_MODEL: GroupDef[] = [
  { id: 'realYields', name: 'Real yields', weight: 15, explain: 'Shared monetary driver with gold (DFII10).',
    members: [{ id: 'real10', w: 1, dir: -1, transform: 'change' }] },
  { id: 'usd', name: 'US dollar', weight: 20, explain: 'Dollar pricing (DXY).',
    members: [{ id: 'dxy', w: 1, dir: -1, transform: 'change' }] },
  { id: 'fed', name: 'Fed expectations', weight: 10, explain: 'Policy path (US02Y).',
    members: [{ id: 'us2y', w: 1, dir: -1, transform: 'change' }] },
  { id: 'inflation', name: 'Inflation expectations', weight: 10, explain: 'Store-of-value demand (T10YIE).',
    members: [{ id: 'be10', w: 1, dir: 1, transform: 'change' }] },
  { id: 'industrial', name: 'Industrial demand', weight: 25, explain: 'Over half of silver demand is industrial: solar, electronics, EVs.',
    members: [{ id: 'copper', w: 0.6, dir: 1, transform: 'change' }, { id: 'tan', w: 0.4, dir: 1, transform: 'change' }] },
  { id: 'riskAppetite', name: 'Risk appetite', weight: 10, explain: 'Silver trades more like a growth asset than gold does (S&P 500, VIX).',
    members: [{ id: 'spx', w: 0.5, dir: 1, transform: 'change' }, { id: 'vix', w: 0.5, dir: -1, transform: 'change' }] },
  { id: 'positioning', name: 'Positioning & value', weight: 10, explain: 'Speculative flows and relative value against gold.',
    members: [{ id: 'cftcSilver', w: 0.5, dir: 1, transform: 'change' }, { id: 'gsr', w: 0.5, dir: 1, transform: 'level' }] },
];

export const MODELS: Record<Metal, GroupDef[]> = { gold: GOLD_MODEL, silver: SILVER_MODEL };

export const HORIZONS = [
  { id: 'short', label: 'Short-term', span: '1–2 weeks', h: 5 },
  { id: 'medium', label: 'Medium-term', span: '1–3 months', h: 20 },
] as const;
export type HorizonId = (typeof HORIZONS)[number]['id'];

export const BIAS_THRESHOLD = 20;   // composite score (−100..100) beyond which we call a bias
export const LEAN_THRESHOLD = 8;    // inside the neutral band, a score beyond ±8 is reported as a lean
export const Z_LOOKBACK = 252;      // one trading year for z-score scaling

// ---------- periodic official releases (Macro → Releases) ----------

export interface ReleaseDef {
  id: string;
  name: string;
  source: 'BLS' | 'BEA' | 'NYFED';
  series: string;
  freq: 'M' | 'Q' | 'D';
  show: 'level' | 'mom' | 'yoy' | 'diff';   // headline transform for the card
  unit: string;
  decimals: number;
  goldNote: string;                          // how a hotter-than-expected print usually reads for gold
  ff?: string[];                             // matching ForexFactory titles for surprise calculation
}

export const RELEASES: ReleaseDef[] = [
  { id: 'nfp', name: 'Nonfarm payrolls', source: 'BLS', series: 'CES0000000001', freq: 'M', show: 'diff', unit: 'k jobs', decimals: 0,
    goldNote: 'Stronger hiring pushes rate-cut bets out: usually a headwind for gold.', ff: ['Non-Farm Employment Change'] },
  { id: 'unrate', name: 'Unemployment rate', source: 'BLS', series: 'LNS14000000', freq: 'M', show: 'level', unit: '%', decimals: 1,
    goldNote: 'A rising jobless rate raises the odds of easier policy: usually supportive.', ff: ['Unemployment Rate'] },
  { id: 'ahe', name: 'Average hourly earnings', source: 'BLS', series: 'CES0500000003', freq: 'M', show: 'mom', unit: '% m/m', decimals: 1,
    goldNote: 'Hot wage growth keeps the Fed cautious: usually a headwind, though it can lift inflation hedging.', ff: ['Average Hourly Earnings m/m'] },
  { id: 'lfpr', name: 'Participation rate', source: 'BLS', series: 'LNS11300000', freq: 'M', show: 'level', unit: '%', decimals: 1,
    goldNote: 'Higher participation eases wage pressure.' },
  { id: 'cpi', name: 'CPI inflation', source: 'BLS', series: 'CUSR0000SA0', freq: 'M', show: 'yoy', unit: '% y/y', decimals: 1,
    goldNote: 'Hot inflation can help gold as a hedge but hurts it if it means higher real rates.', ff: ['CPI y/y'] },
  { id: 'corecpi', name: 'Core CPI', source: 'BLS', series: 'CUSR0000SA0L1E', freq: 'M', show: 'mom', unit: '% m/m', decimals: 1,
    goldNote: 'The Fed watches core most closely; a hot print usually lifts yields and the dollar.', ff: ['Core CPI m/m'] },
  { id: 'ppi', name: 'PPI final demand', source: 'BLS', series: 'WPSFD4', freq: 'M', show: 'mom', unit: '% m/m', decimals: 1,
    goldNote: 'Pipeline price pressure.', ff: ['PPI m/m'] },
  { id: 'jolts', name: 'JOLTS job openings', source: 'BLS', series: 'JTS000000000000000JOL', freq: 'M', show: 'level', unit: 'm', decimals: 2,
    goldNote: 'Fewer openings = cooling labour demand: supportive for gold via rate expectations.', ff: ['JOLTS Job Openings'] },
  { id: 'pce', name: 'PCE inflation', source: 'BEA', series: 'NIPA-T20804/DPCERG-M', freq: 'M', show: 'yoy', unit: '% y/y', decimals: 1,
    goldNote: "The Fed's preferred inflation gauge." },
  { id: 'corepce', name: 'Core PCE', source: 'BEA', series: 'NIPA-T20804/DPCCRG-M', freq: 'M', show: 'mom', unit: '% m/m', decimals: 2,
    goldNote: "The Fed's target measure; a hot print usually lifts real yields.", ff: ['Core PCE Price Index m/m'] },
  { id: 'gdp', name: 'Real GDP growth', source: 'BEA', series: 'NIPA-T10101/A191RL-Q', freq: 'Q', show: 'level', unit: '% q/q saar', decimals: 1,
    goldNote: 'Strong growth is not automatically bearish; what matters is the policy reaction.', ff: ['Advance GDP q/q', 'Prelim GDP q/q', 'Final GDP q/q'] },
  { id: 'fedfunds', name: 'Fed funds (effective)', source: 'NYFED', series: 'EFFR', freq: 'D', show: 'level', unit: '%', decimals: 2,
    goldNote: 'Lower policy rates reduce the cost of holding gold.' },
];
