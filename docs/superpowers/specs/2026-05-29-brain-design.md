# Sub-project 2 — The Brain (Guidance/Routing Layer) — Design

**Date:** 2026-05-29
**Status:** Approved (brainstorming) — ready for implementation planning
**Depends on:** Deterministic Core + 69 calcs in `CALC_REGISTRY` (on `main`).

---

## 1. Purpose

Add the "type anything in plain language" guidance layer on top of the deterministic engine. The user describes a problem; the brain figures out *what to calculate* and *with which inputs*, then the deterministic core computes it and shows the work. **The LLM never does arithmetic** — it interprets and routes; deterministic code (mathjs + the calc registry) computes. This preserves exactness, auditability, and the trust story.

Coverage is unbounded by design: known requests route to one of the 69 validated calcs; anything else falls through to **Tier-4 AI construction**, where the LLM supplies a *formula* and `mathjs` evaluates it (flagged ⚠️ verify).

## 2. Core principles (non-negotiable)

- **LLM proposes the method; code computes the number.** Even Tier-4: the LLM returns a formula expression + variable/unit mapping; `mathjs` evaluates it. A bare number from the LLM is ignored and recomputed from its formula.
- **Deterministic-first.** A pure parser resolves simple conversions/geometry/arithmetic with no LLM call — instant, free, offline, and it conserves the shared free-tier quota.
- **Validation before execution.** Every LLM routing result is validated against the registry (calc exists, inputs map to `requiredInputs`, units convertible) before anything runs.
- **Uniform output.** Everything returns the existing `CalcResult`; the trust tier drives the badge. Tier-4 results carry `trustTier: "ai-estimate"` + a verify flag, never "validated".
- **No user keys; core never leaves the client.** Only the LLM round-trip goes through the Cloudflare Worker proxy (which holds the Groq key as a secret).

## 3. Architecture & components

New code under `src/brain/`; a `worker/` directory for the Cloudflare proxy. The deterministic core is untouched and acts as the executor.

```
src/brain/
  parse/
    deterministicParser.ts   # fast path: conversions, geometry, arithmetic (no LLM)
  catalog.ts                 # compact calc catalog generated from CALC_REGISTRY
  llm/
    LLMClient.ts             # interface { complete(prompt): Promise<string> }
    MockLLMClient.ts         # canned responses for tests
    GroqClient.ts            # gemma2-9b-it via Groq
    CloudflareGemmaClient.ts # Workers AI Gemma (failover)
    FailoverLLMClient.ts     # primary → fallbacks → degraded
  router.ts                  # buildPrompt / parseResponse / validate (pure)
  tier4.ts                   # safe formula evaluation → CalcResult (ai-estimate)
  brain.ts                   # orchestrator pipeline
  types.ts                   # RoutingResult, BrainResult, LLM response schema types
worker/
  index.ts                   # Cloudflare Worker: LLM proxy (secret key, prompt assembly, failover)
  wrangler.toml              # Worker config
```

### Component responsibilities
- **deterministicParser** — `parse(query): BrainResult | null`. Recognizes: unit conversions (`1550 psi to bar`, `30 api to sg`), geometry/volume (`volume of cylinder r=3 l=100 in m3`), and safe arithmetic/expressions with units. Returns a `CalcResult`-bearing `BrainResult` or `null` (defer to LLM). Pure; uses the units engine + a sandboxed mathjs evaluator (no function calls beyond a math allowlist).
- **catalog** — `buildCatalog(registry): CatalogEntry[]` and `catalogToPrompt(entries): string`. Each entry: id, name, requiredInputs (name + exampleUnit), trustTier, reference. Auto-derived — one source of truth.
- **router** (pure):
  - `buildPrompt(query, catalogText): string` — system instructions + catalog + the user query + the JSON response schema.
  - `parseResponse(raw): LlmRouting` — extract/parse the JSON (tolerant of code fences/preamble), validate shape.
  - `validate(routing, registry): RoutingResult` — for `kind:"calc"`: confirm calc exists, map inputs to requiredInputs, flag missing, check units convertible; for `kind:"tier4"`: confirm formula + variables present; passthrough `clarify`/`unsupported`.
- **tier4** — `evaluateTier4(routing): CalcResult` — parse the formula with mathjs in a sandbox (allowlisted math/units only; reject assignments, function defs, symbols not in `variables`), substitute variables (unit-aware), evaluate, convert to `resultUnit`. Wrap as `CalcResult` with formula shown, steps, `trustTier:"ai-estimate"`, and a `warn`/`info` flag "AI-derived estimate — verify before use".
- **LLMClient + Failover** — `FailoverLLMClient` tries Groq, then Cloudflare Gemma; on total failure throws a typed `LlmUnavailableError` the orchestrator converts to a graceful degraded `BrainResult`.
- **brain** (orchestrator) — `ask(query, llm): Promise<BrainResult>`:
  1. `deterministicParser.parse(query)` → if resolved, return (no LLM).
  2. else `llm.complete(buildPrompt(...))` → `parseResponse` → `validate`.
  3. dispatch on `RoutingResult.kind`:
     - `calc` → run `CALC_REGISTRY[calcId].run(inputs)` → `CalcResult`.
     - `tier4` → `evaluateTier4`.
     - `clarify` → return clarification question (+ partial inputs).
     - `unsupported` → honest "not supported" with closest suggestion.
  4. on `LlmUnavailableError` → degraded result ("assistant busy — use the calculator directly").

## 4. LLM response contract (JSON)

The prompt instructs the model to return ONLY this JSON:
```json
{
  "kind": "calc | tier4 | clarify | unsupported",
  "calcId": "string (when kind=calc)",
  "inputs": { "<name>": { "value": 0, "unit": "string" } },
  "missing": ["<input names still needed>"],
  "clarification": "string (when kind=clarify)",
  "formula": "mathjs expression (when kind=tier4)",
  "variables": { "<name>": { "value": 0, "unit": "string" } },
  "resultUnit": "string (when kind=tier4)",
  "explanation": "one short sentence"
}
```
`parseResponse` is tolerant of surrounding prose/code fences. Anything unparseable → treated as `unsupported` with the raw text surfaced for debugging.

## 5. Deployment (Cloudflare Worker)

- **Worker = authenticated LLM proxy only.** Receives `{ query }`, assembles the prompt (system + bundled catalog, generated at build time from the core), calls Groq `gemma2-9b-it`; on rate-limit/error fails over to Workers AI Gemma; returns the model's raw completion (string) to the client.
- **Validation + execution happen client-side** (trusted, offline-capable) — the Worker never computes engineering results.
- **Secrets:** `GROQ_API_KEY` set via `wrangler secret put` (never committed). **No billing attached** to either provider (hard safety valve — can only ever return "busy").
- **Manual steps for the user (cannot be automated):** create Cloudflare + Groq accounts, set the secret, run `wrangler deploy`. All code/config is written for them.

## 6. Testing

- **Pure-logic unit tests with `MockLLMClient`** (no tokens, no secrets, deterministic): deterministicParser (conversions/geometry/arithmetic + the example prompts from the original vision), catalog generation, buildPrompt/parseResponse/validate, tier4 safe-evaluation (incl. rejection of unsafe expressions), and the orchestrator dispatch for all five outcomes (calc/tier4/clarify/unsupported/degraded).
- **The three original example queries** are explicit test cases: `1550 psi to bar` (deterministic), `volume of a cylinder r=3 l=100 → m3` (deterministic), and the chemical-injection transit-time preamble (LLM-routed to `transitTime`, mocked).
- **Live LLM behavior** is verified manually after deploy (non-deterministic; not in CI).

## 7. Build order

1. Deterministic parser + catalog (pure, fully tested).
2. Router (buildPrompt/parseResponse/validate) + Tier-4 + orchestrator, with `MockLLMClient`.
3. Real `GroqClient` + `CloudflareGemmaClient` + `FailoverLLMClient`.
4. Cloudflare Worker + `wrangler.toml` + deployment guide; user does accounts/secret/deploy.

## 8. Out of scope

- The UI/shell (Sub-project 4) — the brain returns `CalcResult`/`BrainResult`; rendering comes later.
- Worksheet/chaining/goal-seek/sliders (Sub-project 3).
- Conversation memory / multi-turn beyond a single clarification round (a clarification returns a question; the follow-up is a fresh `ask` with the added input).
- Embedding/RAG retrieval (single-shot catalog suffices at 69 calcs).

## 9. Risks & mitigations

- **LLM hallucinates a calcId or inputs** → registry validation rejects; falls to clarify/unsupported.
- **LLM emits unsafe formula (Tier-4)** → mathjs sandbox with allowlist; reject symbols not in `variables`, no assignments/function defs.
- **Shared free-tier exhaustion** → deterministic-first minimizes calls; failover doubles capacity; degraded mode keeps the app usable.
- **Wrong Tier-4 estimate** → hard ⚠️ verify labeling + formula shown; never presented as validated.
