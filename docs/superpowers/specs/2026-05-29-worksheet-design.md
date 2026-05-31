# Sub-project 3 — Worksheet / Interaction Engine — Design

**Date:** 2026-05-29
**Status:** Approved (brainstorming) — ready for implementation planning
**Depends on:** Deterministic Core (`Calc`/`CalcResult`/`Quantity`, `CALC_REGISTRY`) and the brain's `safeMath` allowlist (`src/brain/parse/safeMath.ts`).

---

## 1. Purpose

Add the interaction layer that turns single-shot calcs into a working tool: reuse values, chain calcs, solve backwards (goal-seek), sweep an input (what-if), run a calc over many rows (batch), move data to/from Excel, and save/recall work locally. Every piece is **pure, testable engine logic** built on the proven `Calc` interface; the UI (Sub-project 4) renders it. The leverage: goal-seek, sweep, and batch are thin wrappers over `f(inputs) → result`.

## 2. Principles

- **Build on the pure `Calc` interface.** Goal-seek/sweep/batch call `CALC_REGISTRY[id].run(...)`; they never re-implement math.
- **Structured-first, thin text shortcut.** The worksheet is structured data; a minimal `name = value unit | expression` shortcut compiles into it using the brain's `SAFE_MATH_SYMBOLS` sandbox. No broad DSL.
- **No backend, no login.** Persistence is a `HistoryStore` interface with an in-memory impl (tests) and a `localStorage` impl (browser).
- **Operate on existing types.** `Quantity`, `CalcResult` throughout; the UI renders uniformly.
- **Errors are values.** Missing refs, cycles, non-convergence, malformed TSV return typed error results — never throw across the whole worksheet.

## 3. Components & file structure

```
src/worksheet/
  types.ts            # WorksheetEntry, Binding, EvaluatedEntry, GoalSeekResult, etc.
  worksheet.ts        # evaluate(worksheet): dependency-ordered evaluation
  parseAssignment.ts  # "name = value unit | expr" -> value entry (safeMath)
  goalSeek.ts         # generic 1-D solver inverting any calc to a target
  sweep.ts            # vary one input -> series
  batch.ts            # run a calc over rows
  tsv.ts              # parseTsv / resultsToTsv (Excel paste/copy)
  store.ts            # HistoryStore interface, InMemoryStore, LocalStorageStore
  index.ts            # public exports
tests/worksheet/...   # one test file per module
```

### 3.1 Worksheet model (`types.ts`, `worksheet.ts`)
```ts
type Binding =
  | { kind: "literal"; value: number; unit: string }
  | { kind: "ref"; entryId: string }; // use another entry's resolved Quantity

type WorksheetEntry =
  | { kind: "value"; id: string; name: string; quantity: Quantity }
  | { kind: "calc"; id: string; name: string; calcId: string; inputs: Record<string, Binding> };

interface Worksheet { entries: WorksheetEntry[] }

interface EvaluatedEntry {
  id: string;
  name: string;
  quantity?: Quantity;     // resolved headline value
  calcResult?: CalcResult; // for calc entries
  error?: string;          // missing ref / cycle / calc error
}
```
- `evaluate(worksheet, registry): Record<string, EvaluatedEntry>`:
  - Build a dependency graph from `ref` bindings; topologically order; detect cycles (mark involved entries with an error, continue others).
  - For `value` entries → `quantity = entry.quantity`.
  - For `calc` entries → resolve each input binding (literal, or the referenced entry's `quantity`; missing/errored ref → entry error), then `registry[calcId].run({inputs})`; `quantity = calcResult.result`.
  - A reference resolves to the referenced entry's headline `quantity` (its `result` for calc entries).

### 3.2 Text shortcut (`parseAssignment.ts`)
- `parseAssignment(text, existing: Record<string, Quantity>): {name, quantity} | null`.
- Grammar: `NAME = NUMBER UNIT` (e.g. `D = 6 in`) or `NAME = EXPRESSION` where EXPRESSION is numbers + existing names + allowlisted math (reuse `SAFE_MATH_SYMBOLS`; reject anything else → `null`). Expression results are unitless unless a single trailing unit token is given.
- Returns a `value` entry payload; the caller adds it to the worksheet. Invalid input → `null` (caller shows a parse error).

### 3.3 Goal-seek (`goalSeek.ts`)
- `goalSeek(calcId, baseInputs, solveForField, targetValue, opts?): GoalSeekResult`.
- Objective: `g(x) = registry[calcId].run({inputs: {...baseInputs, [solveForField]: {value:x, unit}}}).result.value − targetValue`. Unit of the swept input is taken from `baseInputs[solveForField].unit` (default the calc's exampleUnit).
- Solver: attempt to **bracket** the root by expanding a search range around an initial guess (default range derived from the base value, e.g. [base/1000, base*1000] or [1e-9, 1e12] fallback), then **bisection** to `|g| < tol` or `|Δx| < xtol`; **secant acceleration** when the function is well-behaved. Caps iterations (default 100).
- `GoalSeekResult = { ok: true; value; achieved; iterations } | { ok: false; reason: "no-bracket" | "max-iterations" | "calc-error" }`.
- Pure and deterministic; tested against real calcs.

### 3.4 What-if / sweep (`sweep.ts`)
- `sweep(calcId, baseInputs, varyField, from, to, steps): { x: number; result: CalcResult | { error: string } }[]`.
- Linear steps from `from` to `to` (inclusive), `steps ≥ 2`; the varied input uses `baseInputs[varyField].unit`. Per-point calc errors captured inline (don't abort the sweep).

### 3.5 Batch (`batch.ts`)
- `runBatch(calcId, rows: Record<string, Quantity>[]): (CalcResult | { error: string })[]`.
- Maps the calc over each row; per-row errors captured. Guards: unknown `calcId` → throw (programmer error); per-row run errors → inline error object.

### 3.6 Excel interop (`tsv.ts`)
- `parseTsv(text, fieldOrder: {name: string; unit: string}[], opts?: {delimiter?: "\t" | ","}): Record<string, Quantity>[]` — split lines/cells; map columns to input fields (with the unit from `fieldOrder`); skip a header row if present; tolerant of blank trailing lines. Non-numeric cell → that row gets a sentinel error (returned separately or as NaN-flagged — return `{rows, errors}`).
- `resultsToTsv(results: (CalcResult | {error: string})[], opts?: {delimiter?}): string` — one line per result: headline value + unit (errors → an `ERROR: msg` cell). Round-trips with `parseTsv` for the value columns.
- Pure string functions; default delimiter tab (Excel paste), comma supported.

### 3.7 Persistence (`store.ts`)
- `interface HistoryStore { save(item: StoredItem): void; list(): StoredItem[]; get(id: string): StoredItem | undefined; remove(id: string): void; }`.
- `StoredItem = { id; title; createdAt; kind: "worksheet" | "calc"; payload: Worksheet | SavedCalc }` (JSON-serializable).
- `InMemoryStore` (tests) and `LocalStorageStore` (browser; namespaced key, JSON, tolerant of quota/parse errors). Recent-calc history is just `kind:"calc"` items, capped (e.g. keep last 50).

## 4. Testing

Pure unit tests against real registry calcs:
- **worksheet chaining:** value `D`, value `Q` → `lineVelocity` calc → reference its result into `reynolds`; assert both resolve; assert a cycle is flagged.
- **parseAssignment:** `D = 6 in` → quantity; `A = D * 2` over existing `D` → computed; `D = rm -rf` → null.
- **goal-seek:** invert `lineVelocity` to find `diameter` for `v = 3 m/s` at `Q = 0.05` → `D ≈ 0.14568 m`; non-bracketable target → `ok:false`.
- **sweep:** vary `lineVelocity` diameter 0.1→0.3 over 5 steps → 5 points, velocity decreasing.
- **batch:** 3 rows through `cylinderVolume` → 3 results; a bad row → inline error.
- **tsv:** parse a 2-row TSV → rows; `resultsToTsv` round-trips the values; malformed cell → error captured.
- **store:** `InMemoryStore` save/list/get/remove; history cap.

## 5. Out of scope

- UI rendering (sliders, tables, drag — Sub-project 4). This sub-project provides the data/functions they bind to.
- Targeting a non-headline step value in goal-seek/sweep (v1 targets `result.value`; step-targeting is a later enhancement).
- Real clipboard / file I/O (UI concern); `tsv.ts` is pure string in/out.
- Cloud sync / multi-device (no backend).

## 6. Risks & mitigations

- **Goal-seek non-convergence / discontinuous objective** → bracketing first; typed `no-bracket`/`max-iterations` failures, never a hang (iteration cap).
- **Worksheet cycles** → graph cycle detection marks involved entries; the rest still evaluate.
- **localStorage unavailable/full** → `LocalStorageStore` catches and degrades (in-memory fallback or no-op with a flag).
- **Malformed Excel paste** → per-cell/row error capture, never throws the whole parse.
