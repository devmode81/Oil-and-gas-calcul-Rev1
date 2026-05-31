import { describe, it, expect } from "vitest";
import { controlValveCvLiquid } from "../../src/calcs/process/controlValveCvLiquid";

describe("controlValveCvLiquid", () => {
  // Benchmark: Q=100 gpm, G=1.0, ΔP=25 psi → Cv=100·√(1/25)=20.0
  it("benchmark: Q=100 gpm, G=1.0, ΔP=25 psi → Cv=20.0", () => {
    const res = controlValveCvLiquid.run({
      inputs: {
        flowrate: { value: 100, unit: "gallon/minute" },
        specificGravity: { value: 1.0, unit: "" },
        pressureDrop: { value: 25, unit: "psi" },
      },
    });
    expect(res.result.unit).toBe("");
    expect(res.result.value).toBeCloseTo(20.0, 2);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("IEC 60534");
  });

  it("non-SI: flowrate in L/min, pressureDrop in kPa", () => {
    // 100 gpm = 378.54 L/min; 25 psi = 172.37 kPa
    const res = controlValveCvLiquid.run({
      inputs: {
        flowrate: { value: 378.54, unit: "liter/minute" },
        specificGravity: { value: 1.0, unit: "" },
        pressureDrop: { value: 172.37, unit: "kPa" },
      },
    });
    expect(res.result.value).toBeCloseTo(20.0, 1);
  });

  it("non-SI: flowrate in m³/hr, pressureDrop in bar", () => {
    // 100 gpm = 22.712 m³/hr; 25 psi = 1.7237 bar
    const res = controlValveCvLiquid.run({
      inputs: {
        flowrate: { value: 22.712, unit: "m^3/hour" },
        specificGravity: { value: 1.0, unit: "" },
        pressureDrop: { value: 1.7237, unit: "bar" },
      },
    });
    expect(res.result.value).toBeCloseTo(20.0, 1);
  });

  it("throws on negative flowrate", () => {
    expect(() =>
      controlValveCvLiquid.run({
        inputs: {
          flowrate: { value: -1, unit: "gallon/minute" },
          specificGravity: { value: 1.0, unit: "" },
          pressureDrop: { value: 25, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero pressureDrop", () => {
    expect(() =>
      controlValveCvLiquid.run({
        inputs: {
          flowrate: { value: 100, unit: "gallon/minute" },
          specificGravity: { value: 1.0, unit: "" },
          pressureDrop: { value: 0, unit: "psi" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero specificGravity", () => {
    expect(() =>
      controlValveCvLiquid.run({
        inputs: {
          flowrate: { value: 100, unit: "gallon/minute" },
          specificGravity: { value: 0, unit: "" },
          pressureDrop: { value: 25, unit: "psi" },
        },
      }),
    ).toThrow();
  });
});
