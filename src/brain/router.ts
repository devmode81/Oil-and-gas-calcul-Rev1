import type { Calc } from "../core/types";
import type { LlmRouting, RoutingResult } from "./types";
import { adaptInputs } from "./adaptInputs";

const SYSTEM = `You are an oil & gas engineering assistant. Turn the request into a calculation. You choose the METHOD and identify quantities; a deterministic engine does all arithmetic and unit conversion exactly. You must NOT compute numbers or convert units yourself.

Pick ONE "kind" — strongly prefer giving the user a worked answer:
1. "calc" — when a catalog calc reasonably fits: set "calcId" and "inputs" {name:{value,unit}}. Prefer these (they are validated/standard).
2. "tier4" — when NO catalog calc fits, CONSTRUCT the calculation from first principles. Provide:
   - "formula": a single bare mathjs expression over named variables (NO "x =" prefix, no numbers you computed),
   - "variables": {name:{value,unit}} in the units the user gave (or a clearly stated reasonable assumption),
   - "resultUnit": the unit the answer should be in,
   - "explanation": one sentence naming the method and any assumptions.
   Write the PHYSICS with variables in their natural units (e.g. flowrate in bbl/day, diameter in in, length in m) — the engine converts units exactly. Make reasonable engineering assumptions for minor missing inputs and STATE them; do not refuse.
3. "clarify" — ONLY when a critical quantity is missing and cannot be reasonably assumed.
4. "unsupported" — ONLY if the request is not an engineering/scientific calculation at all.

Input rules (for both calc and tier4):
- Capture EVERY quantity stated (value + unit). JSON keys are BARE names — "length", never "length(m)".
- Pass values in the user's units; do NOT convert units yourself.
- If a calc needs "radius"/"innerRadius" but a diameter/ID/bore was given, pass it as "diameter"/"innerDiameter" — the engine derives the radius. NEVER halve or compute values yourself.
- Treat synonyms as equal: ID/inner diameter/bore ≈ diameter; flowline/pipe/line ≈ cylinder.
- ALWAYS include the "kind" field. Use standard unit strings the engine understands: um (for microns), m, in, ft, L/h, bbl/day, MMscf/day, Pa, psi, "Pa s" (viscosity), m^3/s.

Default to "calc" or "tier4". The user should almost always get a worked answer. Reply with ONLY a JSON object, no prose.`;

export function buildPrompt(query: string, catalogText: string): string {
  return `${SYSTEM}\n\nCATALOG:\n${catalogText}\n\nREQUEST: ${query}\n\nJSON:`;
}

function firstJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

const VALID_KINDS = ["calc", "tier4", "clarify", "unsupported"];

/**
 * Infer the routing kind when the model omits it or mislabels it. Models often
 * provide a valid tier4 payload (formula + variables) without setting kind, or
 * set calcId="unsupported" while still giving a formula. Prefer giving the user
 * a worked answer: a usable formula => tier4; a calcId => calc.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function coerceKind(obj: any): LlmRouting {
  let kind: string | undefined =
    typeof obj.kind === "string" && VALID_KINDS.includes(obj.kind) ? obj.kind : undefined;
  const hasFormula = typeof obj.formula === "string" && obj.formula && obj.variables && typeof obj.variables === "object";
  if (hasFormula && kind !== "calc" && kind !== "clarify") kind = "tier4";
  if (!kind) {
    if (typeof obj.calcId === "string" && obj.calcId && obj.calcId !== "unsupported") kind = "calc";
    else if (typeof obj.clarification === "string" && obj.clarification) kind = "clarify";
    else kind = "unsupported";
  }
  return { ...obj, kind } as LlmRouting;
}

export function parseResponse(raw: string): LlmRouting {
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : raw;
  const extracted = firstJsonObject(candidate);
  if (!extracted) return { kind: "unsupported" };
  try {
    const obj = JSON.parse(extracted);
    if (!obj || typeof obj !== "object") return { kind: "unsupported" };
    return coerceKind(obj);
  } catch {
    return { kind: "unsupported" };
  }
}

export function validate(routing: LlmRouting, registry: Record<string, Calc>): RoutingResult {
  if (routing.kind === "clarify") {
    return { kind: "clarify", question: routing.clarification ?? "Could you clarify the request?", calcId: routing.calcId, missing: routing.missing };
  }
  if (routing.kind === "unsupported") {
    return { kind: "unsupported", message: routing.explanation ?? "That doesn't look like a supported calculation." };
  }
  if (routing.kind === "tier4") {
    if (!routing.formula || !routing.variables) {
      return { kind: "unsupported", message: "Could not construct a formula for that request." };
    }
    return { kind: "tier4", formula: routing.formula, variables: routing.variables, resultUnit: routing.resultUnit ?? "", explanation: routing.explanation };
  }
  // kind === "calc"
  const calc = routing.calcId ? registry[routing.calcId] : undefined;
  if (!calc) return { kind: "unsupported", message: `Unknown calculation: ${routing.calcId ?? "(none)"}.` };
  // Derive canonical inputs (e.g. radius from a supplied diameter/ID) deterministically.
  const provided = adaptInputs(calc, routing.inputs ?? {});
  const missing = calc.requiredInputs.map((i) => i.name).filter((n) => !(n in provided));
  if (missing.length > 0) {
    return { kind: "clarify", question: `I need: ${missing.join(", ")} to run ${calc.name}.`, calcId: calc.id, missing };
  }
  return { kind: "calc", calcId: calc.id, inputs: provided };
}
