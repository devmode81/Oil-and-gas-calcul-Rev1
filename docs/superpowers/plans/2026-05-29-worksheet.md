# Worksheet / Interaction Engine (Sub-project 3) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. TDD per task; checkbox steps.

**Goal:** Build the interaction engine — structured worksheet (chaining), text-shortcut assignment, generic goal-seek, what-if sweep, batch, TSV/Excel interop, and local persistence — all pure wrappers over the existing `Calc` interface.

**Architecture:** New `src/worksheet/` module. Pure, unit-tested against real `CALC_REGISTRY` calcs. Reuses `src/brain/parse/safeMath.ts` for the assignment-expression sandbox. No UI, no backend.

**Tech Stack:** TypeScript, mathjs, vitest. Run tests: `npm_config_cache=/tmp/npm-cache-albert npx vitest run <file>`.

---

## File structure
```
src/worksheet/
  types.ts            # Binding, WorksheetEntry, Worksheet, EvaluatedEntry, GoalSeekResult, StoredItem, ...
  worksheet.ts        # evaluate()
  parseAssignment.ts  # parseAssignment()
  goalSeek.ts         # goalSeek()
  sweep.ts            # sweep()
  batch.ts            # runBatch()
  tsv.ts              # parseTsv(), resultsToTsv()
  store.ts            # HistoryStore, InMemoryStore, LocalStorageStore
  index.ts            # public exports
tests/worksheet/...   # one test file per module
```

---

### Task 1: Types

**Files:** Create `src/worksheet/types.ts`

- [ ] **Step 1: Write `src/worksheet/types.ts`**

```ts
import type { Quantity, CalcResult } from "../core/types";

export type Binding =
  | { kind: "literal"; value: number; unit: string }
  | { kind: "ref"; entryId: string };

export type WorksheetEntry =
  | { kind: "value"; id: string; name: string; quantity: Quantity }
  | { kind: "calc"; id: string; name: string; calcId: string; inputs: Record<string, Binding> };

export interface Worksheet {
  entries: WorksheetEntry[];
}

export interface EvaluatedEntry {
  id: string;
  name: string;
  quantity?: Quantity;
  calcResult?: CalcResult;
  error?: string;
}

export type GoalSeekResult =
  | { ok: true; value: number; achieved: number; iterations: number }
  | { ok: false; reason: "no-bracket" | "max-iterations" | "calc-error" };

export interface SavedCalc {
  calcId: string;
  inputs: Record<string, Quantity>;
  result: CalcResult;
}

export interface StoredItem {
  id: string;
  title: string;
  createdAt: number;
  kind: "worksheet" | "calc";
  payload: Worksheet | SavedCalc;
}
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` → PASS.
- [ ] **Step 3: Commit** — `git add -A && git commit -m "feat(worksheet): add types"`

---

### Task 2: Worksheet evaluation (chaining + cycle detection)

**Files:** Create `src/worksheet/worksheet.ts`, `tests/worksheet/worksheet.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/worksheet.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { evaluate } from "../../src/worksheet/worksheet";
import { CALC_REGISTRY } from "../../src/index";
import type { Worksheet } from "../../src/worksheet/types";

describe("evaluate", () => {
  it("chains a value into a calc and references that result into another calc", () => {
    const ws: Worksheet = {
      entries: [
        { kind: "value", id: "Q", name: "Q", quantity: { value: 0.05, unit: "m^3/s" } },
        { kind: "value", id: "D", name: "D", quantity: { value: 0.1, unit: "m" } },
        { kind: "calc", id: "vel", name: "velocity", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "Q" }, diameter: { kind: "ref", entryId: "D" } } },
        { kind: "calc", id: "re", name: "Reynolds", calcId: "reynolds", inputs: {
          density: { kind: "literal", value: 1000, unit: "kg/m^3" },
          velocity: { kind: "ref", entryId: "vel" },
          diameter: { kind: "ref", entryId: "D" },
          viscosity: { kind: "literal", value: 0.001, unit: "Pa s" },
        } },
      ],
    };
    const r = evaluate(ws, CALC_REGISTRY);
    expect(r.vel.quantity?.value).toBeCloseTo(6.366, 2); // 0.05/(π·0.1²/4)
    expect(r.re.quantity?.value).toBeCloseTo(636620, 0); // 1000·6.366·0.1/0.001
    expect(r.re.error).toBeUndefined();
  });

  it("flags a cycle with an error and still evaluates independent entries", () => {
    const ws: Worksheet = {
      entries: [
        { kind: "value", id: "ok", name: "ok", quantity: { value: 1, unit: "m" } },
        { kind: "calc", id: "a", name: "a", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "b" }, diameter: { kind: "literal", value: 1, unit: "m" } } },
        { kind: "calc", id: "b", name: "b", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "a" }, diameter: { kind: "literal", value: 1, unit: "m" } } },
      ],
    };
    const r = evaluate(ws, CALC_REGISTRY);
    expect(r.ok.quantity?.value).toBe(1);
    expect(r.a.error).toBeDefined();
    expect(r.b.error).toBeDefined();
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/worksheet.ts`**

```ts
import type { Calc, Quantity } from "../core/types";
import type { Worksheet, WorksheetEntry, EvaluatedEntry } from "./types";

export function evaluate(ws: Worksheet, registry: Record<string, Calc>): Record<string, EvaluatedEntry> {
  const byId = new Map<string, WorksheetEntry>(ws.entries.map((e) => [e.id, e]));
  const result: Record<string, EvaluatedEntry> = {};
  const state = new Map<string, "active" | "done">();

  function resolve(id: string): EvaluatedEntry {
    if (result[id]) return result[id];
    const e = byId.get(id);
    if (!e) {
      const r: EvaluatedEntry = { id, name: id, error: `unknown entry: ${id}` };
      result[id] = r;
      return r;
    }
    if (state.get(id) === "active") {
      const r: EvaluatedEntry = { id, name: e.name, error: "cycle detected" };
      result[id] = r;
      return r;
    }
    state.set(id, "active");

    let out: EvaluatedEntry;
    if (e.kind === "value") {
      out = { id, name: e.name, quantity: e.quantity };
    } else {
      const inputs: Record<string, Quantity> = {};
      let err: string | undefined;
      for (const [field, b] of Object.entries(e.inputs)) {
        if (b.kind === "literal") {
          inputs[field] = { value: b.value, unit: b.unit };
        } else {
          const dep = resolve(b.entryId);
          if (dep.error || !dep.quantity) {
            err = `input "${field}" references ${b.entryId} which ${dep.error ? "errored" : "has no value"}`;
            break;
          }
          inputs[field] = dep.quantity;
        }
      }
      if (err) {
        out = { id, name: e.name, error: err };
      } else {
        const calc = registry[e.calcId];
        if (!calc) {
          out = { id, name: e.name, error: `unknown calc: ${e.calcId}` };
        } else {
          try {
            const cr = calc.run({ inputs });
            out = { id, name: e.name, quantity: cr.result, calcResult: cr };
          } catch (ex) {
            out = { id, name: e.name, error: ex instanceof Error ? ex.message : String(ex) };
          }
        }
      }
    }
    state.set(id, "done");
    result[id] = out;
    return out;
  }

  for (const e of ws.entries) resolve(e.id);
  return result;
}
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** — `feat(worksheet): add evaluation with chaining and cycle detection`

---

### Task 3: Text-shortcut assignment parser

**Files:** Create `src/worksheet/parseAssignment.ts`, `tests/worksheet/parseAssignment.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/parseAssignment.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { parseAssignment } from "../../src/worksheet/parseAssignment";

describe("parseAssignment", () => {
  it("parses 'D = 6 in' into a named quantity", () => {
    const r = parseAssignment("D = 6 in", {});
    expect(r).toEqual({ name: "D", quantity: { value: 6, unit: "in" } });
  });

  it("evaluates an expression over existing names", () => {
    const r = parseAssignment("A = D * 2", { D: { value: 6, unit: "in" } });
    expect(r?.name).toBe("A");
    expect(r?.quantity.value).toBe(12);
  });

  it("evaluates allowlisted math", () => {
    const r = parseAssignment("x = sqrt(16) + 2", {});
    expect(r?.quantity.value).toBe(6);
  });

  it("rejects unknown symbols / unsafe input", () => {
    expect(parseAssignment("D = rm - rf", {})).toBeNull();
    expect(parseAssignment("not an assignment", {})).toBeNull();
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/parseAssignment.ts`**

```ts
import { create, all, type MathJsInstance } from "mathjs";
import { SAFE_MATH_SYMBOLS } from "../brain/parse/safeMath";
import type { Quantity } from "../core/types";

const m: MathJsInstance = create(all, {});
m.import(
  { import: () => { throw new Error("disabled"); }, createUnit: () => { throw new Error("disabled"); } },
  { override: true },
);

const ASSIGN_RE = /^\s*([A-Za-z_]\w*)\s*=\s*(.+?)\s*$/;
const NUM_UNIT_RE = /^([-+]?[\d.]+(?:[eE][-+]?\d+)?)\s+([A-Za-z°%/^0-9.]+)$/;

export function parseAssignment(
  text: string,
  existing: Record<string, Quantity>,
): { name: string; quantity: Quantity } | null {
  const am = text.match(ASSIGN_RE);
  if (!am) return null;
  const name = am[1];
  const rhs = am[2];

  // Case 1: "NUMBER UNIT" (unit not a known variable name).
  const nu = rhs.match(NUM_UNIT_RE);
  if (nu && !(nu[2] in existing)) {
    const v = Number(nu[1]);
    if (isFinite(v)) return { name, quantity: { value: v, unit: nu[2] } };
  }

  // Case 2: expression over existing names + allowlisted math (unitless).
  try {
    const node = m.parse(rhs);
    const scope: Record<string, number> = {};
    let ok = true;
    node.traverse((n: any) => {
      if (n.type === "AssignmentNode" || n.type === "FunctionAssignmentNode") ok = false;
      if (n.type === "FunctionNode") {
        const fn = n.fn?.name ?? n.name;
        if (!SAFE_MATH_SYMBOLS.has(fn)) ok = false;
      }
      if (n.type === "SymbolNode") {
        const nm = n.name;
        if (nm in existing) scope[nm] = existing[nm].value;
        else if (!SAFE_MATH_SYMBOLS.has(nm)) ok = false;
      }
    });
    if (!ok) return null;
    const val = node.evaluate(scope);
    if (typeof val === "number" && isFinite(val)) return { name, quantity: { value: val, unit: "" } };
  } catch {
    /* fall through */
  }
  return null;
}
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** — `feat(worksheet): add text-shortcut assignment parser`

---

### Task 4: Goal-seek

**Files:** Create `src/worksheet/goalSeek.ts`, `tests/worksheet/goalSeek.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/goalSeek.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { goalSeek } from "../../src/worksheet/goalSeek";
import { CALC_REGISTRY } from "../../src/index";

describe("goalSeek", () => {
  it("finds the diameter that yields lineVelocity = 3 m/s at Q=0.05", () => {
    // v = Q/(πD²/4) = 3  ->  D = sqrt(4Q/(πv)) = sqrt(0.2/9.42478) = 0.145673 m
    const r = goalSeek(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      3,
      CALC_REGISTRY,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toBeCloseTo(0.145673, 4);
      expect(r.achieved).toBeCloseTo(3, 4);
    }
  });

  it("returns no-bracket for an unreachable target", () => {
    // velocity is always > 0; target -5 cannot be reached
    const r = goalSeek(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      -5,
      CALC_REGISTRY,
    );
    expect(r.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/goalSeek.ts`**

```ts
import type { Calc, Quantity } from "../core/types";
import type { GoalSeekResult } from "./types";

export function goalSeek(
  calcId: string,
  baseInputs: Record<string, Quantity>,
  solveForField: string,
  targetValue: number,
  registry: Record<string, Calc>,
  opts?: { min?: number; max?: number; tol?: number; maxIter?: number },
): GoalSeekResult {
  const calc = registry[calcId];
  if (!calc) return { ok: false, reason: "calc-error" };
  const unit = baseInputs[solveForField]?.unit ?? "";
  const tol = opts?.tol ?? 1e-7;
  const maxIter = opts?.maxIter ?? 100;

  const g = (x: number): number => {
    const inputs: Record<string, Quantity> = { ...baseInputs, [solveForField]: { value: x, unit } };
    return calc.run({ inputs }).result.value - targetValue;
  };

  const base = baseInputs[solveForField]?.value ?? 1;
  let lo = opts?.min ?? (base !== 0 ? Math.abs(base) / 1000 : 1e-9);
  let hi = opts?.max ?? (base !== 0 ? Math.abs(base) * 1000 : 1e9);

  let glo: number, ghi: number;
  try {
    glo = g(lo);
    ghi = g(hi);
  } catch {
    return { ok: false, reason: "calc-error" };
  }

  let tries = 0;
  while (glo * ghi > 0 && tries < 60) {
    hi *= 2;
    lo /= 2;
    try {
      glo = g(lo);
      ghi = g(hi);
    } catch {
      return { ok: false, reason: "calc-error" };
    }
    tries++;
  }
  if (glo * ghi > 0) return { ok: false, reason: "no-bracket" };

  for (let i = 0; i < maxIter; i++) {
    const mid = (lo + hi) / 2;
    let gm: number;
    try {
      gm = g(mid);
    } catch {
      return { ok: false, reason: "calc-error" };
    }
    if (Math.abs(gm) < tol || (hi - lo) / 2 < tol) {
      return { ok: true, value: mid, achieved: gm + targetValue, iterations: i + 1 };
    }
    if (glo * gm < 0) {
      hi = mid;
      ghi = gm;
    } else {
      lo = mid;
      glo = gm;
    }
  }
  return { ok: false, reason: "max-iterations" };
}
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** — `feat(worksheet): add generic goal-seek solver`

---

### Task 5: What-if sweep + batch

**Files:** Create `src/worksheet/sweep.ts`, `src/worksheet/batch.ts`, `tests/worksheet/sweepBatch.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/sweepBatch.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { sweep } from "../../src/worksheet/sweep";
import { runBatch } from "../../src/worksheet/batch";
import { CALC_REGISTRY } from "../../src/index";

describe("sweep", () => {
  it("varies diameter and returns a decreasing velocity series", () => {
    const s = sweep(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      0.1,
      0.3,
      5,
      CALC_REGISTRY,
    );
    expect(s.length).toBe(5);
    expect(s[0].x).toBeCloseTo(0.1, 6);
    expect(s[4].x).toBeCloseTo(0.3, 6);
    const v0 = "result" in s[0].result && !("error" in s[0].result) ? (s[0].result as any).result.value : NaN;
    const v4 = "result" in s[4].result && !("error" in s[4].result) ? (s[4].result as any).result.value : NaN;
    expect(v0).toBeGreaterThan(v4);
  });
});

describe("runBatch", () => {
  it("runs cylinderVolume over rows and captures a bad row inline", () => {
    const rows = [
      { radius: { value: 1, unit: "m" }, length: { value: 1, unit: "m" } },
      { radius: { value: 0, unit: "m" }, length: { value: 1, unit: "m" } }, // guard: throws -> inline error
    ];
    const out = runBatch("cylinderVolume", rows, CALC_REGISTRY);
    expect(out.length).toBe(2);
    expect("error" in out[1]).toBe(true);
    expect("result" in out[0]).toBe(true);
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/sweep.ts`**

```ts
import type { Calc, Quantity, CalcResult } from "../core/types";

export function sweep(
  calcId: string,
  baseInputs: Record<string, Quantity>,
  varyField: string,
  from: number,
  to: number,
  steps: number,
  registry: Record<string, Calc>,
): { x: number; result: CalcResult | { error: string } }[] {
  const calc = registry[calcId];
  if (!calc) throw new Error(`unknown calc: ${calcId}`);
  if (steps < 2) throw new Error("steps must be >= 2");
  const unit = baseInputs[varyField]?.unit ?? "";
  const out: { x: number; result: CalcResult | { error: string } }[] = [];
  for (let i = 0; i < steps; i++) {
    const x = from + ((to - from) * i) / (steps - 1);
    const inputs: Record<string, Quantity> = { ...baseInputs, [varyField]: { value: x, unit } };
    try {
      out.push({ x, result: calc.run({ inputs }) });
    } catch (e) {
      out.push({ x, result: { error: e instanceof Error ? e.message : String(e) } });
    }
  }
  return out;
}
```

- [ ] **Step 4: Write `src/worksheet/batch.ts`**

```ts
import type { Calc, Quantity, CalcResult } from "../core/types";

export function runBatch(
  calcId: string,
  rows: Record<string, Quantity>[],
  registry: Record<string, Calc>,
): (CalcResult | { error: string })[] {
  const calc = registry[calcId];
  if (!calc) throw new Error(`unknown calc: ${calcId}`);
  return rows.map((r) => {
    try {
      return calc.run({ inputs: r });
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  });
}
```

- [ ] **Step 5: Run → PASS. Commit** — `feat(worksheet): add what-if sweep and batch`

---

### Task 6: TSV / Excel interop

**Files:** Create `src/worksheet/tsv.ts`, `tests/worksheet/tsv.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/tsv.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { parseTsv, resultsToTsv } from "../../src/worksheet/tsv";
import { runBatch } from "../../src/worksheet/batch";
import { CALC_REGISTRY } from "../../src/index";

describe("tsv", () => {
  it("parses tab-separated rows into typed inputs", () => {
    const text = "1\t1\n2\t3";
    const { rows, errors } = parseTsv(text, [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    expect(errors.length).toBe(0);
    expect(rows.length).toBe(2);
    expect(rows[1].radius).toEqual({ value: 2, unit: "m" });
  });

  it("captures a non-numeric cell as an error", () => {
    const { rows, errors } = parseTsv("1\tx", [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    expect(rows.length).toBe(0);
    expect(errors.length).toBe(1);
  });

  it("round-trips values through resultsToTsv", () => {
    const { rows } = parseTsv("3\t100", [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    const results = runBatch("cylinderVolume", rows, CALC_REGISTRY);
    const tsv = resultsToTsv(results);
    expect(tsv).toMatch(/2827\.43/);
    expect(tsv).toMatch(/m\^3/);
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/tsv.ts`**

```ts
import type { Quantity, CalcResult } from "../core/types";

export function parseTsv(
  text: string,
  fieldOrder: { name: string; unit: string }[],
  opts?: { delimiter?: string; hasHeader?: boolean },
): { rows: Record<string, Quantity>[]; errors: { line: number; message: string }[] } {
  const delim = opts?.delimiter ?? "\t";
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: { line: number; message: string }[] = [];
  const rows: Record<string, Quantity>[] = [];
  const start = opts?.hasHeader ? 1 : 0;
  for (let i = start; i < lines.length; i++) {
    const cells = lines[i].split(delim);
    const row: Record<string, Quantity> = {};
    let ok = true;
    for (let j = 0; j < fieldOrder.length; j++) {
      const v = Number(cells[j]);
      if (!isFinite(v)) {
        errors.push({ line: i, message: `non-numeric cell "${cells[j] ?? ""}" for ${fieldOrder[j].name}` });
        ok = false;
        break;
      }
      row[fieldOrder[j].name] = { value: v, unit: fieldOrder[j].unit };
    }
    if (ok) rows.push(row);
  }
  return { rows, errors };
}

export function resultsToTsv(
  results: (CalcResult | { error: string })[],
  opts?: { delimiter?: string },
): string {
  const delim = opts?.delimiter ?? "\t";
  return results
    .map((r) => ("error" in r ? `ERROR: ${r.error}` : `${r.result.value}${delim}${r.result.unit}`))
    .join("\n");
}
```

- [ ] **Step 4: Run → PASS. Commit** — `feat(worksheet): add TSV/Excel interop`

---

### Task 7: Persistence (HistoryStore)

**Files:** Create `src/worksheet/store.ts`, `tests/worksheet/store.test.ts`

- [ ] **Step 1: Write the failing test `tests/worksheet/store.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { InMemoryStore, LocalStorageStore } from "../../src/worksheet/store";
import type { StoredItem } from "../../src/worksheet/types";

function item(id: string, t: number): StoredItem {
  return { id, title: id, createdAt: t, kind: "calc", payload: { calcId: "x", inputs: {}, result: {} as any } };
}

describe("InMemoryStore", () => {
  it("saves, lists newest-first, gets and removes", () => {
    const s = new InMemoryStore();
    s.save(item("a", 1));
    s.save(item("b", 2));
    expect(s.list().map((i) => i.id)).toEqual(["b", "a"]);
    expect(s.get("a")?.id).toBe("a");
    s.remove("a");
    expect(s.get("a")).toBeUndefined();
  });

  it("caps to the newest N items", () => {
    const s = new InMemoryStore(2);
    s.save(item("a", 1));
    s.save(item("b", 2));
    s.save(item("c", 3));
    expect(s.list().map((i) => i.id)).toEqual(["c", "b"]);
  });
});

describe("LocalStorageStore", () => {
  it("persists through a Storage-like backend", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage;
    const s = new LocalStorageStore("test.key", storage);
    s.save(item("a", 1));
    s.save(item("b", 2));
    expect(s.list().map((i) => i.id)).toEqual(["b", "a"]);
    s.remove("a");
    expect(s.get("a")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Write `src/worksheet/store.ts`**

```ts
import type { StoredItem } from "./types";

export interface HistoryStore {
  save(item: StoredItem): void;
  list(): StoredItem[];
  get(id: string): StoredItem | undefined;
  remove(id: string): void;
}

export class InMemoryStore implements HistoryStore {
  private items = new Map<string, StoredItem>();
  constructor(private cap = 50) {}
  save(item: StoredItem): void {
    this.items.set(item.id, item);
    if (this.items.size > this.cap) {
      const sorted = [...this.items.values()].sort((a, b) => a.createdAt - b.createdAt);
      while (this.items.size > this.cap) this.items.delete(sorted.shift()!.id);
    }
  }
  list(): StoredItem[] {
    return [...this.items.values()].sort((a, b) => b.createdAt - a.createdAt);
  }
  get(id: string): StoredItem | undefined {
    return this.items.get(id);
  }
  remove(id: string): void {
    this.items.delete(id);
  }
}

export class LocalStorageStore implements HistoryStore {
  constructor(private key = "oilgas.history", private storage: Storage = (globalThis as any).localStorage) {}
  private read(): StoredItem[] {
    try {
      return JSON.parse(this.storage.getItem(this.key) ?? "[]") as StoredItem[];
    } catch {
      return [];
    }
  }
  private write(items: StoredItem[]): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(items));
    } catch {
      /* quota/unavailable: degrade silently */
    }
  }
  save(item: StoredItem): void {
    const items = this.read().filter((i) => i.id !== item.id);
    items.push(item);
    this.write(items);
  }
  list(): StoredItem[] {
    return this.read().sort((a, b) => b.createdAt - a.createdAt);
  }
  get(id: string): StoredItem | undefined {
    return this.read().find((i) => i.id === id);
  }
  remove(id: string): void {
    this.write(this.read().filter((i) => i.id !== id));
  }
}
```

- [ ] **Step 4: Run → PASS. Commit** — `feat(worksheet): add HistoryStore persistence`

---

### Task 8: Public exports + full verification

**Files:** Create `src/worksheet/index.ts`

- [ ] **Step 1: Write `src/worksheet/index.ts`**

```ts
export { evaluate } from "./worksheet";
export { parseAssignment } from "./parseAssignment";
export { goalSeek } from "./goalSeek";
export { sweep } from "./sweep";
export { runBatch } from "./batch";
export { parseTsv, resultsToTsv } from "./tsv";
export { InMemoryStore, LocalStorageStore } from "./store";
export type { HistoryStore } from "./store";
export type { Binding, WorksheetEntry, Worksheet, EvaluatedEntry, GoalSeekResult, SavedCalc, StoredItem } from "./types";
```

- [ ] **Step 2: Full suite** — `npm_config_cache=/tmp/npm-cache-albert npm test` → all prior 372 + new worksheet tests pass.
- [ ] **Step 3: Typecheck + build** — `npm run typecheck` clean; `npm_config_cache=/tmp/npm-cache-albert npm run build` produces dist.
- [ ] **Step 4: Commit** — `feat(worksheet): expose public worksheet API`

---

## Self-Review

**1. Spec coverage:**
- Worksheet model (value/calc entries, ref chaining, dependency eval, cycle detection) → Task 2 ✅
- Text shortcut (name=value/expr via safeMath) → Task 3 ✅
- Goal-seek (bracket + bisection, typed failures) → Task 4 ✅
- What-if sweep → Task 5 ✅
- Batch over rows → Task 5 ✅
- TSV/Excel parse + format → Task 6 ✅
- Persistence (HistoryStore + InMemory + LocalStorage, cap) → Task 7 ✅
- Operates on Quantity/CalcResult; thin wrappers over CALC_REGISTRY → all tasks ✅

**2. Placeholder scan:** No TBD/TODO; every code step complete.

**3. Type consistency:** `Binding`/`WorksheetEntry`/`Worksheet`/`EvaluatedEntry`/`GoalSeekResult`/`StoredItem` from Task 1 used identically across Tasks 2–8. `evaluate(ws, registry)`, `goalSeek(calcId, baseInputs, field, target, registry, opts?)`, `sweep(calcId, baseInputs, field, from, to, steps, registry)`, `runBatch(calcId, rows, registry)`, `parseTsv(text, fieldOrder, opts?)`, `resultsToTsv(results, opts?)` signatures consistent between plan code and tests. `SAFE_MATH_SYMBOLS` imported from `../brain/parse/safeMath` (exists on main).
