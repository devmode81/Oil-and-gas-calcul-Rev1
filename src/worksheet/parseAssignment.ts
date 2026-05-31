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
