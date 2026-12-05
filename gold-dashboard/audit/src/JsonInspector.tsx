// Collapsible JSON tree with path lookup and search. Display only: it reads the loaded objects and never changes them.
import { useMemo, useState } from 'react';

const PAGE = 100;

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return `array(${v.length})`;
  if (typeof v === 'object') return `object(${Object.keys(v as object).length})`;
  return typeof v;
}

function Leaf({ v }: { v: unknown }) {
  if (v === null) return <span className="j-null">null</span>;
  if (typeof v === 'string') return <span className="j-str">"{v.length > 240 ? v.slice(0, 240) + '…' : v}"</span>;
  if (typeof v === 'number') return <span className="j-num">{String(v)}</span>;
  if (typeof v === 'boolean') return <span className="j-bool">{String(v)}</span>;
  return <span>{String(v)}</span>;
}

const copy = (s: string) => { void navigator.clipboard?.writeText(s); };

function Node({ name, value, path, depth, open: open0 }: { name: string; value: unknown; path: string; depth: number; open?: boolean }) {
  const [open, setOpen] = useState(open0 ?? depth < 1);
  const [shown, setShown] = useState(PAGE);
  const isObj = value !== null && typeof value === 'object';
  if (!isObj) {
    return (
      <div className="j-row" style={{ paddingLeft: depth * 14 }}>
        <span className="j-key" title={path} onClick={() => copy(path)}>{name}</span>: <Leaf v={value} />
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((x, i) => [String(i), x] as const) : Object.entries(value as Record<string, unknown>);
  return (
    <div>
      <div className="j-row" style={{ paddingLeft: depth * 14 }}>
        <button className="j-tog" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '▾' : '▸'}</button>
        <span className="j-key" title={`${path} (click to copy the path)`} onClick={() => copy(path)}>{name}</span> <span className="j-type">{typeOf(value)}</span>
      </div>
      {open && (
        <>
          {entries.slice(0, shown).map(([k, v]) => (
            <Node key={k} name={Array.isArray(value) ? `[${k}]` : k} value={v} path={Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`} depth={depth + 1} />
          ))}
          {entries.length > shown && (
            <div style={{ paddingLeft: (depth + 1) * 14 }}>
              <button className="btn-sm" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, entries.length - shown)} more of {entries.length - shown}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Resolve a path such as live.gold.horizons.short.groups[0].members against the loaded files. */
export function resolvePath(root: Record<string, unknown>, path: string): { found: boolean; value: unknown } {
  const parts = path.trim().replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur: unknown = root;
  for (const p of parts) {
    if (cur !== null && typeof cur === 'object' && p in (cur as Record<string, unknown>)) cur = (cur as Record<string, unknown>)[p];
    else return { found: false, value: undefined };
  }
  return { found: true, value: cur };
}

/** Every path whose key or scalar value contains the query (first 300). */
function search(root: Record<string, unknown>, q: string): { path: string; value: unknown }[] {
  const out: { path: string; value: unknown }[] = [];
  const needle = q.toLowerCase();
  const walk = (v: unknown, path: string, key: string) => {
    if (out.length >= 300) return;
    const hitKey = key.toLowerCase().includes(needle);
    if (v === null || typeof v !== 'object') {
      if (hitKey || String(v).toLowerCase().includes(needle)) out.push({ path, value: v });
      return;
    }
    if (hitKey) out.push({ path, value: v });
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, ''));
    else for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, path ? `${path}.${k}` : k, k);
  };
  walk(root, '', '');
  return out;
}

export function JsonInspector({ data }: { data: Record<string, unknown> }) {
  const [q, setQ] = useState('');
  const [path, setPath] = useState('');
  const results = useMemo(() => (q.trim().length >= 2 ? search(data, q.trim()) : []), [data, q]);
  const resolved = path.trim() ? resolvePath(data, path) : null;
  const download = (id: string) => {
    const blob = new Blob([JSON.stringify(data[id], null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="stack">
      <div className="box">
        <div className="row wr">
          <label className="field">Go to path <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="live.gold.horizons.short.confParts" spellCheck={false} /></label>
          <label className="field">Search keys and values <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. effWeight, real10, Bearish" spellCheck={false} /></label>
        </div>
        <p className="hint">Click any key to copy its full path. Downloads are saved by your browser from the copy already loaded here.</p>
        <div className="row wr">{Object.keys(data).map((id) => <button key={id} className="btn-sm" onClick={() => download(id)}>Download {id}.json</button>)}</div>
      </div>
      {resolved && (
        <div className="box">
          <h3>{path}</h3>
          {resolved.found ? <Node name={path.split('.').pop() ?? path} value={resolved.value} path={path} depth={0} open /> : <p className="hint">No such path in the loaded files.</p>}
        </div>
      )}
      {q.trim().length >= 2 && (
        <div className="box">
          <h3>{results.length >= 300 ? 'First 300 matches' : `${results.length} matches`}</h3>
          <div className="mono small">
            {results.map((r) => (
              <div key={r.path} className="j-row">
                <span className="j-key" onClick={() => setPath(r.path)} title="Open this path">{r.path}</span>
                {r.value === null || typeof r.value !== 'object' ? <> = <Leaf v={r.value} /></> : <span className="j-type"> {typeOf(r.value)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="box mono small">
        {Object.entries(data).map(([id, v]) => <Node key={id} name={id} value={v} path={id} depth={0} open={false} />)}
      </div>
    </div>
  );
}
