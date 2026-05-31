import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const orificeMassFlow: Calc = {
  id: "orificeMassFlow",
  name: "Orifice mass flowrate (ISO 5167)",
  requiredInputs: [
    { name: "dischargeCoeff", exampleUnit: "" },
    { name: "orificeDiameter", exampleUnit: "m" },
    { name: "pipeDiameter", exampleUnit: "m" },
    { name: "deltaP", exampleUnit: "Pa" },
    { name: "density", exampleUnit: "kg/m^3" },
  ],
  run(input: CalcInput): CalcResult {
    const C = input.inputs.dischargeCoeff.value;
    const d = convert(input.inputs.orificeDiameter.value, input.inputs.orificeDiameter.unit, "m");
    const D = convert(input.inputs.pipeDiameter.value, input.inputs.pipeDiameter.unit, "m");
    const dP = convert(input.inputs.deltaP.value, input.inputs.deltaP.unit, "Pa");
    const rho = convert(input.inputs.density.value, input.inputs.density.unit, "kg/m^3");

    if (!(C > 0 && C < 1)) throw new Error("dischargeCoeff must be in (0, 1)");
    if (!(d > 0 && d < D)) throw new Error("orificeDiameter must be > 0 and < pipeDiameter");
    if (!(dP >= 0)) throw new Error("deltaP must be >= 0");
    if (!(rho > 0)) throw new Error("density must be > 0");

    // Assumption: expansibility ε = 1.0 (liquid or incompressible gas)
    const epsilon = 1.0;

    const beta = d / D;
    const beta4 = beta * beta * beta * beta;
    const A_orifice = (Math.PI / 4) * d * d;

    // qm = (C/√(1−β⁴))·ε·(π/4)·d²·√(2·ΔP·ρ)
    const qm = (C / Math.sqrt(1 - beta4)) * epsilon * A_orifice * Math.sqrt(2 * dP * rho);

    return {
      result: { value: qm, unit: "kg/s" },
      formula: "qm = (C/√(1−β⁴))·ε·(π/4)·d²·√(2·ΔP·ρ)",
      inputs: input.inputs,
      assumptions: [
        { key: "expansibility", label: "Expansibility factor ε", value: { value: epsilon, unit: "" }, source: "ISO 5167 (incompressible flow; ε=1 for liquids)" },
      ],
      steps: [
        { label: "β = d/D", expression: `${d}/${D}`, result: { value: beta, unit: "" } },
        { label: "1−β⁴", expression: `1 − ${beta}⁴`, result: { value: 1 - beta4, unit: "" } },
        { label: "Orifice area (π/4)·d²", expression: `(π/4)·${d}²`, result: { value: A_orifice, unit: "m²" } },
        { label: "√(2·ΔP·ρ)", expression: `√(2·${dP}·${rho})`, result: { value: Math.sqrt(2 * dP * rho), unit: "kg/(m²·s)" } },
        { label: "Mass flowrate qm", expression: "qm = (C/√(1−β⁴))·ε·A·√(2·ΔP·ρ)", result: { value: qm, unit: "kg/s" } },
      ],
      method: "ISO 5167 orifice plate metering",
      reference: "ISO 5167 orifice metering",
      trustTier: "validated",
      flags: [],
    };
  },
};
