// Publishes the permanent page (shell/) to Cloudflare Pages: https://gold-intelligence-8f6.pages.dev
//   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/deploy-cloudflare.mjs
// The token needs Account → Cloudflare Pages → Edit. The page never needs redeploying for UI or data changes:
// it loads the current app build and data from storage.
//
// The page is served by a Pages worker (_worker.js) with the HTML inlined, so the deploy is a single API call
// authenticated with the account token. (The usual asset-upload route needs a separate short-lived upload token.)
import { readFileSync } from 'node:fs';

const PROJECT = process.env.CF_PAGES_PROJECT ?? 'gold-intelligence';
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? 'x';
if (!ACCOUNT) throw new Error('Set CLOUDFLARE_ACCOUNT_ID');

const base = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects`;
const auth = { Authorization: `Bearer ${TOKEN}` };

// create the project on first run
const got = await (await fetch(`${base}/${PROJECT}`, { headers: auth })).json();
if (!got.success) {
  const made = await (await fetch(base, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: PROJECT, production_branch: 'main' }),
  })).json();
  if (!made.success) throw new Error(`Could not create Pages project: ${JSON.stringify(made.errors)}`);
}

const html = readFileSync(new URL('../shell/index.html', import.meta.url), 'utf8');
const worker = `const HTML = ${JSON.stringify(html)};
export default { async fetch() {
  return new Response(HTML, { headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  } });
} };
`;
const form = new FormData();
form.set('manifest', '{}');
form.set('branch', 'main');
form.set('_worker.js', new Blob([worker], { type: 'application/javascript+module' }), '_worker.js');
const dep = await (await fetch(`${base}/${PROJECT}/deployments`, { method: 'POST', headers: auth, body: form })).json();
if (!dep.success) throw new Error(`Deploy failed: ${JSON.stringify(dep.errors)}`);
const proj = await (await fetch(`${base}/${PROJECT}`, { headers: auth })).json();
console.log(`deployed ${dep.result.id} → https://${proj.result.subdomain}`);
