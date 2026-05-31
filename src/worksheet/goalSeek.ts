import type { Calc, Quantity } from "../core/types";
import type { GoalSeekResult } from "./types";

export function goalSeek(
  calcId: string,
  baseInputs: Record<string, Quantity>,
  solveForField: string,
  targetValue: number,
  registry: Record<string, Calc>,
  opts?: { min?: number; max?: number; tol?: number; maxIter?: number },
): GoalSeekResult {
  const calc = registry[calcId];
  if (!calc) return { ok: false, reason: "calc-error" };
  const unit = baseInputs[solveForField]?.unit ?? "";
  const tol = opts?.tol ?? 1e-7;
  const maxIter = Math.min(opts?.maxIter ?? 100, 1000);

  const g = (x: number): number => {
    const inputs: Record<string, Quantity> = { ...baseInputs, [solveForField]: { value: x, unit } };
    const v = calc.run({ inputs }).result.value;
    if (!Number.isFinite(v)) throw new Error("non-finite result");
    return v - targetValue;
  };

  const base = baseInputs[solveForField]?.value ?? 1;
  let lo = opts?.min ?? (base !== 0 ? Math.abs(base) / 1000 : 1e-9);
  let hi = opts?.max ?? (base !== 0 ? Math.abs(base) * 1000 : 1e9);

  let glo: number, ghi: number;
  try {
    glo = g(lo);
    ghi = g(hi);
  } catch {
    return { ok: false, reason: "calc-error" };
  }

  let tries = 0;
  while (glo * ghi > 0 && tries < 60) {
    hi *= 2;
    lo /= 2;
    try {
      glo = g(lo);
      ghi = g(hi);
    } catch {
      return { ok: false, reason: "calc-error" };
    }
    tries++;
  }
  if (glo * ghi > 0) return { ok: false, reason: "no-bracket" };

  for (let i = 0; i < maxIter; i++) {
    const mid = (lo + hi) / 2;
    let gm: number;
    try {
      gm = g(mid);
    } catch {
      return { ok: false, reason: "calc-error" };
    }
    if (Math.abs(gm) < tol || (hi - lo) / 2 < tol) {
      return { ok: true, value: mid, achieved: gm + targetValue, iterations: i + 1 };
    }
    if (glo * gm < 0) {
      hi = mid;
      ghi = gm;
    } else {
      lo = mid;
      glo = gm;
    }
  }
  return { ok: false, reason: "max-iterations" };
}
