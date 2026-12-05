// Official-release intelligence. Each report is read component by component (not just the headline):
//   1. every component is compared with its own recent trend (3-month average) and, where the calendar has one,
//      the consensus forecast, in units of its typical surprise (a robust z-score);
//   2. each is signed by its usual effect on Fed expectations (hotter / stronger = hawkish) and weighted;
//   3. the weighted result is the report score, −100..100, positive = dovish = supportive for gold;
//   4. the stance implies an expected direction for each of the seven core indicators (and gold), which
//      reactions.ts later checks against what the market actually did.
import { clamp, isNum, round } from './util.ts';
import type { MonthlyPoint } from './parsers.ts';
import type { CalEvent } from './types.ts';

export type ReportId = 'jobs' | 'cpi' | 'ppi' | 'jolts' | 'pce' | 'gdp';
export type ReportKind = 'labor' | 'inflation' | 'growth';
export type SeriesMap = Record<string, MonthlyPoint[]>;
export type Stance = 'Dovish' | 'Leaning dovish' | 'Balanced' | 'Leaning hawkish' | 'Hawkish';

type Calc = 'diff' | 'mom' | 'yoy' | 'level' | 'ratio' | 'sumdiff';

export interface ComponentDef {
  id: string;
  name: string;
  series: string[];          // one series, or several for ratio / sumdiff
  calc: Calc;
  unit: string;              // display suffix: 'k', '%', ' h', 'm', '×'
  decimals: number;
  scale?: number;            // multiply raw values (JOLTS thousands → millions)
  hawk: 1 | -1 | 0;          // a HIGHER reading is hawkish (1), dovish (−1) or context only (0)
  w: number;                 // weight in the report score
  ff?: string[];             // calendar titles carrying a consensus for this number
  annualize?: boolean;       // monthly inflation rates: also show the annualised pace
  target?: number;           // pace consistent with the Fed's 2% goal (same units), for the takeaways
  note: string;
}

export interface ReportDef {
  id: ReportId;
  name: string;
  short: string;
  kind: ReportKind;
  freq: 'M' | 'Q';
  source: 'BLS' | 'BEA';
  agency: string;
  series: string[];          // fetched together as one group
  ff: string[];              // calendar titles that mark the release
  bea?: RegExp;              // BEA release-schedule summary
  maxLagDays: number;        // release comes at most this long after the period ends
  components: ComponentDef[];
}

const BLS = 'Bureau of Labor Statistics', BEA = 'Bureau of Economic Analysis';
const c = (d: ComponentDef) => d;

export const REPORTS: ReportDef[] = [
  {
    id: 'jobs', name: 'Employment report', short: 'Jobs', kind: 'labor', freq: 'M', source: 'BLS', agency: BLS, maxLagDays: 45,
    ff: ['Non-Farm Employment Change', 'Unemployment Rate', 'Average Hourly Earnings m/m'],
    series: ['CES0000000001', 'CES0500000001', 'CES9000000001', 'CES3000000001', 'CES2000000001', 'CES6562000001', 'CES7000000001',
      'CES6056132001', 'CES0500000003', 'CES0500000002', 'CES0500000008', 'LNS14000000', 'LNS13327709', 'LNS11300000', 'LNS12300060',
      'LNS12032194', 'LNS12000000', 'LNS13000000'],
    components: [
      c({ id: 'nfp', name: 'Nonfarm payrolls', series: ['CES0000000001'], calc: 'diff', unit: 'k', decimals: 0, hawk: 1, w: 3, ff: ['Non-Farm Employment Change'],
        note: 'Jobs added in the month (employer survey).' }),
      c({ id: 'revision', name: 'Revisions to earlier months', series: ['CES0000000001'], calc: 'diff', unit: 'k', decimals: 0, hawk: 1, w: 1.5,
        note: 'Net change to previously reported payrolls. Large downward revisions often matter more than the headline.' }),
      c({ id: 'cyclical', name: 'Cyclical sectors', series: ['CES3000000001', 'CES2000000001', 'CES7000000001', 'CES6056132001'], calc: 'sumdiff', unit: 'k', decimals: 0, hawk: 1, w: 1,
        note: 'Manufacturing, construction, leisure & hospitality and temporary help: the sectors that turn first in a slowdown.' }),
      c({ id: 'private', name: 'Private payrolls', series: ['CES0500000001'], calc: 'diff', unit: 'k', decimals: 0, hawk: 0, w: 0,
        note: 'Jobs added by private employers.' }),
      c({ id: 'health', name: 'Health care & social assistance', series: ['CES6562000001'], calc: 'diff', unit: 'k', decimals: 0, hawk: 0, w: 0,
        note: 'Acyclical: steady hiring here says little about the cycle.' }),
      c({ id: 'govt', name: 'Government', series: ['CES9000000001'], calc: 'diff', unit: 'k', decimals: 0, hawk: 0, w: 0,
        note: 'Driven by budgets rather than the business cycle.' }),
      c({ id: 'temp', name: 'Temporary help', series: ['CES6056132001'], calc: 'diff', unit: 'k', decimals: 1, hawk: 0, w: 0,
        note: 'Temp jobs are usually cut before permanent ones.' }),
      c({ id: 'unrate', name: 'Unemployment rate', series: ['LNS14000000'], calc: 'level', unit: '%', decimals: 1, hawk: -1, w: 2.5, ff: ['Unemployment Rate'],
        note: 'A rising jobless rate raises the odds of rate cuts.' }),
      c({ id: 'u6', name: 'U-6 underemployment', series: ['LNS13327709'], calc: 'level', unit: '%', decimals: 1, hawk: -1, w: 0.75,
        note: 'Adds discouraged and involuntary part-time workers: a broader measure of slack.' }),
      c({ id: 'ptecon', name: 'Part-time for economic reasons', series: ['LNS12032194'], calc: 'diff', unit: 'k', decimals: 0, hawk: -1, w: 0.5,
        note: 'People who want full-time work but cannot find it.' }),
      c({ id: 'epop', name: 'Prime-age employment rate', series: ['LNS12300060'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 1,
        note: 'Share of 25–54 year-olds in work: free of ageing and participation distortions.' }),
      c({ id: 'lfpr', name: 'Participation rate', series: ['LNS11300000'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'More people looking for work eases wage pressure but can lift the jobless rate.' }),
      c({ id: 'household', name: 'Household survey employment', series: ['LNS12000000'], calc: 'diff', unit: 'k', decimals: 0, hawk: 1, w: 0.5,
        note: 'The second survey in the report; a cross-check on payrolls.' }),
      c({ id: 'ahe', name: 'Average hourly earnings', series: ['CES0500000003'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 2, ff: ['Average Hourly Earnings m/m'],
        annualize: true, target: 0.29, note: 'Wage growth near 3.5% a year is consistent with 2% inflation.' }),
      c({ id: 'aheYoy', name: 'Hourly earnings y/y', series: ['CES0500000003'], calc: 'yoy', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'Wage growth over the past year.' }),
      c({ id: 'aheProd', name: 'Earnings, non-supervisory workers', series: ['CES0500000008'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 0.5,
        annualize: true, note: 'Wages for about 80% of private workers, less skewed by high earners.' }),
      c({ id: 'hours', name: 'Average weekly hours', series: ['CES0500000002'], calc: 'level', unit: ' h', decimals: 1, hawk: 1, w: 1,
        note: 'Employers cut hours before they cut jobs.' }),
    ],
  },
  {
    id: 'cpi', name: 'Consumer prices (CPI)', short: 'CPI', kind: 'inflation', freq: 'M', source: 'BLS', agency: BLS, maxLagDays: 45,
    ff: ['CPI m/m', 'Core CPI m/m', 'CPI y/y'],
    series: ['CUSR0000SA0', 'CUSR0000SA0L1E', 'CUUR0000SA0', 'CUUR0000SA0L1E', 'CUSR0000SAH1', 'CUSR0000SEHC01', 'CUSR0000SEHA', 'CUSR0000SASL2RS',
      'CUSR0000SACL1E', 'CUSR0000SA0E', 'CUSR0000SAF1', 'CUSR0000SETA02', 'CUSR0000SETE', 'CUSR0000SAM2'],
    components: [
      c({ id: 'core', name: 'Core CPI', series: ['CUSR0000SA0L1E'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 3, ff: ['Core CPI m/m'], annualize: true, target: 0.165,
        note: 'Excludes food and energy; the CPI measure the Fed watches most closely.' }),
      c({ id: 'headline', name: 'CPI', series: ['CUSR0000SA0'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1, ff: ['CPI m/m'], annualize: true, target: 0.165,
        note: 'All items.' }),
      c({ id: 'yoy', name: 'CPI y/y', series: ['CUUR0000SA0'], calc: 'yoy', unit: '%', decimals: 1, hawk: 1, w: 0.5, ff: ['CPI y/y'], target: 2,
        note: 'Headline inflation over the past year.' }),
      c({ id: 'coreYoy', name: 'Core CPI y/y', series: ['CUUR0000SA0L1E'], calc: 'yoy', unit: '%', decimals: 1, hawk: 1, w: 0.5, ff: ['Core CPI y/y'], target: 2,
        note: 'Core inflation over the past year.' }),
      c({ id: 'supercore', name: 'Services ex shelter ("supercore")', series: ['CUSR0000SASL2RS'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1.5, annualize: true,
        note: 'Labour-intensive services: the stickiest part of inflation.' }),
      c({ id: 'shelter', name: 'Shelter', series: ['CUSR0000SAH1'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1, annualize: true,
        note: 'A third of the CPI; lags market rents by about a year.' }),
      c({ id: 'oer', name: "Owners' equivalent rent", series: ['CUSR0000SEHC01'], calc: 'mom', unit: '%', decimals: 2, hawk: 0, w: 0,
        note: 'The largest single item in core CPI.' }),
      c({ id: 'rent', name: 'Rent of primary residence', series: ['CUSR0000SEHA'], calc: 'mom', unit: '%', decimals: 2, hawk: 0, w: 0,
        note: 'Tenant rents.' }),
      c({ id: 'coreGoods', name: 'Core goods', series: ['CUSR0000SACL1E'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1,
        note: 'Goods ex food and energy: where tariffs and supply shocks show up.' }),
      c({ id: 'medical', name: 'Medical care services', series: ['CUSR0000SAM2'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 0.5,
        note: "Carries a larger weight in the Fed's preferred PCE measure." }),
      c({ id: 'usedCars', name: 'Used cars & trucks', series: ['CUSR0000SETA02'], calc: 'mom', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'Volatile; often explains a core surprise.' }),
      c({ id: 'autoIns', name: 'Motor vehicle insurance', series: ['CUSR0000SETE'], calc: 'mom', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'A large driver of services inflation in recent years.' }),
      c({ id: 'energy', name: 'Energy', series: ['CUSR0000SA0E'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 0.25,
        note: 'Moves the headline; the Fed largely looks through it.' }),
      c({ id: 'food', name: 'Food', series: ['CUSR0000SAF1'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 0.25,
        note: 'Matters for inflation expectations more than for policy.' }),
    ],
  },
  {
    id: 'ppi', name: 'Producer prices (PPI)', short: 'PPI', kind: 'inflation', freq: 'M', source: 'BLS', agency: BLS, maxLagDays: 45,
    ff: ['PPI m/m', 'Core PPI m/m'],
    series: ['WPSFD4', 'WPSFD49104', 'WPSFD49116', 'WPSFD41', 'WPSFD42'],
    components: [
      c({ id: 'core', name: 'Core PPI (ex food & energy)', series: ['WPSFD49104'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 2, ff: ['Core PPI m/m'], annualize: true,
        note: 'Pipeline price pressure excluding volatile items.' }),
      c({ id: 'headline', name: 'PPI final demand', series: ['WPSFD4'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1, ff: ['PPI m/m'], annualize: true,
        note: 'Prices received by producers.' }),
      c({ id: 'coreTrade', name: 'PPI ex food, energy & trade', series: ['WPSFD49116'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1.5, annualize: true,
        note: 'Strips out volatile retail and wholesale margins: the cleanest trend.' }),
      c({ id: 'services', name: 'Final demand services', series: ['WPSFD42'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1,
        note: 'Includes items that feed directly into PCE inflation.' }),
      c({ id: 'goods', name: 'Final demand goods', series: ['WPSFD41'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 0.5,
        note: 'Goods prices at the factory gate.' }),
      c({ id: 'yoy', name: 'PPI y/y', series: ['WPSFD4'], calc: 'yoy', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'Producer inflation over the past year.' }),
    ],
  },
  {
    id: 'jolts', name: 'Job openings & labour turnover (JOLTS)', short: 'JOLTS', kind: 'labor', freq: 'M', source: 'BLS', agency: BLS, maxLagDays: 50,
    ff: ['JOLTS Job Openings'],
    series: ['JTS000000000000000JOL', 'JTS000000000000000JOR', 'JTS000000000000000HIL', 'JTS000000000000000QUL', 'JTS000000000000000QUR', 'JTS000000000000000LDL'],
    components: [
      c({ id: 'openings', name: 'Job openings', series: ['JTS000000000000000JOL'], calc: 'level', unit: 'm', decimals: 2, scale: 0.001, hawk: 1, w: 1.5, ff: ['JOLTS Job Openings'],
        note: 'Unfilled positions: labour demand.' }),
      c({ id: 'vu', name: 'Openings per unemployed person', series: ['JTS000000000000000JOL', 'LNS13000000'], calc: 'ratio', unit: '×', decimals: 2, hawk: 1, w: 1.5,
        note: 'Labour-market tightness the Fed watches; about 1.0 is balanced.' }),
      c({ id: 'quitsRate', name: 'Quits rate', series: ['JTS000000000000000QUR'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 2,
        note: 'Workers quit when confident of better pay elsewhere: a lead on wage growth.' }),
      c({ id: 'hires', name: 'Hires', series: ['JTS000000000000000HIL'], calc: 'level', unit: 'm', decimals: 2, scale: 0.001, hawk: 1, w: 1,
        note: 'Actual hiring, not just postings.' }),
      c({ id: 'layoffs', name: 'Layoffs & discharges', series: ['JTS000000000000000LDL'], calc: 'level', unit: 'm', decimals: 2, scale: 0.001, hawk: -1, w: 1,
        note: 'Rising layoffs are the clearest sign of a cooling labour market.' }),
      c({ id: 'openRate', name: 'Openings rate', series: ['JTS000000000000000JOR'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'Openings as a share of jobs plus openings.' }),
      c({ id: 'quits', name: 'Quits', series: ['JTS000000000000000QUL'], calc: 'level', unit: 'm', decimals: 2, scale: 0.001, hawk: 0, w: 0,
        note: 'Voluntary separations.' }),
    ],
  },
  {
    id: 'pce', name: 'Personal income & outlays (PCE)', short: 'PCE', kind: 'inflation', freq: 'M', source: 'BEA', agency: BEA, maxLagDays: 50,
    ff: ['Core PCE Price Index m/m', 'Personal Income m/m', 'Personal Spending m/m'], bea: /^Personal Income and Outlays/,
    series: ['NIPA-T20804/DPCCRG-M', 'NIPA-T20804/DPCERG-M', 'NIPA-T20804/IA001260-M', 'NIPA-T20804/DSERRG-M', 'NIPA-T20804/DGDSRG-M',
      'NIPA-T20600/A065RC-M', 'NIPA-T20600/A067RX-M', 'NIPA-T20600/DPCERC-M', 'NIPA-T20600/A072RC-M', 'NIPA-T20600/A034RC-M', 'NIPA-T20806/DPCERX-M'],
    components: [
      c({ id: 'core', name: 'Core PCE prices', series: ['NIPA-T20804/DPCCRG-M'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 3, ff: ['Core PCE Price Index m/m'],
        annualize: true, target: 0.165, note: "The Fed's target measure." }),
      c({ id: 'headline', name: 'PCE prices', series: ['NIPA-T20804/DPCERG-M'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1, ff: ['PCE Price Index m/m'],
        annualize: true, target: 0.165, note: 'All consumer spending.' }),
      c({ id: 'coreYoy', name: 'Core PCE prices y/y', series: ['NIPA-T20804/DPCCRG-M'], calc: 'yoy', unit: '%', decimals: 1, hawk: 1, w: 0.75, ff: ['Core PCE Price Index y/y'], target: 2,
        note: "Against the Fed's 2% target." }),
      c({ id: 'supercore', name: 'Services ex energy & housing', series: ['NIPA-T20804/IA001260-M'], calc: 'mom', unit: '%', decimals: 2, hawk: 1, w: 1.5, annualize: true,
        note: 'The PCE "supercore" the Fed has highlighted.' }),
      c({ id: 'services', name: 'Services prices', series: ['NIPA-T20804/DSERRG-M'], calc: 'mom', unit: '%', decimals: 2, hawk: 0, w: 0, note: 'All services.' }),
      c({ id: 'goods', name: 'Goods prices', series: ['NIPA-T20804/DGDSRG-M'], calc: 'mom', unit: '%', decimals: 2, hawk: 0, w: 0, note: 'All goods.' }),
      c({ id: 'realSpending', name: 'Real consumer spending', series: ['NIPA-T20806/DPCERX-M'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 1,
        note: 'Spending after inflation: about two-thirds of GDP.' }),
      c({ id: 'spending', name: 'Consumer spending', series: ['NIPA-T20600/DPCERC-M'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 0.75, ff: ['Personal Spending m/m'],
        note: 'Nominal spending.' }),
      c({ id: 'income', name: 'Personal income', series: ['NIPA-T20600/A065RC-M'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 0.5, ff: ['Personal Income m/m'],
        note: 'All income before taxes.' }),
      c({ id: 'realDispInc', name: 'Real disposable income', series: ['NIPA-T20600/A067RX-M'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 0.5,
        note: 'Spending power after taxes and inflation.' }),
      c({ id: 'wages', name: 'Wages & salaries', series: ['NIPA-T20600/A034RC-M'], calc: 'mom', unit: '%', decimals: 1, hawk: 1, w: 0.5,
        note: 'Labour income.' }),
      c({ id: 'saving', name: 'Saving rate', series: ['NIPA-T20600/A072RC-M'], calc: 'level', unit: '%', decimals: 1, hawk: -1, w: 0.5,
        note: 'A falling saving rate props up spending but limits the cushion ahead.' }),
    ],
  },
  {
    id: 'gdp', name: 'Gross domestic product (GDP)', short: 'GDP', kind: 'growth', freq: 'Q', source: 'BEA', agency: BEA, maxLagDays: 100,
    ff: ['Advance GDP q/q', 'Prelim GDP q/q', 'Final GDP q/q'], bea: /^GDP \((Advance|Second|Third) Estimate\)/,
    series: ['NIPA-T10101/A191RL-Q', 'NIPA-T10101/DPCERL-Q', 'NIPA-T10101/A006RL-Q', 'NIPA-T10101/A008RL-Q', 'NIPA-T10101/A011RL-Q',
      'NIPA-T10101/A822RL-Q', 'NIPA-T10101/A020RL-Q', 'NIPA-T10101/A021RL-Q', 'NIPA-T10107/A191RV-Q', 'NIPA-T10107/DPCERV-Q'],
    components: [
      c({ id: 'gdp', name: 'Real GDP', series: ['NIPA-T10101/A191RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 2,
        ff: ['Advance GDP q/q', 'Prelim GDP q/q', 'Final GDP q/q'], note: 'Annualised quarterly growth.' }),
      c({ id: 'consumer', name: 'Consumer spending', series: ['NIPA-T10101/DPCERL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 1.5,
        note: 'The core of demand.' }),
      c({ id: 'business', name: 'Business investment', series: ['NIPA-T10101/A008RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 0.75,
        note: 'Nonresidential fixed investment.' }),
      c({ id: 'housing', name: 'Residential investment', series: ['NIPA-T10101/A011RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 0.25,
        note: 'The most rate-sensitive part of the economy.' }),
      c({ id: 'prices', name: 'GDP price index', series: ['NIPA-T10107/A191RV-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 1,
        ff: ['Advance GDP Price Index q/q', 'Prelim GDP Price Index q/q', 'Final GDP Price Index q/q'], note: 'Economy-wide inflation, annualised.' }),
      c({ id: 'pcePrices', name: 'PCE prices (quarterly)', series: ['NIPA-T10107/DPCERV-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 1, w: 0.75,
        note: 'Consumer inflation, annualised.' }),
      c({ id: 'investment', name: 'Private investment incl. inventories', series: ['NIPA-T10101/A006RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0,
        note: 'Inventory swings can flatter or depress the headline.' }),
      c({ id: 'government', name: 'Government spending', series: ['NIPA-T10101/A822RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0, note: 'Federal, state and local.' }),
      c({ id: 'exports', name: 'Exports', series: ['NIPA-T10101/A020RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0, note: 'Foreign demand.' }),
      c({ id: 'imports', name: 'Imports', series: ['NIPA-T10101/A021RL-Q'], calc: 'level', unit: '%', decimals: 1, hawk: 0, w: 0, note: 'Subtract from GDP.' }),
    ],
  },
];

export const REPORT: Record<ReportId, ReportDef> = Object.fromEntries(REPORTS.map((r) => [r.id, r])) as Record<ReportId, ReportDef>;

// ---------- periods ----------

export function stepPeriod(p: string, k: number): string {
  let m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) {
    const t = Number(m[1]) * 12 + Number(m[2]) - 1 + k;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
  }
  m = /^(\d{4})-Q(\d)$/.exec(p);
  if (m) {
    const t = Number(m[1]) * 4 + Number(m[2]) - 1 + k;
    return `${Math.floor(t / 4)}-Q${(t % 4) + 1}`;
  }
  return p;
}

export function periodEndMs(p: string): number | null {
  let m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]), 0);
  m = /^(\d{4})-Q(\d)$/.exec(p);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) * 3, 0);
  return null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function periodName(p: string): string {
  let m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  m = /^(\d{4})-Q(\d)$/.exec(p);
  if (m) return `Q${m[2]} ${m[1]}`;
  return p;
}

// ---------- transforms ----------

type Pt = { p: string; v: number };

function index(pts: MonthlyPoint[] | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of pts ?? []) m.set(x.p, x.v);
  return m;
}

/** The component's own series (already transformed and scaled), oldest first. */
export function componentSeries(def: ComponentDef, map: SeriesMap, freq: 'M' | 'Q'): Pt[] {
  const sc = def.scale ?? 1;
  const yearBack = freq === 'Q' ? 4 : 12;
  const main = index(map[def.series[0]]);
  const periods = [...main.keys()].sort();
  const out: Pt[] = [];
  if (def.calc === 'ratio') {
    const den = index(map[def.series[1]]);
    for (const p of periods) { const a = main.get(p), b = den.get(p); if (isNum(a) && isNum(b) && b !== 0) out.push({ p, v: (a / b) * sc }); }
    return out;
  }
  if (def.calc === 'sumdiff') {
    const all = def.series.map((s) => index(map[s]));
    for (const p of periods) {
      const q = stepPeriod(p, -1);
      let s = 0, ok = true;
      for (const ix of all) { const a = ix.get(q), b = ix.get(p); if (!isNum(a) || !isNum(b)) { ok = false; break; } s += b - a; }
      if (ok) out.push({ p, v: s * sc });
    }
    return out;
  }
  for (const p of periods) {
    const v = main.get(p)!;
    if (def.calc === 'level') { out.push({ p, v: v * sc }); continue; }
    const q = stepPeriod(p, def.calc === 'yoy' ? -yearBack : -1);
    let a = main.get(q);
    if (!isNum(a) && def.calc === 'yoy') {
      // a missing base month (e.g. a cancelled release): use the geometric mean of its neighbours
      const l = main.get(stepPeriod(q, -1)), r = main.get(stepPeriod(q, 1));
      if (isNum(l) && isNum(r) && l > 0 && r > 0) a = Math.sqrt(l * r);
    }
    if (!isNum(a)) continue;
    if (def.calc === 'diff') out.push({ p, v: (v - a) * sc });
    else if (a !== 0) out.push({ p, v: (v / a - 1) * 100 });
  }
  return out;
}

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
function median(a: number[]): number {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Typical surprise: robust scale (MAD × 1.4826, floored by half the RMS) of the deviation from the prior 3-period average. */
function surpriseScale(xs: Pt[], i: number, window: number): number | null {
  const devs: number[] = [];
  for (let j = Math.max(3, i - window); j < i; j++) devs.push(xs[j].v - mean([xs[j - 1].v, xs[j - 2].v, xs[j - 3].v]));
  if (devs.length < 12) return null;
  const med = median(devs);
  const mad = median(devs.map((d) => Math.abs(d - med))) * 1.4826;
  const rms = Math.sqrt(mean(devs.map((d) => d * d)));
  const s = Math.max(mad, rms * 0.5);
  return s > 0 ? s : null;
}

// ---------- analysis ----------

export interface ComponentResult {
  id: string;
  name: string;
  unit: string;
  decimals: number;
  signed: boolean;             // a change (shown with + / −) rather than a level
  hawk: 1 | -1 | 0;
  w: number;
  note: string;
  value: number | null;
  prev: number | null;
  avg3: number | null;
  avg12: number | null;
  ann: number | null;          // annualised pace (monthly inflation rates)
  ann3: number | null;         // 3-month annualised pace
  target: number | null;
  consensus: number | null;
  zTrend: number | null;
  zCons: number | null;
  s: number | null;            // −1..1, positive = hawkish
  revision: number | null;     // change to previously published prior-period values (headline only)
  revisionBasis?: 'vintage' | 'calendar';
}

export interface ReportCore {
  id: ReportId;
  name: string;
  short: string;
  kind: ReportKind;
  agency: string;
  period: string;
  periodName: string;
  estimate: string | null;     // GDP: Advance / Second / Third
  releasedAt: string | null;
  sig: string;                 // identifies this release (period + headline value)
  score: number;               // −100..100, positive = dovish = supportive for gold
  stance: Stance;
  goldRead: 'Supportive for gold' | 'Headwind for gold' | 'Little net impact';
  coverage: number;            // share of the report's weight with data
  headline: string;
  takeaways: string[];
  components: ComponentResult[];
  expected: Record<CoreKey, -1 | 0 | 1>;
  history: { p: string; score: number }[];
  next: string | null;
}

export type CoreKey = 'us2y' | 'us10y' | 'real10' | 'be10' | 'dxy' | 'spx' | 'vix' | 'gold';
export const CORE_KEYS: CoreKey[] = ['us2y', 'us10y', 'real10', 'be10', 'dxy', 'spx', 'vix', 'gold'];

/** Usual response to a HAWKISH (hotter / stronger) report; 0 = no reliable expectation. */
export const EXPECT: Record<ReportKind, Record<CoreKey, -1 | 0 | 1>> = {
  labor: { us2y: 1, us10y: 1, real10: 1, be10: 0, dxy: 1, spx: 0, vix: 0, gold: -1 },
  inflation: { us2y: 1, us10y: 1, real10: 1, be10: 1, dxy: 1, spx: -1, vix: 1, gold: -1 },
  growth: { us2y: 1, us10y: 1, real10: 1, be10: 0, dxy: 1, spx: 0, vix: 0, gold: -1 },
};

export const LEAN = 10, STRONG = 30;
export function stanceOf(score: number): Stance {
  return score >= STRONG ? 'Dovish' : score >= LEAN ? 'Leaning dovish' : score <= -STRONG ? 'Hawkish' : score <= -LEAN ? 'Leaning hawkish' : 'Balanced';
}

export interface ScheduleItem { title: string; time: string }

export interface AnalyzeOptions {
  events: CalEvent[];          // economic calendar (recent weeks + this week)
  schedule?: ScheduleItem[];   // BEA release schedule
  now: Date;
  before?: SeriesMap | null;   // the previous vintage of this report's series (for revisions)
  period?: string;             // analyse an earlier period (history); no consensus or revisions then
}

const parseNum = (s: string | undefined): { v: number; dp: number } | null => {
  if (!s) return null;
  const m = /(-?\d+(?:\.(\d+))?)/.exec(s.replace(/,/g, ''));
  return m ? { v: Number(m[1]), dp: m[2]?.length ?? 0 } : null;
};

/** Calendar events (and BEA schedule items) that mark this report's release for `period`. */
export function releaseEvents(def: ReportDef, period: string, opts: AnalyzeOptions): { time: number; title: string; ev: CalEvent | null }[] {
  const end = periodEndMs(period);
  if (end === null) return [];
  const now = opts.now.getTime();
  const inWindow = (t: number) => t >= end && t - end <= def.maxLagDays * 86400000 && t <= now;
  const out: { time: number; title: string; ev: CalEvent | null }[] = [];
  for (const e of opts.events) {
    if (e.country !== 'USD' || !def.ff.includes(e.title)) continue;
    const t = Date.parse(e.time);
    if (inWindow(t)) out.push({ time: t, title: e.title, ev: e });
  }
  if (def.bea) for (const s of opts.schedule ?? []) {
    const t = Date.parse(s.time);
    if (def.bea.test(s.title) && inWindow(t)) out.push({ time: t, title: s.title, ev: null });
  }
  return out.sort((a, b) => b.time - a.time);
}

export function nextRelease(def: ReportDef, opts: AnalyzeOptions): string | null {
  const now = opts.now.getTime();
  const times: number[] = [];
  for (const e of opts.events) if (e.country === 'USD' && def.ff.includes(e.title) && Date.parse(e.time) > now) times.push(Date.parse(e.time));
  if (def.bea) for (const s of opts.schedule ?? []) if (def.bea.test(s.title) && Date.parse(s.time) > now) times.push(Date.parse(s.time));
  return times.length ? new Date(Math.min(...times)).toISOString() : null;
}

function estimateName(title: string | undefined): string | null {
  if (!title) return null;
  if (/Advance/i.test(title)) return 'Advance estimate';
  if (/Prelim|Second/i.test(title)) return 'Second estimate';
  if (/Final|Third/i.test(title)) return 'Third estimate';
  return null;
}

export function analyzeReport(def: ReportDef, map: SeriesMap, opts: AnalyzeOptions): ReportCore | null {
  const head = def.components[0];
  const headXs = componentSeries(head, map, def.freq);
  if (!headXs.length) return null;
  const period = opts.period ?? headXs[headXs.length - 1].p;
  const isLatest = !opts.period;
  const window = def.freq === 'Q' ? 24 : 36;

  const rel = isLatest ? releaseEvents(def, period, opts) : [];
  const relTime = rel.length ? rel[0].time : null;
  const sameRelease = (e: CalEvent) => relTime !== null && Math.abs(Date.parse(e.time) - relTime) <= 3 * 3600000;
  const ffEvents = isLatest && relTime !== null ? opts.events.filter((e) => e.country === 'USD' && sameRelease(e)) : [];

  const comps: ComponentResult[] = [];
  let headScale: number | null = null;
  for (const d of def.components) {
    const xs = d.id === 'revision' ? [] : componentSeries(d, map, def.freq);
    const i = xs.findIndex((x) => x.p === period);
    const r: ComponentResult = {
      id: d.id, name: d.name, unit: d.unit, decimals: d.decimals, hawk: d.hawk, w: d.w, note: d.note,
      signed: d.calc === 'diff' || d.calc === 'mom' || d.calc === 'sumdiff' || (def.freq === 'Q' && d.unit === '%'),
      value: null, prev: null, avg3: null, avg12: null, ann: null, ann3: null, target: d.target ?? null,
      consensus: null, zTrend: null, zCons: null, s: null, revision: null,
    };
    if (i >= 0) {
      const x = xs[i].v;
      r.value = round(x, d.decimals + 2);
      r.prev = i > 0 && xs[i - 1].p === stepPeriod(period, -1) ? round(xs[i - 1].v, d.decimals + 2) : null;
      if (i >= 3) r.avg3 = round(mean([xs[i - 1].v, xs[i - 2].v, xs[i - 3].v]), d.decimals + 2);
      if (i >= 12) r.avg12 = round(mean(xs.slice(i - 12, i).map((p) => p.v)), d.decimals + 2);
      if (d.annualize && d.calc === 'mom') {
        r.ann = round((Math.pow(1 + x / 100, 12) - 1) * 100, 1);
        if (i >= 2) r.ann3 = round((Math.pow(1 + mean([x, xs[i - 1].v, xs[i - 2].v]) / 100, 12) - 1) * 100, 1);
      }
      const scale = surpriseScale(xs, i, window);
      if (d === head) headScale = scale;
      if (isNum(scale) && isNum(r.avg3)) r.zTrend = round((x - r.avg3) / scale, 2);
      if (d.ff && ffEvents.length && isNum(scale)) {
        const ev = ffEvents.find((e) => d.ff!.includes(e.title));
        const f = parseNum(ev?.forecast);
        if (f) {
          r.consensus = f.v;
          r.zCons = round((round(x, f.dp) - f.v) / scale, 2);
        }
      }
      const z = isNum(r.zCons) && isNum(r.zTrend) ? 0.65 * r.zCons + 0.35 * r.zTrend : isNum(r.zCons) ? r.zCons : r.zTrend;
      if (isNum(z) && d.hawk !== 0) r.s = round(clamp(z / 2, -1, 1) * d.hawk, 3);
    }
    comps.push(r);
  }

  // revisions to the headline's earlier values: from our stored previous vintage, else the calendar's "previous"
  if (isLatest) {
    const hx = headXs;
    const at = (xs: Pt[], p: string) => xs.find((x) => x.p === p)?.v;
    let rev: number | null = null, basis: ComponentResult['revisionBasis'];
    const months = def.id === 'jobs' ? 2 : 1;
    const beforeXs = opts.before ? componentSeries(head, opts.before, def.freq) : [];
    const beforeLatest = beforeXs.length ? beforeXs[beforeXs.length - 1].p : null;
    if (def.freq === 'M' && beforeLatest === stepPeriod(period, -1)) {
      let s = 0, ok = true;
      for (let k = 1; k <= months; k++) {
        const p = stepPeriod(period, -k), a = at(hx, p), b = at(beforeXs, p);
        if (!isNum(a) || !isNum(b)) { ok = false; break; }
        s += a - b;
      }
      if (ok) { rev = s; basis = 'vintage'; }
    } else if (def.freq === 'Q' && beforeLatest === period) {
      const a = at(hx, period), b = at(beforeXs, period);
      if (isNum(a) && isNum(b) && Math.abs(a - b) > 1e-9) { rev = a - b; basis = 'vintage'; }
    }
    if (rev === null) {
      const ev = ffEvents.find((e) => head.ff?.includes(e.title));
      const f = parseNum(ev?.previous);
      const p = def.freq === 'Q' ? period : stepPeriod(period, -1);
      const a = at(hx, p);
      const est = estimateName(rel[0]?.title);
      if (f && isNum(a) && (def.freq === 'M' || (est && est !== 'Advance estimate'))) { rev = round(a, f.dp) - f.v; basis = 'calendar'; }
    }
    const hr = comps[0];
    if (isNum(rev)) { hr.revision = round(rev, head.decimals + 1); hr.revisionBasis = basis; }
    const revComp = comps.find((x) => x.id === 'revision');
    if (revComp) {
      revComp.value = isNum(rev) ? round(rev, 0) : null;
      if (isNum(rev) && isNum(headScale)) {
        revComp.zTrend = round(rev / headScale, 2);
        revComp.s = round(clamp(revComp.zTrend / 2, -1, 1), 3);
      }
    }
  }

  // report score
  let num = 0, den = 0, tot = 0;
  for (let k = 0; k < def.components.length; k++) {
    const d = def.components[k], r = comps[k];
    if (d.hawk === 0 || d.w <= 0) continue;
    tot += d.w;
    if (!isNum(r.s)) continue;
    num += d.w * r.s; den += d.w;
  }
  const score = den > 0 ? round(clamp(-100 * num / den, -100, 100), 0) : 0;
  const stance = stanceOf(score);
  const goldRead = score >= LEAN ? 'Supportive for gold' : score <= -LEAN ? 'Headwind for gold' : 'Little net impact';
  const sigma = score <= -LEAN ? 1 : score >= LEAN ? -1 : 0;     // +1 = hawkish
  const expected = Object.fromEntries(CORE_KEYS.map((k) => [k, ((sigma * EXPECT[def.kind][k]) || 0) as -1 | 0 | 1])) as Record<CoreKey, -1 | 0 | 1>;

  const head0 = comps[0];
  const sig = `${period}|${isNum(head0.value) ? head0.value.toFixed(def.freq === 'Q' ? 1 : 3) : 'na'}`;

  // score history (vs each period's own trend, no consensus): how hot or cold successive reports have been
  let history: { p: string; score: number }[] = [];
  if (isLatest) {
    const ps = headXs.map((x) => x.p).filter((p) => p < period).slice(def.freq === 'Q' ? -7 : -11);
    history = ps.map((p) => ({ p, score: analyzeReport(def, map, { ...opts, period: p, before: null })?.score ?? 0 }));
    history.push({ p: period, score });
  }

  const estimate = def.freq === 'Q' ? estimateName(rel[0]?.title) : null;
  return {
    id: def.id, name: def.name, short: def.short, kind: def.kind, agency: def.agency,
    period, periodName: periodName(period), estimate,
    releasedAt: relTime !== null ? new Date(relTime).toISOString() : null,
    sig, score, stance, goldRead, coverage: tot ? round(den / tot, 2) : 0,
    headline: isLatest ? headlineText(def, comps, score, stance) : '',
    takeaways: isLatest ? takeaways(def, comps) : [],
    components: comps, expected, history,
    next: isLatest ? nextRelease(def, opts) : null,
  };
}

// ---------- text ----------

export function fmtVal(v: number | null | undefined, unit: string, dp: number, signed = false): string {
  if (!isNum(v)) return '—';
  if (Number(Math.abs(v).toFixed(dp)) === 0) v = 0;
  const sign = v > 0 && signed ? '+' : v < 0 ? '−' : '';
  return `${sign}${Math.abs(v).toFixed(dp)}${unit}`;
}

const show = (r: ComponentResult, v: number | null | undefined) => fmtVal(v, r.unit, r.decimals, r.signed);

function cmp(a: number, b: number, tol: number): string {
  return a > b + tol ? 'above' : a < b - tol ? 'below' : 'in line with';
}

function headlineText(def: ReportDef, comps: ComponentResult[], score: number, stance: Stance): string {
  const h = comps[0];
  const lean = stance === 'Balanced' ? 'balanced overall' : `${stance.toLowerCase()} overall`;
  const vs = isNum(h.value) && isNum(h.consensus) ? ` vs ${show(h, h.consensus)} expected` : '';
  return `${h.name} ${show(h, h.value)}${vs}; ${lean} (${score > 0 ? '+' : score < 0 ? '−' : ''}${Math.abs(score)}).`;
}

const tone = (r: ComponentResult) => (!isNum(r.s) || Math.abs(r.s) < 0.1 ? 'neutral' : r.s > 0 ? 'hawkish' : 'dovish');

function sentence(r: ComponentResult, freq: 'M' | 'Q' = 'M'): string | null {
  if (!isNum(r.value)) return null;
  const tol = Math.pow(10, -r.decimals) / 2;
  const parts: string[] = [];
  if (isNum(r.consensus)) parts.push(`${cmp(r.value, r.consensus, tol)} the ${show(r, r.consensus)} consensus`);
  if (isNum(r.avg3)) parts.push(`${cmp(r.value, r.avg3, tol)} its 3-${freq === 'Q' ? 'quarter' : 'month'} average of ${show(r, r.avg3)}`);
  const ann = isNum(r.ann) ? ` (${r.ann.toFixed(1)}% annualised)` : '';
  const t = tone(r);
  return `${r.name} ${show(r, r.value)}${ann}${parts.length ? `, ${parts.join(' and ')}` : ''}${t === 'neutral' ? '.' : `: ${t}.`}`;
}

function takeaways(def: ReportDef, comps: ComponentResult[]): string[] {
  const by = Object.fromEntries(comps.map((r) => [r.id, r])) as Record<string, ComponentResult>;
  const out: string[] = [];
  const first = sentence(comps[0], def.freq);
  if (first) out.push(first);

  if (def.id === 'jobs') {
    const nfp = by.nfp?.value, rev = by.revision?.value, hh = by.household?.value, cyc = by.cyclical?.value;
    const acyc = isNum(by.health?.value) && isNum(by.govt?.value) ? (by.health.value as number) + (by.govt.value as number) : null;
    if (isNum(rev) && Math.abs(rev) >= 20) out.push(`Earlier months were revised ${rev > 0 ? 'up' : 'down'} by a net ${Math.abs(rev).toFixed(0)}k${by.revision.revisionBasis === 'calendar' ? ' (prior month)' : ''}: ${rev > 0 ? 'hawkish' : 'dovish'}.`);
    if (isNum(nfp) && isNum(acyc) && isNum(cyc)) {
      if (nfp > 0 && acyc >= nfp * 0.7) out.push(`Hiring was narrow: health care and government added ${acyc.toFixed(0)}k of the ${nfp.toFixed(0)}k; cyclical sectors ${cyc >= 0 ? `added only ${cyc.toFixed(0)}k` : `lost ${Math.abs(cyc).toFixed(0)}k`}.`);
      else if (cyc < -15) out.push(`Cyclical sectors (manufacturing, construction, leisure, temp help) cut ${Math.abs(cyc).toFixed(0)}k jobs: an early-slowdown pattern.`);
      else if (cyc > 40) out.push(`Cyclical sectors added ${cyc.toFixed(0)}k: broad-based hiring.`);
    }
    if (isNum(nfp) && isNum(hh) && Math.sign(nfp) !== Math.sign(hh) && Math.abs(nfp - hh) >= 250) {
      out.push(`The household survey shows ${fmtVal(hh, 'k', 0, true)} against ${fmtVal(nfp, 'k', 0, true)} on payrolls: the two surveys disagree, so the headline deserves less weight.`);
    }
    const u = by.unrate;
    if (isNum(u.value) && isNum(u.prev)) out.push(`Unemployment ${u.value.toFixed(1)}% (${u.value > u.prev + 0.05 ? `up from ${u.prev.toFixed(1)}%` : u.value < u.prev - 0.05 ? `down from ${u.prev.toFixed(1)}%` : 'unchanged'})${isNum(by.u6.value) ? `; U-6 ${by.u6.value.toFixed(1)}%` : ''}${isNum(by.epop.value) ? `; prime-age employment rate ${by.epop.value.toFixed(1)}%` : ''}.`);
    const w = by.ahe;
    if (isNum(w.value)) {
      const y = by.aheYoy?.value;
      const pace = isNum(w.ann3) ? w.ann3 : w.ann;
      const verdict = !isNum(pace) ? '' : pace > 4 ? ': faster than the ~3.5% consistent with 2% inflation' : pace < 3 ? ': below the ~3.5% consistent with 2% inflation' : ': near the ~3.5% consistent with 2% inflation';
      out.push(`Hourly earnings ${fmtVal(w.value, '%', 2, true)} m/m${isNum(y) ? `, ${y.toFixed(1)}% y/y` : ''}${isNum(w.ann3) ? `; ${w.ann3.toFixed(1)}% annualised over 3 months` : ''}${verdict}.`);
    }
    const hrs = by.hours;
    if (isNum(hrs.value) && isNum(hrs.avg3) && Math.abs(hrs.value - hrs.avg3) >= 0.1) out.push(`Weekly hours ${hrs.value.toFixed(1)} (${hrs.value > hrs.avg3 ? 'up' : 'down'} vs ${hrs.avg3.toFixed(1)}): ${hrs.value > hrs.avg3 ? 'more work per employee, a sign of firm demand' : 'employers trimming hours, which often precedes job cuts'}.`);
  } else if (def.id === 'cpi' || def.id === 'pce') {
    const core = by.core;
    if (isNum(core.ann3)) out.push(`Over the past 3 months ${core.name.charAt(0).toLowerCase()}${core.name.slice(1)} rose at a ${core.ann3.toFixed(1)}% annualised pace (${core.ann3 > 3 ? 'well above' : core.ann3 > 2.4 ? 'above' : core.ann3 < 1.6 ? 'below' : 'close to'} the 2% target).`);
    const sc = by.supercore, sh = by.shelter;
    if (isNum(sc?.value) && def.id === 'cpi' && isNum(sh?.value)) out.push(`Supercore services ${fmtVal(sc.value, '%', 2, true)} and shelter ${fmtVal(sh.value, '%', 2, true)}: ${sc.value > sh.value ? 'services outside housing are driving the print, the part the Fed finds stickiest' : 'housing is doing more of the work; it lags market rents, so it should cool with time'}.`);
    else if (isNum(sc?.value) && def.id === 'pce') out.push(sentence(sc)!);
    const cg = by.coreGoods;
    if (isNum(cg?.value) && cg.value >= 0.2) out.push(`Core goods prices rose ${cg.value.toFixed(2)}%: tariff or supply pass-through is showing up.`);
    if (isNum(cg?.value) && cg.value <= -0.1) out.push(`Core goods prices fell ${Math.abs(cg.value).toFixed(2)}%: goods disinflation is still helping.`);
    if (def.id === 'pce') {
      const rs = by.realSpending, ri = by.realDispInc, sv = by.saving;
      if (isNum(rs?.value)) out.push(`Real spending ${fmtVal(rs.value, '%', 1, true)}${isNum(ri?.value) ? ` with real disposable income ${fmtVal(ri.value, '%', 1, true)}` : ''}${isNum(sv?.value) ? `; saving rate ${sv.value.toFixed(1)}%${isNum(sv.prev) ? ` (${sv.value > sv.prev ? 'up' : sv.value < sv.prev ? 'down' : 'unchanged'} from ${sv.prev.toFixed(1)}%)` : ''}` : ''}.`);
    }
  } else if (def.id === 'jolts') {
    const vu = by.vu, q = by.quitsRate, l = by.layoffs;
    if (isNum(vu.value)) out.push(`${vu.value.toFixed(2)} openings per unemployed person: ${vu.value > 1.2 ? 'a tight labour market' : vu.value >= 0.9 ? 'roughly balanced' : 'more job seekers than openings'}.`);
    if (isNum(q.value)) out.push(`Quits rate ${q.value.toFixed(1)}% (${q.value >= 2.4 ? 'at or above' : 'below'} the pre-2020 norm of about 2.3–2.4%): ${q.value >= 2.4 ? 'workers still confident, wage pressure persists' : 'less job-hopping, so wage growth should keep easing'}.`);
    if (isNum(l.value) && isNum(l.avg3) && Math.abs(l.value - l.avg3) >= 0.1) out.push(`Layoffs ${l.value.toFixed(2)}m vs a 3-month average of ${l.avg3.toFixed(2)}m: ${l.value > l.avg3 ? 'rising, dovish' : 'falling, hawkish'}.`);
  } else if (def.id === 'gdp') {
    const g = by.gdp, cons = by.consumer, bus = by.business;
    if (isNum(g.revision)) out.push(`Revised ${g.revision > 0 ? 'up' : 'down'} by ${Math.abs(g.revision).toFixed(1)} points from the previous estimate.`);
    if (isNum(g.value) && isNum(cons.value)) {
      const strongCore = cons.value >= 2 && (!isNum(bus.value) || bus.value >= 2);
      out.push(`Consumer spending ${fmtVal(cons.value, '%', 1, true)}${isNum(bus.value) ? `, business investment ${fmtVal(bus.value, '%', 1, true)}` : ''}: ${strongCore ? 'underlying demand is solid' : g.value > cons.value + 1 ? 'the headline is flattered by trade, inventories or government' : 'underlying demand is soft'}.`);
    }
    const pr = by.prices;
    if (isNum(pr?.value)) out.push(`GDP prices ${pr.value.toFixed(1)}% annualised${isNum(by.pcePrices?.value) ? `, consumer prices ${(by.pcePrices.value as number).toFixed(1)}%` : ''}.`);
  } else if (def.id === 'ppi') {
    const sv = by.services, gd = by.goods;
    if (isNum(sv?.value) && isNum(gd?.value)) out.push(`Services ${fmtVal(sv.value, '%', 2, true)}, goods ${fmtVal(gd.value, '%', 2, true)}: ${Math.abs(sv.value) >= Math.abs(gd.value) ? 'services margins drive the print; several feed directly into PCE' : 'goods prices drive the print'}.`);
  }

  // the strongest remaining scored components
  const used = new Set(['nfp', 'revision', 'unrate', 'ahe', 'aheYoy', 'core', 'supercore', 'shelter', 'coreGoods', 'vu', 'quitsRate', 'layoffs', 'gdp', 'consumer', 'business', 'prices', 'pcePrices', 'realSpending', 'realDispInc', 'saving', 'services', 'goods', 'hours', comps[0].id]);
  const rest = comps.filter((r) => !used.has(r.id) && r.hawk !== 0 && isNum(r.s) && Math.abs(r.s) >= 0.35)
    .sort((a, b) => Math.abs(b.w * (b.s as number)) - Math.abs(a.w * (a.s as number))).slice(0, 2);
  for (const r of rest) { const s = sentence(r, def.freq); if (s) out.push(s); }
  return out.slice(0, 7);
}
