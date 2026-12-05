// Fails if the audit console contains anything that could write, trigger a refresh, or reach a non-public endpoint,
// or if the app itself ever imports the audit code. Run before every start: `node audit/check-readonly.mjs`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'dist' || f === 'node_modules' ? [] : walk(p)) : [p]; });
const self = fileURLToPath(import.meta.url);
const auditFiles = walk(here).filter((p) => /\.(ts|tsx|mjs|js|html)$/.test(p) && p !== self);

const FORBIDDEN = [
  [/method\s*:\s*['"`](POST|PUT|PATCH|DELETE)/i, 'a write HTTP method'],
  [/functions\/v1/, 'the Edge Function URL'],
  [/gold-refresh/, 'the refresh function'],
  [/\.invoke\(|gold\.invoke/, 'a refresh invocation'],
  [/rest\/v1|\/database\/query|api\.supabase\.com/, 'the database or management API'],
  [/storage\/v1\/object\/(?!public\/)/, 'a non-public storage path'],
  [/localStorage\.setItem|sessionStorage\.setItem|document\.cookie\s*=/, 'saving browser state'],
  [/sendBeacon|new WebSocket|XMLHttpRequest|EventSource/, 'another network channel'],
  [/SUPABASE_ACCESS_TOKEN|GOLD_REFRESH_KEY|service_role|x-gold-key|Authorization['"]?\s*:/, 'a credential or auth header'],
  [/from ['"](\.\.\/)+src\/data/, 'the app\'s polling data layer'],
];
// The redaction patterns themselves name secret-shaped keys on purpose.
const ALLOW = { 'src/redact.ts': ['a credential or auth header'] };

const problems = [];
for (const f of auditFiles) {
  const rel = relative(here, f).replaceAll('\\', '/');
  const text = readFileSync(f, 'utf8');
  for (const [re, what] of FORBIDDEN) {
    if ((ALLOW[rel] ?? []).includes(what)) continue;
    if (re.test(text)) problems.push(`${rel}: contains ${what} (${re})`);
  }
  for (const m of text.matchAll(/fetch\(([^,)]+)/g)) {
    if (!/url|DATA_BASE/.test(m[1])) problems.push(`${rel}: fetch(${m[1]}) is not the public data base URL`);
  }
}
// the app and engine must never import the audit console
for (const f of [...walk(join(root, 'src')), ...walk(join(root, 'shared'))]) {
  if (/from ['"][^'"]*audit\//.test(readFileSync(f, 'utf8'))) problems.push(`${relative(root, f)}: imports the audit console`);
}
const inv = readFileSync(join(here, 'inventory.mjs'), 'utf8');
if (!/DATA_BASE = 'https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/gold-dashboard\/'/.test(inv)) problems.push('inventory.mjs: DATA_BASE is not the public bucket');

if (problems.length) { console.error('Audit console read-only check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`Audit console read-only check passed (${auditFiles.length} files scanned; app and engine do not import it).`);
