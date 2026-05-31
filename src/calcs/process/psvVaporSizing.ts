import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const psvVaporSizing: Calc = {
  id: "psvVaporSizing",
  name: "PSV vapor sizing (API 520 Pt I)",
  requiredInputs: [
    { name: "massFlow", exampleUnit: "lbm/h" },
    { name: "inletPressure", exampleUnit: "psi" },
    { name: "temperature", exampleUnit: "rankine" },
    { name: "zFactor", exampleUnit: "" },
    { name: "molarMass", exampleUnit: "" },
    { name: "heatCapacityRatio", exampleUnit: "" },
  ],
  run(input: CalcInput): CalcResult {
    const W = convert(input.inputs.massFlow.value, input.inputs.massFlow.unit, "lbm/h");
    const P1 = convert(input.inputs.inletPressure.value, input.inputs.inletPressure.unit, "psi");
    // Convert temperature to °R (rankine): convert to K first, then ×1.8
    const Tk = convert(input.inputs.temperature.value, input.inputs.temperature.unit, "K");
    const T = Tk * 1.8; // °R
    const Z = input.inputs.zFactor.value;
    const M = input.inputs.molarMass.value; // lb/lbmol ≡ g/mol
    const k = input.inputs.heatCapacityRatio.value;

    if (!(W >= 0)) throw new Error("massFlow must be >= 0");
    if (!(P1 > 0)) throw new Error("inletPressure must be > 0");
    if (!(T > 0)) throw new Error("temperature must be > 0");
    if (!(M > 0)) throw new Error("molarMass must be > 0");
    if (!(k > 1)) throw new Error("heatCapacityRatio must be > 1");

    // API 520 C factor: C = 520·√(k·(2/(k+1))^((k+1)/(k−1)))
    const C = 520 * Math.sqrt(k * Math.pow(2 / (k + 1), (k + 1) / (k - 1)));

    // Assumptions: Kd=0.975, Kb=1.0, Kc=1.0
    const Kd = 0.975;
    const Kb = 1.0;
    const Kc = 1.0;

    // A = W / (C·Kd·P1·Kb·Kc) · √(T·Z/M)  (in²)
    const A = (W / (C * Kd * P1 * Kb * Kc)) * Math.sqrt((T * Z) / M);

    return {
      result: { value: A, unit: "in2" },
      formula: "A = W/(C·Kd·P1·Kb·Kc)·√(T·Z/M);  C=520·√(k·(2/(k+1))^((k+1)/(k−1)))",
      inputs: input.inputs,
      assumptions: [
        { key: "Kd", label: "Discharge coefficient Kd", value: { value: Kd, unit: "" }, source: "API 520 Pt I §4.3" },
        { key: "Kb", label: "Backpressure correction Kb", value: { value: Kb, unit: "" }, source: "API 520 Pt I (balanced bellows not assumed)" },
        { key: "Kc", label: "Combination factor Kc", value: { value: Kc, unit: "" }, source: "API 520 Pt I (no rupture disk)" },
      ],
      steps: [
        { label: "C factor (API 520)", expression: `C = 520·√(${k}·(2/${k + 1})^(${k + 1}/${k - 1}))`, result: { value: C, unit: "" } },
        { label: "Temperature (°R)", expression: `T = ${Tk} K × 1.8`, result: { value: T, unit: "°R" } },
        { label: "Required area", expression: `A = ${W}/(${C.toFixed(2)}·${Kd}·${P1}·${Kb}·${Kc})·√(${T}·${Z}/${M})`, result: { value: A, unit: "in²" } },
      ],
      method: "API 520 Part I critical/sonic vapor sizing",
      reference: "API 520 Pt I (critical vapor)",
      trustTier: "validated",
      flags: [],
    };
  },
};
