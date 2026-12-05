import { DataProvider, useData, useRoute, useTick } from './data';
import { ago, fmt, fmtSigned } from './format';
import { Delta } from './components/ui';
import { CommandCentre } from './pages/Command';
import { Macro } from './pages/Macro';
import { Releases } from './pages/Releases';
import { Calendar } from './pages/Calendar';
import { Global } from './pages/Global';
import { Metals } from './pages/Metals';
import { Engine } from './pages/Engine';
import { History } from './pages/History';

const PAGES = [
  { id: 'command', label: 'Command Centre', C: CommandCentre },
  { id: 'macro', label: 'Macro', C: Macro },
  { id: 'releases', label: 'Releases', C: Releases },
  { id: 'calendar', label: 'Calendar', C: Calendar },
  { id: 'global', label: 'Global', C: Global },
  { id: 'metals', label: 'Gold & Silver', C: Metals },
  { id: 'engine', label: 'Engine', C: Engine },
  { id: 'history', label: 'History', C: History },
];

function Header({ route }: { route: string }) {
  const { live, error } = useData();
  useTick(15_000);
  const g = live?.indicators.gold;
  const fresh = live && Date.now() - Date.parse(live.generatedAt) < 10 * 60_000;
  return (
    <header className="top">
      <div className="top-in">
        <div className="brand"><span className="brand-mark" aria-hidden />Gold Intelligence</div>
        <nav className="nav" aria-label="Sections">
          {PAGES.map((p) => <a key={p.id} href={`#/${p.id}`} className={route === p.id ? 'on' : ''}>{p.label}</a>)}
        </nav>
        <div className="status">
          {g && (
            <span className="ticker">
              <span className="muted small">XAU</span>
              <b className="num">{fmt(g.value, 2)}</b>
              <Delta v={g.d1} text={fmtSigned(g.d1, 2, '%')} semantic />
            </span>
          )}
          <span className="row small muted upd" title={error ?? ''}>
            <span className={`dot ${error ? 'warn' : fresh ? 'live' : ''}`} />
            {live ? (live.marketOpen ? `Updated ${ago(live.generatedAt)}` : `Market closed · ${ago(live.generatedAt)}`) : 'Connecting…'}
          </span>
        </div>
      </div>
    </header>
  );
}

function Body() {
  const route = useRoute();
  const { live } = useData();
  const page = PAGES.find((p) => p.id === route.split('/')[0]) ?? PAGES[0];
  return (
    <>
      <Header route={page.id} />
      <main>{live ? <page.C /> : <div className="loading">Loading the latest readings…</div>}</main>
      <footer className="foot">
        <span>Refreshes automatically. Fundamental bias, technical momentum and event risk are assessed separately.</span>
        <span>Analysis only, not investment advice · Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></span>
      </footer>
    </>
  );
}

export function App() {
  return <DataProvider><Body /></DataProvider>;
}
