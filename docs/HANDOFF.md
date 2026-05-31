# UpstreamCalc — Session Handoff

**For a new chat continuing this build.** Read this first, then the specs/plans under `docs/superpowers/`.

## What this is
**UpstreamCalc** (renamed from "DATUM") — an AI-native calculation + unit-conversion tool for oil & gas engineers. Principle: the **LLM interprets/routes; deterministic code computes**. Every answer "shows its work" with a trust tier. Open-source core, local-first.

- **Repo:** `/Users/albert/Claude Projects/oilgas-calc-app` (git, branch `main`)
- **GitHub remote:** `https://github.com/devmode81/Oil-and-gas-calcul-Rev1` (push via **GitHub Desktop** — `gh`/SSH not available locally; `main` is usually a few commits **ahead of origin**, remind the user to push)
- **Tests:** 412 passing. `npm_config_cache=/tmp/npm-cache-albert npm test`
- **Stack:** TypeScript, mathjs, vitest. Web app: Vite + vanilla TS in `web/`.

## Build status (4 sub-projects)
1. **Deterministic core** — DONE. 69 validated calcs across process, drilling, reservoir, subsea/flow-assurance, mechanical, electrical, EHS, heavy-process. `CALC_REGISTRY` in `src/index.ts`.
2. **The brain** (NL routing) — DONE + pivoted (see below). `src/brain/`.
3. **Worksheet engine** — DONE (chaining, goal-seek, sweep, batch, TSV, localStorage history). `src/worksheet/`. **Engine only — UI widgets not wired yet.**
4. **Web UI** — v1 DONE. `web/`. Command bar, "show your work" result cards, searchable 69-calc palette, history, "connect assistant" settings. **Interactive widgets (sliders / goal-seek / batch panels) NOT built yet** — that's the likely next task.

## The LLM brain — current design (after the "lean on the LLM" pivot)
- **Model:** `llama-3.3-70b-versatile` on Groq (won a bake-off: clean JSON + best engineering reasoning; gpt-oss emits `t =` assignment formulas, qwen emits `<think>` traces). Default set in `src/brain/llm/GroqClient.ts`.
- **Flow:** `ask(query, llm)` → deterministic parser (free/offline for conversions/geometry/arithmetic) → else LLM router. Router returns JSON: `calc` (one of 69), `tier4` (AI-constructed formula), `clarify`, or `unsupported`.
- **adaptInputs** (`src/brain/adaptInputs.ts`): deterministically derives canonical inputs (radius ← diameter/2, innerRadius ← innerDiameter/2, ID/bore synonyms) and **strips `name(unit)` keys** the model copies from the catalog. The LLM only extracts stated quantities; the `÷2` is in code.
- **parseResponse** (`src/brain/router.ts`): tolerant — strips code fences, extracts first balanced JSON object, and **infers `kind`** when the model omits it (formula+variables ⇒ tier4). This fixed real dead-ends.
- **Tier-4** (`src/brain/tier4.ts`): **unit-aware** — LLM writes the physics with variables in natural units (incl. oilfield: bbl/day, in, micron→um); the oilfield-extended `mathjs` registry converts exactly. If the formula's dimensions don't match the requested unit, **falls back to a best-effort SI-magnitude estimate + a loud "dimension check failed" flag** (so users always get an answer to sanity-check, never a dead end). Security: AST allowlist (`SAFE_MATH_SYMBOLS`) blocks evaluate/parse/import/createUnit/assignments/unknown symbols — validated by a security review; **do not weaken it**.
- **Principle to preserve:** the LLM NEVER does arithmetic or unit conversion. It picks the method and identifies quantities; the engine computes.

## Deployment (LIVE)
- **Cloudflare Worker** (`worker/`) proxies the LLM call: `POST {prompt} → {completion}`, holds the Groq key as a secret, CORS open. **Deployed live at `https://upstreamcalc-brain.devmode81.workers.dev`**.
- Cloudflare account `devmode81@gmail.com`, account id `236b0d34163643423acb7ee83d078171`, workers.dev subdomain `devmode81`.
- Groq also allows **direct browser calls** (CORS `*`), so the app can run online via a pasted Groq key too (settings → "connect assistant").
- **Deploy command** (Node 20 here, so wrangler v3): from `worker/`, `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=236b0d34163643423acb7ee83d078171 npm_config_cache=/tmp/npm-cache-albert npx wrangler@3 deploy`. Set secret: `printf '%s' "<groq key>" | npx wrangler@3 secret put GROQ_API_KEY`.

## 🔴 SECURITY — action pending
The user pasted **live Groq + Cloudflare keys into the previous chat** (now in that transcript). **They must rotate both.** After rotating Groq, re-run `wrangler secret put GROQ_API_KEY`. No keys are committed to the repo (verified) — only a `gsk_…` placeholder in the settings input.

## How to run the app
```bash
cd "/Users/albert/Claude Projects/oilgas-calc-app/web"
npm install        # uses repo node_modules for mathjs; vite is web-local
npm run dev        # http://localhost:5173
```
Then click **connect assistant** (top-right) → paste the Worker URL `https://upstreamcalc-brain.devmode81.workers.dev` (or a Groq key) → Save. Preview/launch config lives at `<repo-parent>/.claude/launch.json` (name `datum-web`).

## Environment gotchas
- **npm cache** is root-owned; always prefix npm/npx with `npm_config_cache=/tmp/npm-cache-albert`.
- **Node 20** — wrangler v4 needs Node 22, so use `npx wrangler@3`.
- Tests/typecheck: `npm run typecheck`, `npm_config_cache=/tmp/npm-cache-albert npm test`.

## Workflow used (superpowers plugins)
Every feature: **brainstorming** skill → **writing-plans** skill → **subagent-driven-development** (fresh subagent per task/batch + spec & code-quality review) → **finishing-a-development-branch** (merge). Specs in `docs/superpowers/specs/`, plans in `docs/superpowers/plans/`. Follow this for new work.

## Known deferred items (not bugs blocking use)
- **Float artifact** in ~60 calc *step-expression strings* (e.g. `1000.0000001`) — cosmetic; route them through `toSigFigs`. (Tier-4 steps already fixed.)
- A few oilfield-unit raw inputs (`productivityIndex`, `arpsDecline` use `STB/d` raw; `cableVoltageDrop` Ω/km) — best handled with the `controlValveCvGas` info-flag pattern.
- Worker CORS is `*` (fine for personal free-tier; restrict before any public release).
- TSV quoted-cell parsing; a prompt-length cap on the Worker.
- **Interactive UI widgets** (sliders/goal-seek/batch/Excel) — the engines exist & are tested; wiring to the UI is the main remaining feature.

## Suggested next steps
1. **Interactive widgets** (Sub-project 4 v2): wire `sweep` → what-if sliders, `goalSeek` → a back-solve panel, `runBatch`+`parseTsv` → a batch/Excel table. The engine functions are exported from `src/worksheet/index.ts`.
2. Or a **batch routing test**: feed the brain ~20 varied real-world O&G prompts to find remaining routing/Tier-4 gaps.
3. Or the **float-artifact sweep** (most visible polish).

## Memory
The user's persistent memory has a project node (`oilgas-calc-app-project.md`). Update it as the build progresses.
