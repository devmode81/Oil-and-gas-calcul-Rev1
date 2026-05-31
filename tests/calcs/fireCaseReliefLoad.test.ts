import { describe, it, expect } from "vitest";
import { fireCaseReliefLoad } from "../../src/calcs/process/fireCaseReliefLoad";

describe("fireCaseReliefLoad", () => {
  // Benchmark: A=500 ft², F=1.0 → 500^0.82=163.39, Q=21000·163.39=3.4312e6 BTU/hr
  it("benchmark: A=500 ft², F=1.0 → Q≈3.431e6 BTU/hr", () => {
    const res = fireCaseReliefLoad.run({
      inputs: {
        wettedArea: { value: 500, unit: "ft^2" },
      },
    });
    expect(res.result.unit).toBe("BTU/hour");
    expect(res.result.value / 1e6).toBeCloseTo(3.431, 2);
    expect(res.trustTier).toBe("validated");
    expect(res.reference).toContain("API 521");
  });

  it("non-SI: wettedArea in m²", () => {
    // 500 ft² = 46.452 m²
    const res = fireCaseReliefLoad.run({
      inputs: {
        wettedArea: { value: 46.452, unit: "m^2" },
      },
    });
    expect(res.result.value / 1e6).toBeCloseTo(3.431, 1);
  });

  it("non-SI: wettedArea in yd²", () => {
    // 500 ft² = 55.556 yd²
    const res = fireCaseReliefLoad.run({
      inputs: {
        wettedArea: { value: 55.556, unit: "yd^2" },
      },
    });
    expect(res.result.value / 1e6).toBeCloseTo(3.431, 1);
  });

  it("throws on negative wettedArea", () => {
    expect(() =>
      fireCaseReliefLoad.run({
        inputs: {
          wettedArea: { value: -1, unit: "ft^2" },
        },
      }),
    ).toThrow();
  });
});
