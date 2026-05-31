import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

export const spillContainmentVolume: Calc = {
  id: "spillContainmentVolume",
  name: "Spill containment volume (bund)",
  requiredInputs: [
    { name: "length", exampleUnit: "m" },
    { name: "width", exampleUnit: "m" },
    { name: "wallHeight", exampleUnit: "m" },
  ],
  run(input: CalcInput): CalcResult {
    const L = convert(input.inputs.length.value, input.inputs.length.unit, "m");
    const W = convert(input.inputs.width.value, input.inputs.width.unit, "m");
    const H = convert(input.inputs.wallHeight.value, input.inputs.wallHeight.unit, "m");
    const Vf = input.inputs.vesselFootprintVolume
      ? convert(input.inputs.vesselFootprintVolume.value, input.inputs.vesselFootprintVolume.unit, "m^3")
      : 0;

    if (!(L > 0)) throw new Error("length must be > 0");
    if (!(W > 0)) throw new Error("width must be > 0");
    if (!(H > 0)) throw new Error("wallHeight must be > 0");

    const V_bund = L * W * H;
    const V_net = V_bund - Vf;

    return {
      result: { value: V_net, unit: "m^3" },
      formula: "V_net = L·W·H − V_vessel_footprint",
      inputs: input.inputs,
      assumptions: [],
      steps: [
        { label: "Bund gross volume", expression: `V_bund = ${L}·${W}·${H}`, result: { value: V_bund, unit: "m^3" } },
        { label: "Vessel footprint volume", expression: `V_vessel = ${Vf} m³` },
        { label: "Net containment volume", expression: `V_net = ${V_bund}−${Vf}`, result: { value: V_net, unit: "m^3" } },
      ],
      method: "Rectangular bund net volume",
      trustTier: "computed",
      flags: [],
    };
  },
};
