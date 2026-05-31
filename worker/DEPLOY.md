# Deploying the brain proxy (Cloudflare Worker)

Prerequisites you create (cannot be automated):
1. A Cloudflare account (free).
2. A Groq account + API key (free) from https://console.groq.com/keys.

Steps:
1. Install wrangler: `npm i -g wrangler` then `wrangler login`.
2. From `worker/`, set the secret: `wrangler secret put GROQ_API_KEY` (paste your Groq key).
3. Deploy: `wrangler deploy`.
4. Note the deployed URL; the client posts `{ query, catalog }` to it and reads `{ completion }`.

No billing is attached to Groq or Cloudflare — free tiers only return "busy" (HTTP 503) under load; they never charge.

## Typecheck note

The `worker/` directory is **not** included in the library's `tsconfig.json` (which only covers `src/` and `tests/`).
The worker is typechecked and bundled by **wrangler** using its own built-in TypeScript config with Cloudflare Workers types.
Run `wrangler deploy --dry-run` from `worker/` to validate types before deploying.
