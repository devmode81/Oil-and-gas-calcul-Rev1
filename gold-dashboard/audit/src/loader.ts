// Read-only loader for the audit console. Plain GETs of the same public files any visitor downloads;
// no credentials, no polling, no refresh trigger. Runs only when the console opens or "Re-read files" is pressed.
import { DATA_BASE, FILES } from '../inventory.mjs';
import { redact } from './redact';

export interface FileMeta {
  id: string;
  url: string;
  ok: boolean;
  status: number | null;
  error: string | null;
  fetchedAt: string;        // when this browser read it
  ms: number;               // how long the read took
  bytes: number | null;     // decoded size
  lastModified: string | null;  // storage object timestamp (HTTP Last-Modified)
  etag: string | null;
  generatedAt: string | null;   // timestamp inside the file
  redactions: string[];     // paths masked by the defensive redaction pass (expected: none)
}

export interface Loaded { data: Record<string, unknown>; meta: Record<string, FileMeta>; at: string }

export async function loadAll(): Promise<Loaded> {
  const data: Record<string, unknown> = {};
  const meta: Record<string, FileMeta> = {};
  await Promise.all(FILES.map(async (f) => {
    const url = DATA_BASE + f.path;
    const t0 = performance.now();
    const m: FileMeta = { id: f.id, url, ok: false, status: null, error: null, fetchedAt: new Date().toISOString(), ms: 0, bytes: null, lastModified: null, etag: null, generatedAt: null, redactions: [] };
    try {
      const r = await fetch(url, { method: 'GET', cache: 'no-store', credentials: 'omit', mode: 'cors' });
      m.status = r.status;
      m.lastModified = r.headers.get('last-modified');
      m.etag = r.headers.get('etag');
      const text = await r.text();
      m.bytes = new TextEncoder().encode(text).length;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { value, paths } = redact(JSON.parse(text));
      data[f.id] = value;
      m.redactions = paths;
      const g = (value as { generatedAt?: unknown }).generatedAt;
      m.generatedAt = typeof g === 'string' ? g : null;
      m.ok = true;
    } catch (e) {
      m.error = e instanceof Error ? e.message : String(e);
    }
    m.ms = Math.round(performance.now() - t0);
    meta[f.id] = m;
  }));
  return { data, meta, at: new Date().toISOString() };
}
