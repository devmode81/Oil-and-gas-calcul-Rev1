import { describe, it, expect } from "vitest";
import { orificeMassFlow } from "../../src/calcs/process/orificeMassFlow";

describe("orificeMassFlow", () => {
  // Benchmark: C=0.6, d=0.05m, D=0.1m, ΔP=5000 Pa, ρ=1000 kg/m³, ε=1.0
  // β=0.5, 1−β⁴=0.9375, qm=(0.6/√0.9375)·(π/4·0.0025)·√(1e7)≈3.847 kg/s
  it("benchmark: C=0.6, d=0.05, D=0.1, ΔP=5000, ρ=1000 → qm≈3.847 kg/s", () => {
    const res = orificeMassFlow.run({
      inputs: {
        dischargeCoeff: { value: 0.6, unit: "" },
        orificeDiameter: { value: 0.05, unit: "m" },
        pipeDiameter: { value: 0.1, unit: "m" },
        deltaP: { value: 5000, unit: "Pa" },
        density: { value: 1000, unit: "kg/m^3" },
      },
    });
    expect(res.result.unit).toBe("kg/s");
    expect(res.result.value).toBeCloseTo(3.847, 2);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("ISO 5167");
  });

  it("non-SI: diameters in mm, deltaP in kPa", () => {
    // d=50mm, D=100mm, deltaP=5 kPa
    const res = orificeMassFlow.run({
      inputs: {
        dischargeCoeff: { value: 0.6, unit: "" },
        orificeDiameter: { value: 50, unit: "mm" },
        pipeDiameter: { value: 100, unit: "mm" },
        deltaP: { value: 5, unit: "kPa" },
        density: { value: 1000, unit: "kg/m^3" },
      },
    });
    expect(res.result.value).toBeCloseTo(3.847, 2);
  });

  it("non-SI: diameters in inches, deltaP in psi, density in lb/ft³", () => {
    // d=0.05m=1.9685 in; D=0.1m=3.937 in; ΔP=5000Pa=0.7252 psi; ρ=1000 kg/m³=62.428 lb/ft³
    const res = orificeMassFlow.run({
      inputs: {
        dischargeCoeff: { value: 0.6, unit: "" },
        orificeDiameter: { value: 1.9685, unit: "inch" },
        pipeDiameter: { value: 3.937, unit: "inch" },
        deltaP: { value: 0.7252, unit: "psi" },
        density: { value: 62.428, unit: "lbm/ft^3" },
      },
    });
    expect(res.result.value).toBeCloseTo(3.847, 1);
  });

  it("throws when d >= D", () => {
    expect(() =>
      orificeMassFlow.run({
        inputs: {
          dischargeCoeff: { value: 0.6, unit: "" },
          orificeDiameter: { value: 0.1, unit: "m" },
          pipeDiameter: { value: 0.1, unit: "m" },
          deltaP: { value: 5000, unit: "Pa" },
          density: { value: 1000, unit: "kg/m^3" },
        },
      }),
    ).toThrow();
  });

  it("throws on non-positive density", () => {
    expect(() =>
      orificeMassFlow.run({
        inputs: {
          dischargeCoeff: { value: 0.6, unit: "" },
          orificeDiameter: { value: 0.05, unit: "m" },
          pipeDiameter: { value: 0.1, unit: "m" },
          deltaP: { value: 5000, unit: "Pa" },
          density: { value: 0, unit: "kg/m^3" },
        },
      }),
    ).toThrow();
  });

  it("throws on C out of range", () => {
    expect(() =>
      orificeMassFlow.run({
        inputs: {
          dischargeCoeff: { value: 1.5, unit: "" },
          orificeDiameter: { value: 0.05, unit: "m" },
          pipeDiameter: { value: 0.1, unit: "m" },
          deltaP: { value: 5000, unit: "Pa" },
          density: { value: 1000, unit: "kg/m^3" },
        },
      }),
    ).toThrow();
  });
});
