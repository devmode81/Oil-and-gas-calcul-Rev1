// Builds the web app and publishes it to storage. The permanent page (shell/index.html) loads whatever
// app/manifest.json points to, so a UI update never changes the link.
//   SUPABASE_ACCESS_TOKEN=... node scripts/publish-app.mjs
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ensureBucket, serviceKey, storage, BUCKET } from './lib.mjs';

const root = new URL('../', import.meta.url);
execSync('npx tsc --noEmit -p tsconfig.json && npx vite build', { cwd: root, stdio: 'inherit' });

const js = readFileSync(new URL('dist/app.js', root));
const css = readFileSync(new URL('dist/app.css', root));
const v = createHash('sha256').update(js).update(css).digest('hex').slice(0, 12);
const key = await serviceKey();
await ensureBucket(key);

const put = (path, body, type, maxAge) => storage(key, `object/${BUCKET}/${path}`, {
  method: 'POST', body,
  headers: { 'Content-Type': type, 'x-upsert': 'true', 'cache-control': `max-age=${maxAge}` },
});
await put(`app/${v}/app.js`, js, 'text/javascript; charset=utf-8', 31536000);
await put(`app/${v}/app.css`, css, 'text/css; charset=utf-8', 31536000);
const manifest = { v, js: `app/${v}/app.js`, css: `app/${v}/app.css`, at: new Date().toISOString() };
await put('app/manifest.json', JSON.stringify(manifest), 'application/json', 30);
console.log('published app version', v);
