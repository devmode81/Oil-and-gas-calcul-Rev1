import { describe, it, expect } from "vitest";
import { combustionCo2Emissions } from "../../src/calcs/ehs/combustionCo2Emissions";

describe("combustionCo2Emissions", () => {
  it("benchmark: methane 1 kg/s → 2.744 kg/s CO₂", () => {
    const res = combustionCo2Emissions.run({
      inputs: {
        fuelMassFlowrate: { value: 1, unit: "kg/s" },
      },
    });
    expect(res.result.unit).toBe("kg/s");
    expect(res.result.value).toBeCloseTo(2.744, 3);
  });

  it("propane (C3H8, n=3, MW=44.1): higher CO₂ ratio", () => {
    // CO₂ ratio = 3 * 44.01 / 44.1 = 2.993
    const res = combustionCo2Emissions.run({
      inputs: {
        fuelMassFlowrate: { value: 1, unit: "kg/s" },
      },
      assumptionOverrides: {
        carbonAtoms: { value: 3, unit: "" },
        hydrogenAtoms: { value: 8, unit: "" },
        molarMassFuel: { value: 44.1, unit: "g/mol" },
      },
    });
    // CO2_rate = 1 * 3 * 44.01 / 44.1 = 2.993 kg/s
    expect(res.result.value).toBeCloseTo(2.993, 2);
  });

  it("non-SI: flowrate in tonne/h", () => {
    // 1 kg/s = 3.6 tonne/h
    const res = combustionCo2Emissions.run({
      inputs: {
        fuelMassFlowrate: { value: 3.6, unit: "tonne/h" },
      },
    });
    expect(res.result.value).toBeCloseTo(2.744, 2);
  });

  it("non-SI: flowrate in lb/s", () => {
    // 1 kg/s = 2.20462 lb/s
    const res = combustionCo2Emissions.run({
      inputs: {
        fuelMassFlowrate: { value: 2.20462, unit: "lbm/s" },
      },
    });
    expect(res.result.value).toBeCloseTo(2.744, 2);
  });

  it("zero flowrate → zero emissions", () => {
    const res = combustionCo2Emissions.run({
      inputs: {
        fuelMassFlowrate: { value: 0, unit: "kg/s" },
      },
    });
    expect(res.result.value).toBeCloseTo(0, 6);
  });

  it("throws on negative flowrate", () => {
    expect(() =>
      combustionCo2Emissions.run({
        inputs: {
          fuelMassFlowrate: { value: -1, unit: "kg/s" },
        },
      }),
    ).toThrow();
  });
});
