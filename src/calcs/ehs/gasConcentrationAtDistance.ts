import type { Calc, CalcInput, CalcResult } from "../../core/types";
import { convert } from "../../units/convert";

// Simplified Pasquill-Gifford Gaussian dispersion (F stability, ground release).
// Ground-level centreline concentration: C = Q / (π·σy·σz·u)
// ppm by volume: ppm = (C_kg_m3 / MW) · 22.4 · 1e6
//   where MW is in g/mol and 22.4 L/mol is the molar volume at STP (0°C).
//
// Dispersion parameters (F stability):
//   σy = 0.22·x^0.78
//   σz = 0.12·x

export const gasConcentrationAtDistance: Calc = {
  id: "gasConcentrationAtDistance",
  name: "Gas concentration at distance (Gaussian)",
  requiredInputs: [
    { name: "releaseRate", exampleUnit: "kg/s" },
    { name: "windSpeed", exampleUnit: "m/s" },
    { name: "distance", exampleUnit: "m" },
    { name: "molarMass", exampleUnit: "g/mol" },
  ],
  run(input: CalcInput): CalcResult {
    const Q = convert(input.inputs.releaseRate.value, input.inputs.releaseRate.unit, "kg/s");
    const u = convert(input.inputs.windSpeed.value, input.inputs.windSpeed.unit, "m/s");
    const x = convert(input.inputs.distance.value, input.inputs.distance.unit, "m");
    const MW = input.inputs.molarMass.value; // g/mol

    if (!(Q > 0)) throw new Error("releaseRate must be > 0");
    if (!(u > 0)) throw new Error("windSpeed must be > 0");
    if (!(x > 0)) throw new Error("distance must be > 0");
    if (!(MW > 0)) throw new Error("molarMass must be > 0");

    // Pasquill-Gifford F-stability dispersion parameters: σy = 0.22·x^0.78, σz = 0.12·x
    const sigmaY = 0.22 * Math.pow(x, 0.78);
    const sigmaZ = 0.12 * x;

    // Ground-level centreline Gaussian concentration (kg/m³), ground release (Hs=0)
    const C_kg = Q / (Math.PI * sigmaY * sigmaZ * u);

    // Convert to ppm by volume: mole_fraction = C_kg_m3 · (22.4 L/mol) / (MW g/mol)
    // ppm = mole_fraction * 1e6
    const ppm = C_kg * 22.4 / MW * 1e6;

    return {
      result: { value: ppm, unit: "ppm" },
      formula: "C = Q/(π·σy·σz·u);  σy=0.22·x^0.78;  σz=0.12·x;  ppm=C·22.4/MW·1e6",
      inputs: input.inputs,
      assumptions: [],
      steps: [
        { label: "σy (F-stability)", expression: `σy = 0.22·${x}^0.78`, result: { value: sigmaY, unit: "m" } },
        { label: "σz (F-stability)", expression: `σz = 0.12·${x}`, result: { value: sigmaZ, unit: "m" } },
        { label: "Concentration (kg/m³)", expression: `C = ${Q}/(π·${sigmaY.toFixed(4)}·${sigmaZ}·${u})`, result: { value: C_kg, unit: "kg/m^3" } },
        { label: "Concentration (ppm)", expression: `ppm = C·22.4/${MW}·1e6`, result: { value: ppm, unit: "ppm" } },
      ],
      method: "Simplified Pasquill-Gifford Gaussian dispersion (F stability, σy=0.22x^0.78, σz=0.12x)",
      reference: "Simplified Pasquill-Gifford Gaussian dispersion (F stability, σy=0.22x^0.78, σz=0.12x)",
      trustTier: "computed",
      flags: [
        {
          severity: "info",
          message:
            "Screening estimate only — F stability, ground release. Use full dispersion modelling for safety-critical decisions.",
        },
      ],
    };
  },
};
