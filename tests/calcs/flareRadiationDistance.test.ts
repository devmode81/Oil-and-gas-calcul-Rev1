import { describe, it, expect } from "vitest";
import { flareRadiationDistance } from "../../src/calcs/ehs/flareRadiationDistance";

describe("flareRadiationDistance", () => {
  it("benchmark: Q=1e6 W, K=1600, F=0.2, τ=1.0 → r=3.154 m", () => {
    const res = flareRadiationDistance.run({
      inputs: {
        heatRelease: { value: 1e6, unit: "W" },
        allowableRadiation: { value: 1600, unit: "W/m^2" },
      },
    });
    expect(res.result.unit).toBe("m");
    expect(res.result.value).toBeCloseTo(3.154, 2);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("API 521");
  });

  it("non-SI: heatRelease in BTU/hr → same result", () => {
    // 1e6 W = 3412141.6 BTU/hr
    const res = flareRadiationDistance.run({
      inputs: {
        heatRelease: { value: 3412141.6, unit: "BTU/hr" },
        allowableRadiation: { value: 1600, unit: "W/m^2" },
      },
    });
    expect(res.result.value).toBeCloseTo(3.154, 1);
  });

  it("non-SI: allowableRadiation in BTU/(ft^2 hr) → same result", () => {
    // 1600 W/m^2 = 507.1 BTU/(ft^2 hr)
    const res = flareRadiationDistance.run({
      inputs: {
        heatRelease: { value: 1e6, unit: "W" },
        allowableRadiation: { value: 507.1, unit: "BTU / (ft^2 hr)" },
      },
    });
    expect(res.result.value).toBeCloseTo(3.154, 0);
  });

  it("throws on negative heatRelease", () => {
    expect(() =>
      flareRadiationDistance.run({
        inputs: {
          heatRelease: { value: -1, unit: "W" },
          allowableRadiation: { value: 1600, unit: "W/m^2" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero allowableRadiation", () => {
    expect(() =>
      flareRadiationDistance.run({
        inputs: {
          heatRelease: { value: 1e6, unit: "W" },
          allowableRadiation: { value: 0, unit: "W/m^2" },
        },
      }),
    ).toThrow();
  });

  it("overriding fractionRadiated changes result", () => {
    const res = flareRadiationDistance.run({
      inputs: {
        heatRelease: { value: 1e6, unit: "W" },
        allowableRadiation: { value: 1600, unit: "W/m^2" },
      },
      assumptionOverrides: { fractionRadiated: { value: 0.4, unit: "" } },
    });
    // r = sqrt(1.0 * 0.4 * 1e6 / (4*pi*1600)) = sqrt(400000/20106) = sqrt(19.89) = 4.46
    expect(res.result.value).toBeCloseTo(4.461, 1);
  });
});
