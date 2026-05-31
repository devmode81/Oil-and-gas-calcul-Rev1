import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const controlValveCvLiquid: Calc = {
  id: "controlValveCvLiquid",
  name: "Control valve Cv sizing — liquid (IEC 60534)",
  requiredInputs: [
    { name: "flowrate", exampleUnit: "gallon/minute" },
    { name: "specificGravity", exampleUnit: "" },
    { name: "pressureDrop", exampleUnit: "psi" },
  ],
  run(input: CalcInput): CalcResult {
    const Q = convert(input.inputs.flowrate.value, input.inputs.flowrate.unit, "gallon/minute");
    const G = input.inputs.specificGravity.value;
    const dP = convert(input.inputs.pressureDrop.value, input.inputs.pressureDrop.unit, "psi");

    if (!(Q >= 0)) throw new Error("flowrate must be >= 0");
    if (!(G > 0)) throw new Error("specificGravity must be > 0");
    if (!(dP > 0)) throw new Error("pressureDrop must be > 0");

    // Cv = Q·√(G/ΔP)
    const Cv = Q * Math.sqrt(G / dP);

    return {
      result: { value: Cv, unit: "" },
      formula: "Cv = Q·√(G/ΔP)",
      inputs: input.inputs,
      assumptions: [],
      steps: [
        { label: "√(G/ΔP)", expression: `√(${G}/${dP})`, result: { value: Math.sqrt(G / dP), unit: "" } },
        { label: "Cv", expression: `Cv = ${Q}·${Math.sqrt(G / dP).toFixed(5)}`, result: { value: Cv, unit: "" } },
      ],
      method: "IEC 60534 / ISA liquid control valve Cv sizing",
      reference: "IEC 60534 / ISA control valve sizing (liquid)",
      trustTier: "validated",
      flags: [],
    };
  },
};
