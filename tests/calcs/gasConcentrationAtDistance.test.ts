import { describe, it, expect } from "vitest";
import { gasConcentrationAtDistance } from "../../src/calcs/ehs/gasConcentrationAtDistance";

describe("gasConcentrationAtDistance", () => {
  it("benchmark: Q=1 kg/s, u=2 m/s, x=100 m, MW=30 → 1531 ppm", () => {
    const res = gasConcentrationAtDistance.run({
      inputs: {
        releaseRate: { value: 1, unit: "kg/s" },
        windSpeed: { value: 2, unit: "m/s" },
        distance: { value: 100, unit: "m" },
        molarMass: { value: 30, unit: "g/mol" },
      },
    });
    expect(res.result.unit).toBe("ppm");
    expect(res.result.value).toBeCloseTo(1531, 0);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("Pasquill-Gifford");
    // Should include info flag about screening estimate
    expect(res.flags.length).toBeGreaterThanOrEqual(1);
    expect(res.flags[0].severity).toBe("info");
  });

  it("non-SI: releaseRate in lb/s → same result", () => {
    // 1 kg/s = 2.20462 lb/s
    const res = gasConcentrationAtDistance.run({
      inputs: {
        releaseRate: { value: 2.20462, unit: "lbm/s" },
        windSpeed: { value: 2, unit: "m/s" },
        distance: { value: 100, unit: "m" },
        molarMass: { value: 30, unit: "g/mol" },
      },
    });
    expect(res.result.value).toBeCloseTo(1531, 0);
  });

  it("non-SI: distance in ft → 100 m gives same result", () => {
    // 100 m = 328.084 ft
    const res = gasConcentrationAtDistance.run({
      inputs: {
        releaseRate: { value: 1, unit: "kg/s" },
        windSpeed: { value: 2, unit: "m/s" },
        distance: { value: 328.084, unit: "ft" },
        molarMass: { value: 30, unit: "g/mol" },
      },
    });
    expect(res.result.value).toBeCloseTo(1531, 0);
  });

  it("concentration decreases with distance", () => {
    const near = gasConcentrationAtDistance.run({
      inputs: {
        releaseRate: { value: 1, unit: "kg/s" },
        windSpeed: { value: 2, unit: "m/s" },
        distance: { value: 50, unit: "m" },
        molarMass: { value: 30, unit: "g/mol" },
      },
    });
    const far = gasConcentrationAtDistance.run({
      inputs: {
        releaseRate: { value: 1, unit: "kg/s" },
        windSpeed: { value: 2, unit: "m/s" },
        distance: { value: 200, unit: "m" },
        molarMass: { value: 30, unit: "g/mol" },
      },
    });
    expect(near.result.value).toBeGreaterThan(far.result.value);
  });

  it("throws on zero releaseRate", () => {
    expect(() =>
      gasConcentrationAtDistance.run({
        inputs: {
          releaseRate: { value: 0, unit: "kg/s" },
          windSpeed: { value: 2, unit: "m/s" },
          distance: { value: 100, unit: "m" },
          molarMass: { value: 30, unit: "g/mol" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero windSpeed", () => {
    expect(() =>
      gasConcentrationAtDistance.run({
        inputs: {
          releaseRate: { value: 1, unit: "kg/s" },
          windSpeed: { value: 0, unit: "m/s" },
          distance: { value: 100, unit: "m" },
          molarMass: { value: 30, unit: "g/mol" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero distance", () => {
    expect(() =>
      gasConcentrationAtDistance.run({
        inputs: {
          releaseRate: { value: 1, unit: "kg/s" },
          windSpeed: { value: 2, unit: "m/s" },
          distance: { value: 0, unit: "m" },
          molarMass: { value: 30, unit: "g/mol" },
        },
      }),
    ).toThrow();
  });
});
