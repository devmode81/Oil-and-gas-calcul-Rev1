import { math } from "../units/registry";
import type { CalcResult, SanityFlag } from "../core/types";
import type { RoutingResult } from "./types";
import { SAFE_MATH_SYMBOLS } from "./parse/safeMath";
import { toSigFigs } from "../format/sigfig";

// We evaluate AI-constructed formulas with the SAME unit-extended mathjs
// instance the rest of the app uses (so oilfield units like bbl/day, MMscf,
// psi work). Safety is enforced by the AST allowlist below (verified by the
// security review): a formula may only reference provided variables and
// allowlisted math symbols/functions — never evaluate/parse/import/createUnit,
// assignments, or unknown identifiers.
//
// Strategy: try a UNIT-AWARE evaluation first (dimensionally validated, exact
// conversion to the requested unit). If that fails — usually because the LLM's
// formula is dimensionally inconsistent — fall back to a best-effort SI-
// magnitude evaluation and flag it loudly, so the user still gets a number to
// sanity-check rather than a dead end.

type Tier4 = Extract<RoutingResult, { kind: "tier4" }>;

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

/** Numeric magnitude of a quantity expressed in SI base units (best effort). */
function toSiValue(value: number, unit?: string): number {
  if (!unit || !unit.trim()) return value;
  try {
    const s = math.unit(value, normUnit(unit)).toSI().toString(); // e.g. "0.0001 m"
    const m = s.match(/^\s*(-?[\d.]+(?:[eE][-+]?\d+)?)/);
    return m ? Number(m[1]) : value;
  } catch {
    return value;
  }
}

const VERIFY_FLAG: SanityFlag = {
  severity: "warn",
  message: "AI-derived estimate — verify the method and result before use.",
  reference: "Tier 4",
};

export function evaluateTier4(routing: Tier4): CalcResult {
  // Strip a leading "name =" some models prepend (e.g. "t = L/v").
  let formula = routing.formula.trim();
  const assign = formula.match(/^[A-Za-z_]\w*\s*=\s*([\s\S]+)$/);
  if (assign) formula = assign[1].trim();

  const node = math.parse(formula);
  const allowed = new Set(Object.keys(routing.variables));
  // Security allowlist — runs before any evaluation; violations throw.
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

  const flags: SanityFlag[] = [VERIFY_FLAG];
  let value: number | undefined;
  let unit = routing.resultUnit ?? "";

  // Attempt 1: unit-aware (dimensionally validated, exact conversion).
  try {
    const scope: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(routing.variables)) {
      scope[k] = v.unit && v.unit.trim() ? math.unit(v.value, normUnit(v.unit)) : v.value;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out: any = node.evaluate(scope);
    if (typeof out === "number") {
      value = out;
      unit = routing.resultUnit ?? "";
    } else if (out && typeof out.toNumber === "function") {
      if (routing.resultUnit && routing.resultUnit.trim()) {
        value = out.toNumber(routing.resultUnit);
        unit = routing.resultUnit;
      } else {
        const s = String(out);
        const mt = s.match(/^\s*(-?[\d.]+(?:[eE][-+]?\d+)?)\s*(.*)$/);
        value = mt ? Number(mt[1]) : NaN;
        unit = mt ? mt[2].trim() : "";
      }
    }
  } catch {
    value = undefined; // fall through to SI-magnitude estimate
  }

  // Attempt 2: best-effort SI-magnitude evaluation (flagged).
  if (value === undefined || !Number.isFinite(value)) {
    const scope: Record<string, number> = {};
    for (const [k, v] of Object.entries(routing.variables)) scope[k] = toSiValue(v.value, v.unit);
    const out = node.evaluate(scope);
    if (typeof out !== "number" || !Number.isFinite(out)) {
      throw new Error("Tier-4 formula did not evaluate to a finite number");
    }
    value = out;
    unit = routing.resultUnit ?? "";
    flags.unshift({
      severity: "warn",
      message: `The AI formula's dimensions didn't match ${unit ? `"${unit}"` : "the requested unit"} — this is a best-effort magnitude computed in SI base units. Treat with extra caution and check the formula.`,
      reference: "Tier 4 (dimension check failed)",
    });
  }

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
    flags,
  };
}
