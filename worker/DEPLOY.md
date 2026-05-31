# Deploying the brain proxy (Cloudflare Worker)

Prerequisites you create (cannot be automated):
1. A Cloudflare account (free).
2. A Groq account + API key (free) from https://console.groq.com/keys.

Steps:
1. Install wrangler: `npm i -g wrangler` then `wrangler login`.
2. From `worker/`, set the secret: `wrangler secret put GROQ_API_KEY` (paste your Groq key).
3. Deploy: `wrangler deploy`.
4. Note the deployed URL (e.g. `https://upstreamcalc-brain.<you>.workers.dev`).
5. Open the UpstreamCalc web app → click **“connect assistant”** (top-right) → paste the Worker URL → Save. Natural-language routing is now live.

The client posts `{ prompt }` (the brain assembles the full prompt — system instructions + the 69-calc catalog + your query) and reads back `{ completion }`. The Worker only proxies the LLM call; it never computes engineering results.

No billing is attached to Groq or Cloudflare — free tiers only return "busy" (HTTP 503) under load; they never charge.

## Quick local test without deploying

Instead of a Worker you can paste a **Groq API key** directly into the UpstreamCalc settings (“connect assistant”). The key is stored only in your browser. Note: Groq may block direct browser calls via CORS — if so, use the Worker. The Worker is the robust, key-safe path.

## Typecheck note

The `worker/` directory is **not** included in the library's `tsconfig.json` (which only covers `src/` and `tests/`).
The worker is typechecked and bundled by **wrangler** using its own built-in TypeScript config with Cloudflare Workers types.
Run `wrangler deploy --dry-run` from `worker/` to validate types before deploying.
