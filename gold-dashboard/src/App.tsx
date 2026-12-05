import { useEffect, useRef } from 'react';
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

/** The mark: a gold bar seen from above, with a light edge. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6e2ac" /><stop offset="0.55" stopColor="#d9b36c" /><stop offset="1" stopColor="#8f6a2b" /></linearGradient>
        <linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff6dc" /><stop offset="1" stopColor="#e7c785" /></linearGradient>
      </defs>
      <path d="M2.5 18.5 6.6 6.2c.2-.7.8-1.2 1.6-1.2h7.6c.8 0 1.4.5 1.6 1.2l4.1 12.3c.3 1-.4 2-1.5 2h-16c-1.1 0-1.8-1-1.4-2Z" fill="url(#gm)" />
      <path d="M8.4 7.4h7.2l2.2 6.6H6.2Z" fill="url(#gt)" opacity="0.55" />
    </svg>
  );
}

function Header({ route }: { route: string }) {
  const { live, error } = useData();
  useTick(15_000);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { nav.current?.querySelector('a.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [route]);
  const g = live?.indicators.gold;
  const fresh = !!live && Date.now() - Date.parse(live.generatedAt) < 10 * 60_000;
  return (
    <header className="top">
      <div className="top-in">
        <a className="brand" href="#/command" aria-label="Gold Intelligence, Command Centre"><Mark /><b>Gold</b><span>Intelligence</span></a>
        <nav className="nav" aria-label="Sections" ref={nav}>
          {PAGES.map((p) => <a key={p.id} href={`#/${p.id}`} className={route === p.id ? 'on' : ''} aria-current={route === p.id ? 'page' : undefined}>{p.label}</a>)}
        </nav>
        <div className="status">
          {g && (
            <span className="ticker">
              <span className="sym">XAU</span>
              <b className="num">{fmt(g.value, 2)}</b>
              <Delta v={g.d1} text={fmtSigned(g.d1, 2, '%')} semantic />
            </span>
          )}
          <span className="row small muted upd" title={error ?? ''} style={{ gap: 8 }}>
            <span className={`dot ${error ? 'warn' : fresh && live?.marketOpen ? 'live' : fresh ? 'ok' : ''}`} />
            {live ? (live.marketOpen ? `Live · ${ago(live.generatedAt)}` : `Market closed · updated ${ago(live.generatedAt)}`) : 'Connecting…'}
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
      <main>{live ? <page.C /> : <div className="loading"><div><i />Loading the latest readings…</div></div>}</main>
      <footer className="foot">
        <span className="fb"><Mark size={16} />Refreshes on its own. Fundamental bias, technical momentum and event risk are assessed separately.</span>
        <span>Analysis only, not investment advice · Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></span>
      </footer>
    </>
  );
}

export function App() {
  return <DataProvider><Body /></DataProvider>;
}
