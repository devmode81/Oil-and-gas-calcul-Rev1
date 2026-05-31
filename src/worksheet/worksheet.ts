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
