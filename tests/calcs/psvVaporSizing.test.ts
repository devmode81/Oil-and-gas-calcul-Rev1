import { describe, it, expect } from "vitest";
import { psvVaporSizing } from "../../src/calcs/process/psvVaporSizing";

describe("psvVaporSizing", () => {
  // Benchmark: W=50000 lb/hr, P1=100 psia, T=600 °R, Z=0.9, M=30, k=1.3, Kd=0.975
  // C=520·√(1.3·(2/2.3)^(2.3/0.3))=346.97, A≈6.27 in²
  it("benchmark: standard inputs → C≈346.97, A≈6.27 in²", () => {
    const res = psvVaporSizing.run({
      inputs: {
        massFlow: { value: 50000, unit: "lbm/h" },
        inletPressure: { value: 100, unit: "psi" },
        temperature: { value: 600, unit: "rankine" },
        zFactor: { value: 0.9, unit: "" },
        molarMass: { value: 30, unit: "" },
        heatCapacityRatio: { value: 1.3, unit: "" },
      },
    });
    expect(res.result.unit).toBe("in2");
    expect(res.result.value).toBeCloseTo(6.27, 1);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("API 520");
  });

  it("non-SI: massFlow in kg/hr, inletPressure in bar → same area", () => {
    // 50000 lbm/hr = 22679.6 kg/hr; 100 psia = 6.8948 bar
    // T in K: 600 °R / 1.8 = 333.33 K → need to pass in rankine equivalent
    // Pass T as kelvin (333.333 K) and P in bar
    const res = psvVaporSizing.run({
      inputs: {
        massFlow: { value: 22679.6, unit: "kg/h" },
        inletPressure: { value: 6.8948, unit: "bar" },
        temperature: { value: 333.333, unit: "K" },
        zFactor: { value: 0.9, unit: "" },
        molarMass: { value: 30, unit: "" },
        heatCapacityRatio: { value: 1.3, unit: "" },
      },
    });
    expect(res.result.value).toBeCloseTo(6.27, 1);
  });

  it("non-SI: temperature in degC, pressure in kPa", () => {
    // T=600°R = 333.33 K = 60.19°C; 100 psia = 689.48 kPa
    const res = psvVaporSizing.run({
      inputs: {
        massFlow: { value: 50000, unit: "lbm/h" },
        inletPressure: { value: 689.48, unit: "kPa" },
        temperature: { value: 60.19, unit: "degC" },
        zFactor: { value: 0.9, unit: "" },
        molarMass: { value: 30, unit: "" },
        heatCapacityRatio: { value: 1.3, unit: "" },
      },
    });
    expect(res.result.value).toBeCloseTo(6.27, 1);
  });

  it("throws on zero massFlow", () => {
    expect(() =>
      psvVaporSizing.run({
        inputs: {
          massFlow: { value: -1, unit: "lbm/h" },
          inletPressure: { value: 100, unit: "psi" },
          temperature: { value: 600, unit: "rankine" },
          zFactor: { value: 0.9, unit: "" },
          molarMass: { value: 30, unit: "" },
          heatCapacityRatio: { value: 1.3, unit: "" },
        },
      }),
    ).toThrow();
  });

  it("throws on non-positive pressure", () => {
    expect(() =>
      psvVaporSizing.run({
        inputs: {
          massFlow: { value: 50000, unit: "lbm/h" },
          inletPressure: { value: 0, unit: "psi" },
          temperature: { value: 600, unit: "rankine" },
          zFactor: { value: 0.9, unit: "" },
          molarMass: { value: 30, unit: "" },
          heatCapacityRatio: { value: 1.3, unit: "" },
        },
      }),
    ).toThrow();
  });

  it("throws on k <= 1", () => {
    expect(() =>
      psvVaporSizing.run({
        inputs: {
          massFlow: { value: 50000, unit: "lbm/h" },
          inletPressure: { value: 100, unit: "psi" },
          temperature: { value: 600, unit: "rankine" },
          zFactor: { value: 0.9, unit: "" },
          molarMass: { value: 30, unit: "" },
          heatCapacityRatio: { value: 1.0, unit: "" },
        },
      }),
    ).toThrow();
  });
});
