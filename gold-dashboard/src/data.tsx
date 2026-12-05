import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DATA_BASE, POLL } from './config';
import type { ChartsBundle, DailyBundle, HistoryBundle, LiveBundle, MacroBundle } from '../shared/types.ts';

export interface Bundles {
  live: LiveBundle | null;
  charts: ChartsBundle | null;
  daily: DailyBundle | null;
  macro: MacroBundle | null;
  history: HistoryBundle | null;
  error: string | null;
  lastFetch: number;
}

const Ctx = createContext<Bundles>({ live: null, charts: null, daily: null, macro: null, history: null, error: null, lastFetch: 0 });
export const useData = () => useContext(Ctx);

async function getJson<T>(name: string, every: number): Promise<T> {
  const bucket = Math.floor(Date.now() / Math.min(every, 60_000));
  const r = await fetch(`${DATA_BASE}${name}.json?t=${bucket}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json() as Promise<T>;
}

type Key = 'live' | 'charts' | 'daily' | 'macro' | 'history';

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Bundles>({ live: null, charts: null, daily: null, macro: null, history: null, error: null, lastFetch: 0 });
  const stamps = useRef<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    const timers: number[] = [];
    const load = async (key: Key) => {
      try {
        const v = await getJson<{ generatedAt: string }>(key, POLL[key]);
        if (!alive) return;
        if (stamps.current[key] === v.generatedAt) { setState((s) => ({ ...s, error: null, lastFetch: Date.now() })); return; }
        stamps.current[key] = v.generatedAt;
        setState((s) => ({ ...s, [key]: v, error: null, lastFetch: Date.now() }));
      } catch (e) {
        if (alive) setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) }));
      }
    };
    (Object.keys(POLL) as Key[]).forEach((k, i) => {
      window.setTimeout(() => load(k), i * 150);
      timers.push(window.setInterval(() => { if (document.visibilityState === 'visible') load(k); }, POLL[k]));
    });
    const onVis = () => { if (document.visibilityState === 'visible') { load('live'); load('charts'); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; timers.forEach(clearInterval); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

/** Re-render every `ms` so relative times stay current. */
export function useTick(ms = 15_000) {
  const [, set] = useState(0);
  useEffect(() => { const t = window.setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Tiny hash router so the permanent link can deep-link to pages. */
export function useRoute(): string {
  const [r, setR] = useState(() => location.hash.replace(/^#\/?/, '') || 'command');
  useEffect(() => {
    const f = () => { setR(location.hash.replace(/^#\/?/, '') || 'command'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}

/** Persisted UI choice (metal, horizon...). */
export function usePref<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem(`gi.${key}`) as T) || initial);
  return [v, (x: T) => { setV(x); try { localStorage.setItem(`gi.${key}`, x); } catch { /* private mode */ } }];
}
