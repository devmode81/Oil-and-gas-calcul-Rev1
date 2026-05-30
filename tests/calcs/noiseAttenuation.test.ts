import { describe, it, expect } from "vitest";
import { noiseAttenuation } from "../../src/calcs/ehs/noiseAttenuation";

describe("noiseAttenuation", () => {
  it("benchmark: SPL1=100 dB, r1=1 m, r2=100 m → 60 dB", () => {
    const res = noiseAttenuation.run({
      inputs: {
        sourceLevel: { value: 100, unit: "dB" },
        sourceDistance: { value: 1, unit: "m" },
        targetDistance: { value: 100, unit: "m" },
      },
    });
    expect(res.result.unit).toBe("dB");
    expect(res.result.value).toBeCloseTo(60, 3);
  });

  it("r2=r1 → same SPL as source", () => {
    const res = noiseAttenuation.run({
      inputs: {
        sourceLevel: { value: 85, unit: "dB" },
        sourceDistance: { value: 5, unit: "m" },
        targetDistance: { value: 5, unit: "m" },
      },
    });
    expect(res.result.value).toBeCloseTo(85, 6);
  });

  it("non-SI: distances in feet", () => {
    // r1=1 m=3.28084 ft, r2=100 m=328.084 ft → SPL2=60 dB
    const res = noiseAttenuation.run({
      inputs: {
        sourceLevel: { value: 100, unit: "dB" },
        sourceDistance: { value: 3.28084, unit: "ft" },
        targetDistance: { value: 328.084, unit: "ft" },
      },
    });
    expect(res.result.value).toBeCloseTo(60, 2);
  });

  it("non-SI: distances in km", () => {
    // r1=0.001 km, r2=0.1 km → SPL2 = 100 - 20*log10(100) = 60 dB
    const res = noiseAttenuation.run({
      inputs: {
        sourceLevel: { value: 100, unit: "dB" },
        sourceDistance: { value: 0.001, unit: "km" },
        targetDistance: { value: 0.1, unit: "km" },
      },
    });
    expect(res.result.value).toBeCloseTo(60, 3);
  });

  it("doubling distance reduces SPL by 6 dB", () => {
    const res = noiseAttenuation.run({
      inputs: {
        sourceLevel: { value: 100, unit: "dB" },
        sourceDistance: { value: 10, unit: "m" },
        targetDistance: { value: 20, unit: "m" },
      },
    });
    expect(res.result.value).toBeCloseTo(93.979, 2); // 100 - 20*log10(2) = 93.979
  });

  it("throws on zero sourceDistance", () => {
    expect(() =>
      noiseAttenuation.run({
        inputs: {
          sourceLevel: { value: 100, unit: "dB" },
          sourceDistance: { value: 0, unit: "m" },
          targetDistance: { value: 100, unit: "m" },
        },
      }),
    ).toThrow();
  });

  it("throws on zero targetDistance", () => {
    expect(() =>
      noiseAttenuation.run({
        inputs: {
          sourceLevel: { value: 100, unit: "dB" },
          sourceDistance: { value: 1, unit: "m" },
          targetDistance: { value: 0, unit: "m" },
        },
      }),
    ).toThrow();
  });
});
