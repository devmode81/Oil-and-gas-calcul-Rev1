import type { Calc, Quantity, CalcResult } from "../core/types";

export function runBatch(
  calcId: string,
  rows: Record<string, Quantity>[],
  registry: Record<string, Calc>,
): (CalcResult | { error: string })[] {
  const calc = registry[calcId];
  if (!calc) throw new Error(`unknown calc: ${calcId}`);
  return rows.map((r) => {
    try {
      return calc.run({ inputs: r });
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  });
}
