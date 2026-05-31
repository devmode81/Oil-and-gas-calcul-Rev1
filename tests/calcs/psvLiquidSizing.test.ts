import { describe, it, expect } from "vitest";
import { psvLiquidSizing } from "../../src/calcs/process/psvLiquidSizing";

describe("psvLiquidSizing", () => {
  // Benchmark: Q=500 gpm, G=0.9, ΔP=200 psi, Kd=0.65 → A≈1.358 in²
  it("benchmark: Q=500 gpm, G=0.9, ΔP=200 psi → A≈1.358 in²", () => {
    const res = psvLiquidSizing.run({
      inputs: {
        flowrate: { value: 500, unit: "gallon/minute" },
        specificGravity: { value: 0.9, unit: "" },
        differentialPressure: { value: 200, unit: "psi" },
      },
    });
    expect(res.result.unit).toBe("in2");
    expect(res.result.value).toBeCloseTo(1.358, 2);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("API 520");
  });

  it("non-SI: flowrate in L/min, deltaP in kPa", () => {
    // 500 gpm = 1892.7 L/min; 200 psi = 1379.0 kPa
    const res = psvLiquidSizing.run({
      inputs: {
        flowrate: { value: 1892.7, unit: "liter/minute" },
        specificGravity: { value: 0.9, unit: "" },
        differentialPressure: { value: 1379.0, unit: "kPa" },
      },
    });
    expect(res.result.value).toBeCloseTo(1.358, 1);
  });

  it("non-SI: flowrate in m³/hr, deltaP in bar", () => {
    // 500 gpm = 113.56 m³/hr; 200 psi = 13.79 bar
    const res = psvLiquidSizing.run({
      inputs: {
        flowrate: { value: 113.56, unit: "m^3/hour" },
        specificGravity: { value: 0.9, unit: "" },
        differentialPressure: { value: 13.79, unit: "bar" },
      },
    });
    expect(res.result.value).toBeCloseTo(1.358, 1);
  });

  it("throws on negative flowrate", () => {
    expect(() =>
      psvLiquidSizing.run({
        inputs: {
          flowrate: { value: -1, unit: "gallon/minute" },
          specificGravity: { value: 0.9, unit: "" },
          differentialPressure: { value: 200, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero differentialPressure", () => {
    expect(() =>
      psvLiquidSizing.run({
        inputs: {
          flowrate: { value: 500, unit: "gallon/minute" },
          specificGravity: { value: 0.9, unit: "" },
          differentialPressure: { value: 0, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero specificGravity", () => {
    expect(() =>
      psvLiquidSizing.run({
        inputs: {
          flowrate: { value: 500, unit: "gallon/minute" },
          specificGravity: { value: 0, unit: "" },
          differentialPressure: { value: 200, unit: "psi" },
        },
      }),
    ).toThrow();
  });
});
