import { describe, it, expect } from "vitest";
import { flareTipVelocity } from "../../src/calcs/ehs/flareTipVelocity";

describe("flareTipVelocity", () => {
  it("benchmark: Q=10 m³/s, D=0.5 m, T=600 K, MW=20 → v=50.93 m/s, M=0.0895", () => {
    const res = flareTipVelocity.run({
      inputs: {
        actualFlowrate: { value: 10, unit: "m^3/s" },
        tipDiameter: { value: 0.5, unit: "m" },
        temperature: { value: 600, unit: "K" },
        molarMass: { value: 20, unit: "g/mol" },
      },
    });
    expect(res.result.unit).toBe("m/s");
    expect(res.result.value).toBeCloseTo(50.93, 1);
    const machStep = res.steps.find((s) => s.label.toLowerCase().includes("mach"));
    expect(machStep?.result?.value).toBeCloseTo(0.0895, 3);
  });

  it("non-SI: flowrate in m³/min → 10 m³/s equivalent", () => {
    // 10 m³/s = 600 m³/min
    const res = flareTipVelocity.run({
      inputs: {
        actualFlowrate: { value: 600, unit: "m^3/min" },
        tipDiameter: { value: 0.5, unit: "m" },
        temperature: { value: 600, unit: "K" },
        molarMass: { value: 20, unit: "g/mol" },
      },
    });
    expect(res.result.value).toBeCloseTo(50.93, 1);
  });

  it("non-SI: diameter in inches", () => {
    // 0.5 m = 19.685 inches
    const res = flareTipVelocity.run({
      inputs: {
        actualFlowrate: { value: 10, unit: "m^3/s" },
        tipDiameter: { value: 19.685, unit: "inch" },
        temperature: { value: 600, unit: "K" },
        molarMass: { value: 20, unit: "g/mol" },
      },
    });
    expect(res.result.value).toBeCloseTo(50.93, 1);
  });

  it("non-SI: temperature in °C", () => {
    // 600 K = 326.85 °C
    const res = flareTipVelocity.run({
      inputs: {
        actualFlowrate: { value: 10, unit: "m^3/s" },
        tipDiameter: { value: 0.5, unit: "m" },
        temperature: { value: 326.85, unit: "degC" },
        molarMass: { value: 20, unit: "g/mol" },
      },
    });
    expect(res.result.value).toBeCloseTo(50.93, 1);
  });

  it("overriding heatCapacityRatio changes Mach", () => {
    const res = flareTipVelocity.run({
      inputs: {
        actualFlowrate: { value: 10, unit: "m^3/s" },
        tipDiameter: { value: 0.5, unit: "m" },
        temperature: { value: 600, unit: "K" },
        molarMass: { value: 20, unit: "g/mol" },
      },
      assumptionOverrides: { heatCapacityRatio: { value: 1.4, unit: "" } },
    });
    const machStep = res.steps.find((s) => s.label.toLowerCase().includes("mach"));
    expect(machStep?.result?.value).not.toBeCloseTo(0.0895, 3);
  });

  it("throws on zero diameter", () => {
    expect(() =>
      flareTipVelocity.run({
        inputs: {
          actualFlowrate: { value: 10, unit: "m^3/s" },
          tipDiameter: { value: 0, unit: "m" },
          temperature: { value: 600, unit: "K" },
          molarMass: { value: 20, unit: "g/mol" },
        },
      }),
    ).toThrow();
  });

  it("throws on negative flowrate", () => {
    expect(() =>
      flareTipVelocity.run({
        inputs: {
          actualFlowrate: { value: -1, unit: "m^3/s" },
          tipDiameter: { value: 0.5, unit: "m" },
          temperature: { value: 600, unit: "K" },
          molarMass: { value: 20, unit: "g/mol" },
        },
      }),
    ).toThrow();
  });
});
