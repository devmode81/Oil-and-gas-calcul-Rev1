import type { Calc, CalcInput, CalcResult, Assumption } from "../../core/types";
import { convert } from "../../units/convert";
import { mergeAssumptions } from "../../core/assumptions";

const R = 8314.46; // J/(kmol·K)
const P_ATM = 101325; // Pa

const BASE: Assumption[] = [
  { key: "Cd", label: "Discharge coefficient", value: { value: 0.62, unit: "" }, source: "Typical orifice/relief valve" },
  { key: "heatCapacityRatio", label: "Heat capacity ratio γ", value: { value: 1.3, unit: "" }, source: "Typical hydrocarbon vapour" },
];

export const vaporDepressuringRate: Calc = {
  id: "vaporDepressuringRate",
  name: "Vapour depressuring rate (blowdown)",
  requiredInputs: [
    { name: "pressure", exampleUnit: "Pa" },
    { name: "orificeDiameter", exampleUnit: "m" },
    { name: "temperature", exampleUnit: "K" },
    { name: "molarMass", exampleUnit: "g/mol" },
    { name: "zFactor", exampleUnit: "" },
  ],
  run(input: CalcInput): CalcResult {
    const assumptions = mergeAssumptions(BASE, input.assumptionOverrides);
    const Cd = assumptions.find((a) => a.key === "Cd")!.value.value;
    const gamma = assumptions.find((a) => a.key === "heatCapacityRatio")!.value.value;

    const P = convert(input.inputs.pressure.value, input.inputs.pressure.unit, "Pa");
    const D = convert(input.inputs.orificeDiameter.value, input.inputs.orificeDiameter.unit, "m");
    const T = convert(input.inputs.temperature.value, input.inputs.temperature.unit, "K");
    const MW = input.inputs.molarMass.value; // g/mol = kg/kmol
    const Z = input.inputs.zFactor.value;

    if (!(P > P_ATM)) throw new Error("pressure must be > atmospheric (101325 Pa)");
    if (!(D > 0)) throw new Error("orificeDiameter must be > 0");
    if (!(T > 0)) throw new Error("temperature must be > 0");
    if (!(MW > 0)) throw new Error("molarMass must be > 0");
    if (!(Z > 0)) throw new Error("zFactor must be > 0");

    const A = Math.PI * D * D / 4;

    // Choked flow mass flowrate (API 521):
    // ṁ = Cd·A·P·√(γ·MW/(Z·R·T))·(2/(γ+1))^((γ+1)/(2(γ-1)))
    const sqrtTerm = Math.sqrt((gamma * MW) / (Z * R * T));
    const chokedExponent = (gamma + 1) / (2 * (gamma - 1));
    const chokedFactor = Math.pow(2 / (gamma + 1), chokedExponent);
    const mdot = Cd * A * P * sqrtTerm * chokedFactor;

    return {
      result: { value: mdot, unit: "kg/s" },
      formula: "ṁ = Cd·A·P·√(γ·MW/(Z·R·T))·(2/(γ+1))^((γ+1)/(2(γ-1)))",
      inputs: input.inputs,
      assumptions,
      steps: [
        { label: "Orifice area", expression: `A = π·D²/4 = π·${D}²/4`, result: { value: A, unit: "m^2" } },
        { label: "√ term", expression: `√(γ·MW/(Z·R·T)) = √(${gamma}·${MW}/(${Z}·${R}·${T}))`, result: { value: sqrtTerm, unit: "" } },
        { label: "Choked factor", expression: `(2/(γ+1))^((γ+1)/(2(γ-1)))`, result: { value: chokedFactor, unit: "" } },
        { label: "Mass flowrate", expression: `ṁ = Cd·A·P·√term·chokedFactor`, result: { value: mdot, unit: "kg/s" } },
      ],
      method: "Choked-flow orifice (API 521 blowdown)",
      reference: "API 521 blowdown / choked-flow orifice",
      trustTier: "validated",
      flags: [
        {
          severity: "info",
          message: "Assumes choked flow and single-phase vapour; verify P/P_atm exceeds the critical pressure ratio before use.",
          reference: "API 521",
        },
      ],
    };
  },
};
