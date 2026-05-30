import type { Calc, CalcInput, CalcResult, SanityFlag } from "../../core/types";
import { convert } from "../../units/convert";

// H₂S exposure thresholds (OSHA/NIOSH values, assumption defaults)
const TWA_PPM = 1;    // 8-hour time-weighted average (OSHA PEL)
const STEL_PPM = 5;   // 15-minute short-term exposure limit
const IDLH_PPM = 50;  // Immediately dangerous to life and health (NIOSH)

export const h2sExposureCheck: Calc = {
  id: "h2sExposureCheck",
  name: "H₂S exposure check",
  requiredInputs: [
    { name: "concentration", exampleUnit: "ppm" },
    { name: "exposureTime", exampleUnit: "min" },
  ],
  run(input: CalcInput): CalcResult {
    // concentration in ppm (dimensionless ratio — mathjs has no ppm unit)
    const conc = input.inputs.concentration.value; // ppm
    // exposureTime is only used for context; ratio is vs TWA regardless of time
    const t_min = convert(input.inputs.exposureTime.value, input.inputs.exposureTime.unit, "min");

    if (!(conc >= 0)) throw new Error("concentration must be >= 0");
    if (!(t_min > 0)) throw new Error("exposureTime must be > 0");

    const ratio = conc / TWA_PPM;

    const flags: SanityFlag[] = [];

    // Check all thresholds independently (multiple flags can fire)
    if (conc > IDLH_PPM) {
      flags.push({
        severity: "warn",
        message: "IDLH exceeded: immediate danger to life and health",
        reference: "NIOSH IDLH 50 ppm",
      });
    }
    if (conc > STEL_PPM) {
      flags.push({
        severity: "warn",
        message: "STEL (5 ppm, 15 min) exceeded",
        reference: "OSHA STEL 5 ppm",
      });
    }
    if (conc > TWA_PPM) {
      flags.push({
        severity: "info",
        message: "Above 8-hour TWA (1 ppm)",
        reference: "OSHA PEL TWA 1 ppm",
      });
    }

    return {
      result: { value: ratio, unit: "" },
      formula: "ratio = concentration / TWA_ppm",
      inputs: input.inputs,
      assumptions: [
        { key: "TWA", label: "8-hour TWA", value: { value: TWA_PPM, unit: "ppm" }, source: "OSHA PEL" },
        { key: "STEL", label: "15-min STEL", value: { value: STEL_PPM, unit: "ppm" }, source: "OSHA" },
        { key: "IDLH", label: "IDLH", value: { value: IDLH_PPM, unit: "ppm" }, source: "NIOSH" },
      ],
      steps: [
        { label: "Concentration", expression: `C = ${conc} ppm` },
        { label: "Exposure time", expression: `t = ${t_min} min` },
        { label: "TWA", expression: `TWA = ${TWA_PPM} ppm` },
        { label: "Exposure ratio", expression: `ratio = ${conc}/${TWA_PPM}`, result: { value: ratio, unit: "" } },
      ],
      method: "OSHA/NIOSH H₂S exposure threshold comparison",
      trustTier: "computed",
      flags,
    };
  },
};
