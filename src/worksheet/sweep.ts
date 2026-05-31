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
