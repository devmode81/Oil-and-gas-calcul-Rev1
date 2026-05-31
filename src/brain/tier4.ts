import { create, all, type MathJsInstance } from "mathjs";
import type { CalcResult } from "../core/types";
import type { RoutingResult } from "./types";

// NOTE: Same approach as deterministicParser — we disable import/createUnit but NOT
// evaluate/parse, since we need those. The symbol-traversal guard below rejects
// unknown identifiers (like `process`) before evaluation happens.
const m: MathJsInstance = create(all, {});
m.import(
  {
    import: () => { throw new Error("disabled"); },
    createUnit: () => { throw new Error("disabled"); },
  },
  { override: true },
);

type Tier4 = Extract<RoutingResult, { kind: "tier4" }>;

export function evaluateTier4(routing: Tier4): CalcResult {
  const scope: Record<string, number> = {};
  for (const [k, v] of Object.entries(routing.variables)) scope[k] = v.value;

  // Parse and ensure every symbol used is a provided variable or an allowed math constant/function.
  const node = m.parse(routing.formula);
  const allowed = new Set(Object.keys(scope));
  node.traverse((n: any) => {
    if (n.type === "AssignmentNode" || n.type === "FunctionAssignmentNode") {
      throw new Error("assignments are not allowed in Tier-4 formulas");
    }
    if (n.type === "SymbolNode") {
      const name: string = n.name;
      // allow if it's a provided variable or a known math symbol (pi, e, sqrt, sin, ...)
      const isMath = (m as any)[name] !== undefined;
      if (!allowed.has(name) && !isMath) {
        throw new Error(`unknown symbol in formula: ${name}`);
      }
    }
  });

  const value = node.evaluate(scope);
  if (typeof value !== "number" || !isFinite(value)) {
    throw new Error("Tier-4 formula did not evaluate to a finite number");
  }

  return {
    result: { value, unit: routing.resultUnit },
    formula: routing.formula,
    inputs: Object.fromEntries(Object.entries(routing.variables)),
    assumptions: [],
    steps: [{ label: "AI-constructed formula", expression: `${routing.formula} = ${value}`, result: { value, unit: routing.resultUnit } }],
    method: "AI-derived (Tier 4)",
    trustTier: "ai-estimate",
    flags: [{ severity: "warn", message: "AI-derived estimate — verify the method and result before use.", reference: "Tier 4" }],
  };
}
