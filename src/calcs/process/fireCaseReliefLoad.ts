import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const fireCaseReliefLoad: Calc = {
  id: "fireCaseReliefLoad",
  name: "Fire case relief load (API 521)",
  requiredInputs: [
    { name: "wettedArea", exampleUnit: "ft^2" },
  ],
  run(input: CalcInput): CalcResult {
    const A = convert(input.inputs.wettedArea.value, input.inputs.wettedArea.unit, "ft^2");

    if (!(A >= 0)) throw new Error("wettedArea must be >= 0");

    // Assumption: environmentFactor F=1.0 (bare vessel, no insulation)
    const F = 1.0;

    // Q = 21000·F·A^0.82  (BTU/hr)
    const Q = 21000 * F * Math.pow(A, 0.82);

    return {
      result: { value: Q, unit: "BTU/hour" },
      formula: "Q = 21000·F·A^0.82",
      inputs: input.inputs,
      assumptions: [
        { key: "environmentFactor", label: "Environment factor F", value: { value: F, unit: "" }, source: "API 521 Table 5 (bare uninsulated vessel)" },
      ],
      steps: [
        { label: "Wetted area", expression: `A = ${A} ft²`, result: { value: A, unit: "ft²" } },
        { label: "A^0.82", expression: `${A}^0.82`, result: { value: Math.pow(A, 0.82), unit: "" } },
        { label: "Heat absorption Q", expression: `Q = 21000·${F}·${Math.pow(A, 0.82).toFixed(2)}`, result: { value: Q, unit: "BTU/hr" } },
      ],
      method: "API 521 fire case heat absorption",
      reference: "API 521 §4.4.13 (fire case)",
      trustTier: "validated",
      flags: [],
    };
  },
};
