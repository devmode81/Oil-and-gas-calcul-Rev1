// Publishes the permanent page (shell/) to Cloudflare Pages: https://gold-intelligence.pages.dev
//   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/deploy-cloudflare.mjs
// The token needs Account → Cloudflare Pages → Edit. The page never needs redeploying for UI or data changes:
// it loads the current app build and data from storage.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PROJECT = process.env.CF_PAGES_PROJECT ?? 'gold-intelligence';
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? 'x';
if (!ACCOUNT) throw new Error('Set CLOUDFLARE_ACCOUNT_ID');

const api = async (path, init = {}) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}${path}`, {
    ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...init.headers },
  });
  return r.json();
};

// create the project on first run
const got = await api(`/pages/projects/${PROJECT}`);
if (!got.success) {
  const made = await api('/pages/projects', { method: 'POST', body: JSON.stringify({ name: PROJECT, production_branch: 'main' }) });
  if (!made.success) throw new Error(`Could not create Pages project: ${JSON.stringify(made.errors)}`);
  console.log(`created project ${PROJECT} → https://${made.result.subdomain}`);
}

// stage the page and its headers, then upload with wrangler
const dir = mkdtempSync(join(tmpdir(), 'gold-pages-'));
copyFileSync(new URL('../shell/index.html', import.meta.url), join(dir, 'index.html'));
writeFileSync(join(dir, '_headers'), '/*\n  Cache-Control: public, max-age=0, must-revalidate\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n');
execFileSync('npx', ['-y', 'wrangler@4', 'pages', 'deploy', dir, '--project-name', PROJECT, '--branch', 'main', '--commit-dirty=true'], { stdio: 'inherit' });
