import type { Calc } from "../core/types";
import type { LlmRouting, RoutingResult } from "./types";
import { adaptInputs } from "./adaptInputs";

const SYSTEM = `You route an oil & gas engineer's request to a calculation. You DO NOT do arithmetic.
Choose ONE of:
- kind "calc": pick a calcId from the catalog and fill its inputs as {value, unit}. List any you genuinely cannot fill in "missing".
- kind "tier4": ONLY if no catalog calc fits. Provide a "formula" as a mathjs expression over named "variables" ({value,unit}) plus a "resultUnit". Do NOT compute a number.
- kind "clarify": ask one "clarification" question only when a genuinely required quantity is missing AND cannot be derived from what was said.
- kind "unsupported": if it is not an engineering calculation.

Extracting inputs:
- Capture EVERY quantity the user states (value + unit) and map it to the catalog input names.
- Supply a quantity under the name the user used even if it differs from the catalog. In particular, if a calc lists "radius"/"innerRadius" but the user gave a diameter, inner diameter, ID, or bore, put it under "diameter" (or "innerDiameter") with the user's value — the engine derives the radius = diameter/2 itself. NEVER halve or compute it yourself.
- Treat synonyms as the same quantity: ID/inner diameter/bore ≈ diameter; flowline/pipe/line ≈ a cylinder.
- Do NOT ask the user to clarify something they already gave (e.g. never ask for a radius when a diameter/ID was provided).
- Each input JSON key is the BARE input name only — e.g. "length", never "length(m)". The "(unit)" in the catalog is just a hint; put the unit inside the value object.
- Pass each value in the EXACT unit the user stated (e.g. diameter {"value":4,"unit":"in"}, length {"value":3,"unit":"km"}). Do NOT convert units yourself — the engine converts exactly.

Reply with ONLY a JSON object, no prose.`;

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

export function parseResponse(raw: string): LlmRouting {
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : raw;
  const extracted = firstJsonObject(candidate);
  if (!extracted) return { kind: "unsupported" };
  try {
    const obj = JSON.parse(extracted);
    if (!obj || typeof obj.kind !== "string") return { kind: "unsupported" };
    return obj as LlmRouting;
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
