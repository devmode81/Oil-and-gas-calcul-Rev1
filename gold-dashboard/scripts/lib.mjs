// Small helpers for the Supabase Management API. Needs SUPABASE_ACCESS_TOKEN (a personal access token).
import { readFileSync } from 'node:fs';

export const REF = process.env.SUPABASE_PROJECT_REF || 'ctcqnsyjowxlbegpctkm';
export const SB_URL = `https://${REF}.supabase.co`;
export const BUCKET = 'gold-dashboard';
export const FUNCTION = 'gold-refresh';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || 'x';

export async function api(path, init = {}) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}

export const query = (sql) => api('/database/query', { method: 'POST', body: JSON.stringify({ query: sql }) });
export const sqlFile = (url) => query(readFileSync(url, 'utf8'));

export async function serviceKey() {
  const keys = await api('/api-keys?reveal=true');
  const k = keys.find((x) => x.name === 'service_role') ?? keys.find((x) => x.type === 'secret');
  if (!k?.api_key) throw new Error('no service key available');
  return k.api_key;
}

export async function storage(key, path, init = {}) {
  const r = await fetch(`${SB_URL}/storage/v1/${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, apikey: key, ...(init.headers ?? {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(`storage ${path}: ${r.status} ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}

export async function ensureBucket(key) {
  const buckets = await storage(key, 'bucket');
  if (!buckets.some((b) => b.id === BUCKET)) {
    await storage(key, 'bucket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 10 * 1024 * 1024 }) });
  }
}

export const sqlLiteral = (s) => `'${String(s).replace(/'/g, "''")}'`;
