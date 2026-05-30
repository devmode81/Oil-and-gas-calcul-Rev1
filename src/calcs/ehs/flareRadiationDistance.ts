import type { Calc, CalcInput, CalcResult, Assumption } from "../../core/types";
import { convert } from "../../units/convert";
import { mergeAssumptions } from "../../core/assumptions";

const BASE: Assumption[] = [
  { key: "fractionRadiated", label: "Fraction of heat radiated", value: { value: 0.2, unit: "" }, source: "Typical hydrocarbon flare assumption" },
  { key: "transmissivity", label: "Atmospheric transmissivity", value: { value: 1.0, unit: "" }, source: "Conservative assumption (no atmospheric absorption)" },
];

export const flareRadiationDistance: Calc = {
  id: "flareRadiationDistance",
  name: "Flare radiation exclusion distance",
  requiredInputs: [
    { name: "heatRelease", exampleUnit: "W" },
    { name: "allowableRadiation", exampleUnit: "W/m^2" },
  ],
  run(input: CalcInput): CalcResult {
    const assumptions = mergeAssumptions(BASE, input.assumptionOverrides);
    const F = assumptions.find((a) => a.key === "fractionRadiated")!.value.value;
    const tau = assumptions.find((a) => a.key === "transmissivity")!.value.value;

    const Q = convert(input.inputs.heatRelease.value, input.inputs.heatRelease.unit, "W");
    const K = convert(input.inputs.allowableRadiation.value, input.inputs.allowableRadiation.unit, "W/m^2");

    if (!(Q >= 0)) throw new Error("heatRelease must be >= 0");
    if (!(K > 0)) throw new Error("allowableRadiation must be > 0");

    const r = Math.sqrt((tau * F * Q) / (4 * Math.PI * K));

    return {
      result: { value: r, unit: "m" },
      formula: "r = √(τ·F·Q / (4π·K))",
      inputs: input.inputs,
      assumptions,
      steps: [
        { label: "Heat release", expression: `Q = ${Q} W` },
        { label: "Allowable radiation", expression: `K = ${K} W/m²` },
        { label: "Fraction radiated", expression: `F = ${F}` },
        { label: "Transmissivity", expression: `τ = ${tau}` },
        { label: "Exclusion radius", expression: `r = √(${tau}·${F}·${Q}/(4π·${K}))`, result: { value: r, unit: "m" } },
      ],
      method: "API 521 point-source radiation model",
      reference: "API 521 §5.4 flare radiation",
      trustTier: "validated",
      flags: [],
    };
  },
};
