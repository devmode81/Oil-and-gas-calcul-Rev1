// Idempotent backend deploy: schema + schedules, shared key, storage bucket and the refresh function.
//   SUPABASE_ACCESS_TOKEN=... node scripts/deploy.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { api, ensureBucket, FUNCTION, query, REF, SB_URL, serviceKey, sqlFile, sqlLiteral } from './lib.mjs';

const root = new URL('../', import.meta.url);

console.log('1/4 database schema and schedules');
await sqlFile(new URL('supabase/sql/setup.sql', root));

console.log('2/4 shared key');
const existing = await query(`select value from gold.settings where key = 'key'`);
const key = existing[0]?.value ?? randomBytes(24).toString('hex');
await api('/secrets', { method: 'POST', body: JSON.stringify([{ name: 'GOLD_REFRESH_KEY', value: key }]) });
await query(`insert into gold.settings (key, value) values ('key', ${sqlLiteral(key)}), ('url', ${sqlLiteral(`${SB_URL}/functions/v1/${FUNCTION}`)})
             on conflict (key) do update set value = excluded.value`);

console.log('3/4 storage bucket');
await ensureBucket(await serviceKey());

console.log('4/4 refresh function');
const entry = `supabase/functions/${FUNCTION}/index.ts`;
const form = new FormData();
form.append('metadata', new Blob([JSON.stringify({ entrypoint_path: entry, name: FUNCTION, verify_jwt: false })], { type: 'application/json' }));
const files = [entry, ...readdirSync(new URL('shared/', root)).filter((f) => f.endsWith('.ts')).map((f) => `shared/${f}`)];
for (const f of files) form.append('file', new Blob([readFileSync(new URL(f, root))], { type: 'application/typescript' }), f);
const res = await api(`/functions/deploy?slug=${FUNCTION}`, { method: 'POST', body: form });
console.log(`deployed ${res.slug} v${res.version} (${res.status}) to project ${REF}`);
