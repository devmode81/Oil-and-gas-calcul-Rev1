import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const noiseAttenuation: Calc = {
  id: "noiseAttenuation",
  name: "Noise attenuation (spherical propagation)",
  requiredInputs: [
    { name: "sourceLevel", exampleUnit: "dB" },
    { name: "sourceDistance", exampleUnit: "m" },
    { name: "targetDistance", exampleUnit: "m" },
  ],
  run(input: CalcInput): CalcResult {
    // sourceLevel in dB is dimensionless — pass value through directly
    const SPL1 = input.inputs.sourceLevel.value;
    const r1 = convert(input.inputs.sourceDistance.value, input.inputs.sourceDistance.unit, "m");
    const r2 = convert(input.inputs.targetDistance.value, input.inputs.targetDistance.unit, "m");

    if (!(r1 > 0)) throw new Error("sourceDistance must be > 0");
    if (!(r2 > 0)) throw new Error("targetDistance must be > 0");

    // SPL2 = SPL1 − 20·log10(r2/r1)
    const attenuation = 20 * Math.log10(r2 / r1);
    const SPL2 = SPL1 - attenuation;

    return {
      result: { value: SPL2, unit: "dB" },
      formula: "SPL2 = SPL1 − 20·log₁₀(r2/r1)",
      inputs: input.inputs,
      assumptions: [],
      steps: [
        { label: "Source SPL", expression: `SPL1 = ${SPL1} dB` },
        { label: "Distance ratio", expression: `r2/r1 = ${r2}/${r1}`, result: { value: r2 / r1, unit: "" } },
        { label: "Attenuation", expression: `ΔL = 20·log₁₀(${(r2 / r1).toFixed(4)})`, result: { value: attenuation, unit: "dB" } },
        { label: "SPL at target", expression: `SPL2 = ${SPL1}−${attenuation.toFixed(4)}`, result: { value: SPL2, unit: "dB" } },
      ],
      method: "Inverse square law (spherical propagation)",
      trustTier: "computed",
      flags: [],
    };
  },
};
