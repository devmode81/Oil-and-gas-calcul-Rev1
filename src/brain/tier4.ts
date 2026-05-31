import { math } from "../units/registry";
import type { CalcResult } from "../core/types";
import type { RoutingResult } from "./types";
import { SAFE_MATH_SYMBOLS } from "./parse/safeMath";
import { toSigFigs } from "../format/sigfig";

// We evaluate AI-constructed formulas with the SAME unit-extended mathjs
// instance the rest of the app uses (so oilfield units like bbl/day, MMscf,
// psi work). Safety is enforced by the AST allowlist below (verified by the
// security review): the formula may only reference provided variables and
// allowlisted math symbols/functions — never evaluate/parse/import/createUnit,
// assignments, or unknown identifiers. Unit conversion is done by the engine,
// not the LLM: each variable enters the scope as a unit-aware quantity.

type Tier4 = Extract<RoutingResult, { kind: "tier4" }>;

// Common unit-string aliases the model may emit that mathjs doesn't recognise.
const UNIT_ALIASES: Record<string, string> = {
  micron: "um", microns: "um", micrometer: "um", micrometre: "um",
  sec: "s", secs: "s", hr: "h", hrs: "h", hour: "h", hours: "h",
  lph: "L/h", "l/h": "L/h", bpd: "bbl/day", mmscfd: "MMscf/day",
  cp: "cP", "pa-s": "Pa s", "pa.s": "Pa s",
};
function normUnit(u: string): string {
  const t = u.trim();
  return UNIT_ALIASES[t.toLowerCase()] ?? t;
}

export function evaluateTier4(routing: Tier4): CalcResult {
  // Strip a leading "name =" that some models prepend (e.g. "t = L/v").
  let formula = routing.formula.trim();
  const assign = formula.match(/^[A-Za-z_]\w*\s*=\s*([\s\S]+)$/);
  if (assign) formula = assign[1].trim();

  // Build the scope: unit-aware where a unit is given, plain number otherwise.
  const scope: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(routing.variables)) {
    if (v.unit && v.unit.trim() !== "") {
      // A non-empty unit is dimensionally significant — do NOT silently fall
      // back to a plain number (that would mis-scale the result). Normalise
      // common aliases; throw on a genuinely unrecognised unit.
      try {
        scope[k] = math.unit(v.value, normUnit(v.unit));
      } catch {
        throw new Error(`Tier-4: unrecognised unit "${v.unit}" for variable "${k}"`);
      }
    } else {
      scope[k] = v.value;
    }
  }

  const node = math.parse(formula);
  const allowed = new Set(Object.keys(scope));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  node.traverse((n: any) => {
    if (n.type === "AssignmentNode" || n.type === "FunctionAssignmentNode") {
      throw new Error("assignments are not allowed in Tier-4 formulas");
    }
    if (n.type === "SymbolNode") {
      const name: string = n.name;
      if (!allowed.has(name) && !SAFE_MATH_SYMBOLS.has(name)) {
        throw new Error(`unknown symbol in formula: ${name}`);
      }
    }
    if (n.type === "FunctionNode") {
      const fnName: string = n.fn?.name ?? n.name ?? "";
      if (!SAFE_MATH_SYMBOLS.has(fnName)) {
        throw new Error(`disallowed function call in formula: ${fnName}`);
      }
    }
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any = node.evaluate(scope);
  let value: number;
  let unit: string;
  if (typeof out === "number") {
    value = out;
    unit = routing.resultUnit ?? "";
  } else if (out && typeof out.toNumber === "function") {
    // mathjs Unit
    if (routing.resultUnit && routing.resultUnit.trim() !== "") {
      value = out.toNumber(routing.resultUnit); // exact conversion to requested unit
      unit = routing.resultUnit;
    } else {
      const s = String(out);
      const mt = s.match(/^\s*(-?[\d.]+(?:[eE][-+]?\d+)?)\s*(.*)$/);
      value = mt ? Number(mt[1]) : NaN;
      unit = mt ? mt[2].trim() : "";
    }
  } else {
    throw new Error("Tier-4 formula did not evaluate to a number or quantity");
  }
  if (!Number.isFinite(value)) throw new Error("Tier-4 result is not a finite number");

  return {
    result: { value, unit },
    formula,
    inputs: Object.fromEntries(Object.entries(routing.variables)),
    assumptions: [],
    steps: [
      {
        label: "AI-constructed formula",
        expression: `${formula} = ${toSigFigs(value, 6)}${unit ? " " + unit : ""}`,
        result: { value, unit },
      },
    ],
    method: "AI-derived (Tier 4)",
    trustTier: "ai-estimate",
    flags: [{ severity: "warn", message: "AI-derived estimate — verify the method and result before use.", reference: "Tier 4" }],
  };
}
