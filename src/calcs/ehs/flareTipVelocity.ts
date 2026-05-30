import type { Calc, CalcInput, CalcResult, Assumption } from "../../core/types";
import { convert } from "../../units/convert";
import { mergeAssumptions } from "../../core/assumptions";

const R = 8314.46; // J/(kmol·K)

const BASE: Assumption[] = [
  { key: "heatCapacityRatio", label: "Heat capacity ratio γ", value: { value: 1.3, unit: "" }, source: "Typical hydrocarbon gas assumption" },
];

export const flareTipVelocity: Calc = {
  id: "flareTipVelocity",
  name: "Flare tip velocity & Mach number",
  requiredInputs: [
    { name: "actualFlowrate", exampleUnit: "m^3/s" },
    { name: "tipDiameter", exampleUnit: "m" },
    { name: "temperature", exampleUnit: "K" },
    { name: "molarMass", exampleUnit: "g/mol" },
  ],
  run(input: CalcInput): CalcResult {
    const assumptions = mergeAssumptions(BASE, input.assumptionOverrides);
    const gamma = assumptions.find((a) => a.key === "heatCapacityRatio")!.value.value;

    const Q = convert(input.inputs.actualFlowrate.value, input.inputs.actualFlowrate.unit, "m^3/s");
    const D = convert(input.inputs.tipDiameter.value, input.inputs.tipDiameter.unit, "m");
    const T = convert(input.inputs.temperature.value, input.inputs.temperature.unit, "K");
    const MW = input.inputs.molarMass.value; // g/mol = kg/kmol numerically

    if (Q < 0) throw new Error("actualFlowrate must be >= 0");
    if (!(D > 0)) throw new Error("tipDiameter must be > 0");
    if (!(T > 0)) throw new Error("temperature must be > 0");
    if (!(MW > 0)) throw new Error("molarMass must be > 0");

    const A = Math.PI * D * D / 4;
    const v = Q / A;

    // Speed of sound: c = √(γ·R·T/MW)  where R in J/(kmol·K), MW in kg/kmol
    const c = Math.sqrt(gamma * R * T / MW);
    const mach = v / c;

    return {
      result: { value: v, unit: "m/s" },
      formula: "v = Q/(π·D²/4);  c = √(γ·R·T/MW);  M = v/c",
      inputs: input.inputs,
      assumptions,
      steps: [
        { label: "Tip area", expression: `A = π·${D}²/4`, result: { value: A, unit: "m^2" } },
        { label: "Tip velocity", expression: `v = ${Q}/${A.toFixed(5)}`, result: { value: v, unit: "m/s" } },
        { label: "Speed of sound", expression: `c = √(${gamma}·${R}·${T}/${MW})`, result: { value: c, unit: "m/s" } },
        { label: "Mach number", expression: `M = ${v.toFixed(4)}/${c.toFixed(2)}`, result: { value: mach, unit: "" } },
      ],
      method: "Continuity equation + isentropic speed of sound",
      trustTier: "computed",
      flags: [],
    };
  },
};
