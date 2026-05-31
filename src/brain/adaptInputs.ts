import type { Calc } from "../core/types";
import type { ResolvedInput } from "./types";

/** Case-insensitive lookup of the first matching name in a provided-inputs map. */
function pick(p: Record<string, ResolvedInput>, ...names: string[]): ResolvedInput | undefined {
  const keys = Object.keys(p);
  for (const n of names) {
    const hit = keys.find((k) => k.toLowerCase() === n.toLowerCase());
    if (hit) return p[hit];
  }
  return undefined;
}

const half = (q: ResolvedInput): ResolvedInput => ({ value: q.value / 2, unit: q.unit });
const twice = (q: ResolvedInput): ResolvedInput => ({ value: q.value * 2, unit: q.unit });

/**
 * Models sometimes copy the catalog's "name(unit)" rendering verbatim as the
 * JSON key (e.g. "length(m)"). Strip a trailing parenthetical so the key
 * matches the calc's bare input name.
 */
function normalizeKeys(provided: Record<string, ResolvedInput>): Record<string, ResolvedInput> {
  const out: Record<string, ResolvedInput> = {};
  for (const [k, v] of Object.entries(provided)) {
    out[k] = v;
    const bare = k.replace(/\s*\(.*\)\s*$/, "").trim();
    if (bare && bare !== k && !(bare in out)) out[bare] = v;
  }
  return out;
}

/**
 * Deterministically fill a calc's required inputs from closely-related
 * quantities the user/LLM supplied, so the LLM only has to EXTRACT stated
 * values — never compute derived ones. All arithmetic (e.g. radius =
 * diameter/2) happens here in code, never in the LLM. Idempotent and
 * non-destructive: only adds missing required inputs, never overwrites.
 */
export function adaptInputs(
  calc: Calc,
  provided: Record<string, ResolvedInput>,
): Record<string, ResolvedInput> {
  const out: Record<string, ResolvedInput> = normalizeKeys(provided);
  for (const { name } of calc.requiredInputs) {
    if (name in out) continue;

    // 1. Case-insensitive direct match + common synonyms.
    const direct =
      pick(out, name) ??
      (name === "diameter" ? pick(out, "id", "innerDiameter", "outsideDiameter", "bore", "dia", "od") : undefined) ??
      (name === "length" ? pick(out, "len", "l", "distance") : undefined);
    if (direct) {
      out[name] = direct;
      continue;
    }

    // 2. Geometric derivations (deterministic; unit preserved).
    if (name === "radius") {
      const d = pick(out, "diameter", "id", "innerDiameter", "outsideDiameter", "bore", "dia", "od");
      if (d) out.radius = half(d);
    } else if (name === "innerRadius") {
      const d = pick(out, "innerDiameter", "id", "bore", "diameter", "dia");
      if (d) out.innerRadius = half(d);
    } else if (name === "outsideDiameter") {
      const r = pick(out, "outsideRadius", "outerRadius");
      if (r) out.outsideDiameter = twice(r);
    } else if (name === "diameter") {
      const r = pick(out, "radius");
      if (r) out.diameter = twice(r);
    }
  }
  return out;
}
