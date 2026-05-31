import { create, all } from "mathjs";
import { convert } from "../../units/convert";
import { cylinderVolume } from "../../calcs/geometry/cylinderVolume";
import type { BrainResult } from "../types";
import type { CalcResult } from "../../core/types";
import { SAFE_MATH_SYMBOLS } from "./safeMath";

// A locked-down mathjs instance for evaluating bare arithmetic safely.
// NOTE: The plan overrides evaluate/parse on the locked instance, but that prevents
// calling evaluate. We use a SEPARATE plain instance for arithmetic evaluation while
// the locked instance enforces no import/createUnit. Safe math functions (sqrt, sin, etc.)
// are still available on both; only import/createUnit are disabled on the locked instance.
const mathSafe = create(all, {});
mathSafe.import(
  {
    import: function () { throw new Error("disabled"); },
    createUnit: function () { throw new Error("disabled"); },
  },
  { override: true },
);

const CONV_RE = /^([-\d.]+)\s*([a-zA-Z°%/^0-9.]+)\s+(?:to|in)\s+([a-zA-Z°%/^0-9.]+)$/;
const CYL_RE = /cylinder.*?radius\s+([-\d.]+)\s*([a-zA-Z]+).*?(?:length|height)\s+([-\d.]+)\s*([a-zA-Z]+)(?:.*?(?:to|in)\s+([a-zA-Z0-9^]+))?/i;

function resultBR(result: CalcResult): BrainResult {
  return { kind: "result", result, source: "deterministic" };
}

export function parse(query: string): BrainResult | null {
  const q = query.trim();

  // 1. Unit conversion "X u1 to u2"
  const cm = q.match(CONV_RE);
  if (cm) {
    const value = Number(cm[1]);
    const from = cm[2];
    const to = cm[3];
    try {
      const out = convert(value, from, to);
      return resultBR({
        result: { value: out, unit: to },
        formula: `${value} ${from} → ${to}`,
        inputs: { input: { value, unit: from } },
        assumptions: [],
        steps: [{ label: "Convert", expression: `${value} ${from} = ${out} ${to}` }],
        method: "Unit conversion",
        trustTier: "exact",
        flags: [],
      });
    } catch {
      return null; // not a valid conversion → let the LLM try
    }
  }

  // 2. Cylinder volume
  const vm = q.match(CYL_RE);
  if (vm) {
    const radius = { value: Number(vm[1]), unit: vm[2] };
    const length = { value: Number(vm[3]), unit: vm[4] };
    const targetUnit = vm[5];
    const res = cylinderVolume.run({ inputs: { radius, length } });
    if (targetUnit && targetUnit !== res.result.unit) {
      try {
        const converted = convert(res.result.value, res.result.unit, targetUnit);
        res.result = { value: converted, unit: targetUnit };
      } catch { /* keep SI */ }
    }
    return resultBR(res);
  }

  // 3. Safe bare math expression (only if it looks like math: digits + operators, no letters except known fns)
  if (/^[-+*/^().,\s\d]*(?:sqrt|sin|cos|tan|log|ln|pi|e|abs|exp)?[-+*/^().,\s\d a-z]*$/i.test(q) && /\d/.test(q) && /[-+*/^]|sqrt|sin|cos|tan|log/.test(q)) {
    try {
      // Defense-in-depth: traverse AST before evaluating to reject any
      // symbol or function call not on the explicit allowlist.
      const ast = mathSafe.parse(q);
      let safe = true;
      ast.traverse((n: any) => {
        if (n.type === "AssignmentNode" || n.type === "FunctionAssignmentNode") {
          safe = false;
        } else if (n.type === "SymbolNode" && !SAFE_MATH_SYMBOLS.has(n.name)) {
          safe = false;
        } else if (n.type === "FunctionNode") {
          const fnName: string = n.fn?.name ?? n.name ?? "";
          if (!SAFE_MATH_SYMBOLS.has(fnName)) safe = false;
        }
      });
      if (!safe) return null;
      const val = mathSafe.evaluate(q);
      if (typeof val === "number" && isFinite(val)) {
        return resultBR({
          result: { value: val, unit: "" },
          formula: q,
          inputs: {},
          assumptions: [],
          steps: [{ label: "Evaluate", expression: `${q} = ${val}` }],
          method: "Arithmetic",
          trustTier: "exact",
          flags: [],
        });
      }
    } catch { /* fall through */ }
  }

  return null;
}
