import type { Calc, CalcInput, CalcResult, SanityFlag } from "../../core/types";
import { convert } from "../../units/convert";

export const controlValveCvGas: Calc = {
  id: "controlValveCvGas",
  name: "Control valve Cv sizing — gas subcritical (IEC 60534)",
  requiredInputs: [
    { name: "flowrate", exampleUnit: "scfh" },
    { name: "gasSG", exampleUnit: "" },
    { name: "temperature", exampleUnit: "rankine" },
    { name: "inletPressure", exampleUnit: "psi" },
    { name: "outletPressure", exampleUnit: "psi" },
  ],
  run(input: CalcInput): CalcResult {
    // flowrate: scfh has no mathjs unit — take raw value; units assumed scfh.
    // If the caller supplied any other unit, the value is NOT converted (the
    // formula constant 1360 is baked to scfh), so surface an info flag rather
    // than silently producing a wrong Cv.
    const Q = input.inputs.flowrate.value;
    const flowUnit = input.inputs.flowrate.unit;
    const flags: SanityFlag[] = [];
    if (flowUnit !== "scfh" && flowUnit !== "") {
      flags.push({
        severity: "info",
        message: `flowrate assumed scfh; the supplied unit "${flowUnit}" was not converted (no scfh unit in the engine). Provide flowrate in scfh.`,
        reference: "controlValveCvGas (scfh basis)",
      });
    }
    const G = input.inputs.gasSG.value;
    // Convert temperature to °R: convert to K then ×1.8
    const Tk = convert(input.inputs.temperature.value, input.inputs.temperature.unit, "K");
    const T = Tk * 1.8; // °R
    const P1 = convert(input.inputs.inletPressure.value, input.inputs.inletPressure.unit, "psi");
    const P2 = convert(input.inputs.outletPressure.value, input.inputs.outletPressure.unit, "psi");

    if (!(Q >= 0)) throw new Error("flowrate must be >= 0");
    if (!(G > 0)) throw new Error("gasSG must be > 0");
    if (!(T > 0)) throw new Error("temperature must be > 0");
    if (!(P2 > 0)) throw new Error("outletPressure must be > 0");
    if (!(P1 > P2)) throw new Error("inletPressure must be > outletPressure");

    const dP = P1 - P2;

    // Cv = Q·√(G·T / ((P1+P2)·ΔP)) / 1360
    const Cv = (Q * Math.sqrt((G * T) / ((P1 + P2) * dP))) / 1360;

    return {
      result: { value: Cv, unit: "" },
      formula: "Cv = Q·√(G·T/((P1+P2)·ΔP)) / 1360",
      inputs: input.inputs,
      assumptions: [],
      steps: [
        { label: "ΔP", expression: `P1 − P2 = ${P1} − ${P2}`, result: { value: dP, unit: "psi" } },
        { label: "P1 + P2", expression: `${P1} + ${P2}`, result: { value: P1 + P2, unit: "psi" } },
        { label: "T (°R)", expression: `${Tk} K × 1.8`, result: { value: T, unit: "°R" } },
        { label: "Radicand G·T/((P1+P2)·ΔP)", expression: `${G}·${T}/((${P1 + P2})·${dP})`, result: { value: (G * T) / ((P1 + P2) * dP), unit: "" } },
        { label: "Cv", expression: `Q·√(…)/1360`, result: { value: Cv, unit: "" } },
      ],
      method: "Fisher/IEC 60534 simplified gas Cv sizing (subcritical)",
      reference: "Fisher/IEC 60534 simplified gas sizing (subcritical)",
      trustTier: "validated",
      flags,
    };
  },
};
