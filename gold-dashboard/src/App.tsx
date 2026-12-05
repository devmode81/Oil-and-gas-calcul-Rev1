import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DataProvider, useData, useRoute, useTick } from './data';
import { ago, fmt, fmtSigned } from './format';
import { Delta, Num } from './components/ui';
import { SourceStatus } from './components/widgets';
import { ThemeProvider, useTheme } from './theme';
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

/** Tab bar with an indicator that slides to the active tab (and keeps it in view on narrow screens). */
function Nav({ route }: { route: string }) {
  const ref = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = ref.current?.querySelector<HTMLAnchorElement>('a.on');
      if (a) setInd({ x: a.offsetLeft, w: a.offsetWidth });
    };
    place();
    ref.current?.querySelector('a.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    window.addEventListener('resize', place);
    document.fonts?.ready.then(place);
    return () => window.removeEventListener('resize', place);
  }, [route]);
  return (
    <nav className="nav" aria-label="Sections" ref={ref}>
      {ind && <span className="nav-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden />}
      {PAGES.map((p) => (
        <a key={p.id} href={`#/${p.id}`} className={route === p.id ? 'on' : ''} aria-current={route === p.id ? 'page' : undefined}>{p.label}</a>
      ))}
    </nav>
  );
}

function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  const light = theme === 'light';
  return (
    <button className="icon-btn" onClick={toggle} aria-label={light ? 'Switch to dark theme' : 'Switch to light theme'} title={light ? 'Dark theme' : 'Light theme'}>
      {light ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      )}
    </button>
  );
}

function Header({ route }: { route: string }) {
  const { live, error } = useData();
  useTick(15_000);
  const g = live?.indicators.gold;
  const fresh = !!live && Date.now() - Date.parse(live.generatedAt) < 10 * 60_000;
  return (
    <header className="top">
      <div className="top-in">
        <a className="brand" href="#/command" aria-label="Gold Intelligence, Command Centre">
          <span className="brand-mark" aria-hidden>Au</span>
          <span className="brand-name">Gold Intelligence</span>
        </a>
        <Nav route={route} />
        <div className="status">
          {g && (
            <span className="ticker">
              <span className="sym">XAU</span>
              <Num className="tk-val" value={g.value} format={(v) => fmt(v, 2)} />
              <Delta v={g.d1} text={fmtSigned(g.d1, 2, '%')} semantic />
            </span>
          )}
          <span className="upd" title={error ?? ''}>
            <span className={`dot ${error ? 'warn' : fresh && live?.marketOpen ? 'live' : fresh ? 'ok' : ''}`} />
            {live ? (live.marketOpen ? `Live · ${ago(live.generatedAt)}` : `Closed · ${ago(live.generatedAt)}`) : 'Connecting…'}
          </span>
          <ThemeSwitch />
        </div>
      </div>
    </header>
  );
}

/** Placeholder shapes in the layout's own proportions while the first readings load. */
function Skeleton() {
  return (
    <div className="skel" aria-busy="true" aria-label="Loading the latest readings">
      <div className="grid">
        <div className="c5 sk" style={{ height: 420 }} />
        <div className="c4 sk" style={{ height: 420 }} />
        <div className="c3 stack"><div className="sk" style={{ height: 200 }} /><div className="sk" style={{ height: 206 }} /></div>
      </div>
      <div className="sk" style={{ height: 120, marginTop: 16 }} />
    </div>
  );
}

function Body() {
  const route = useRoute();
  const { live } = useData();
  const page = PAGES.find((p) => p.id === route.split('/')[0]) ?? PAGES[0];
  // the top-of-page wash follows gold's short-term fundamental outlook
  const outlook = live?.gold.horizons.short.bias;
  useEffect(() => {
    if (outlook) document.documentElement.dataset.outlook = outlook;
  }, [outlook]);
  return (
    <>
      <div className="aura" aria-hidden />
      <Header route={page.id} />
      <main>{live ? <div className="page" key={page.id}><page.C /></div> : <Skeleton />}</main>
      <footer className="foot">
        <span>Refreshes automatically. Fundamental bias, technical momentum and event risk are assessed separately.</span>
        <SourceStatus />
        <span>Analysis only, not investment advice · Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></span>
      </footer>
    </>
  );
}

export function App() {
  return <ThemeProvider><DataProvider><Body /></DataProvider></ThemeProvider>;
}
