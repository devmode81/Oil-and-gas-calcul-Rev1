import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const psvLiquidSizing: Calc = {
  id: "psvLiquidSizing",
  name: "PSV liquid sizing (API 520 Pt I)",
  requiredInputs: [
    { name: "flowrate", exampleUnit: "gallon/minute" },
    { name: "specificGravity", exampleUnit: "" },
    { name: "differentialPressure", exampleUnit: "psi" },
  ],
  run(input: CalcInput): CalcResult {
    const Q = convert(input.inputs.flowrate.value, input.inputs.flowrate.unit, "gallon/minute");
    const G = input.inputs.specificGravity.value;
    const dP = convert(input.inputs.differentialPressure.value, input.inputs.differentialPressure.unit, "psi");

    if (!(Q >= 0)) throw new Error("flowrate must be >= 0");
    if (!(G > 0)) throw new Error("specificGravity must be > 0");
    if (!(dP > 0)) throw new Error("differentialPressure must be > 0");

    // Assumptions: Kd=0.65, Kw=1.0, Kc=1.0, Kv=1.0
    const Kd = 0.65;
    const Kw = 1.0;
    const Kc = 1.0;
    const Kv = 1.0;

    // A = Q/(38·Kd·Kw·Kc·Kv)·√(G/ΔP)  (in²)
    const A = (Q / (38 * Kd * Kw * Kc * Kv)) * Math.sqrt(G / dP);

    return {
      result: { value: A, unit: "in2" },
      formula: "A = Q/(38·Kd·Kw·Kc·Kv)·√(G/ΔP)",
      inputs: input.inputs,
      assumptions: [
        { key: "Kd", label: "Discharge coefficient Kd", value: { value: Kd, unit: "" }, source: "API 520 Pt I §4.4 (liquid)" },
        { key: "Kw", label: "Backpressure correction Kw", value: { value: Kw, unit: "" }, source: "API 520 Pt I (conventional spring-loaded)" },
        { key: "Kc", label: "Combination factor Kc", value: { value: Kc, unit: "" }, source: "API 520 Pt I (no rupture disk)" },
        { key: "Kv", label: "Viscosity correction Kv", value: { value: Kv, unit: "" }, source: "API 520 Pt I (assumed low-viscosity liquid)" },
      ],
      steps: [
        { label: "Denominator 38·Kd·Kw·Kc·Kv", expression: `38·${Kd}·${Kw}·${Kc}·${Kv}`, result: { value: 38 * Kd * Kw * Kc * Kv, unit: "" } },
        { label: "√(G/ΔP)", expression: `√(${G}/${dP})`, result: { value: Math.sqrt(G / dP), unit: "" } },
        { label: "Required area", expression: `A = ${Q}/${38 * Kd * Kw * Kc * Kv}·${Math.sqrt(G / dP).toFixed(6)}`, result: { value: A, unit: "in²" } },
      ],
      method: "API 520 Part I liquid PSV sizing",
      reference: "API 520 Pt I (liquid)",
      trustTier: "validated",
      flags: [],
    };
  },
};
