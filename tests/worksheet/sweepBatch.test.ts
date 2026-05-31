import { describe, it, expect } from "vitest";
import { sweep } from "../../src/worksheet/sweep";
import { runBatch } from "../../src/worksheet/batch";
import { CALC_REGISTRY } from "../../src/index";

describe("sweep", () => {
  it("varies diameter and returns a decreasing velocity series", () => {
    const s = sweep(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      0.1,
      0.3,
      5,
      CALC_REGISTRY,
    );
    expect(s.length).toBe(5);
    expect(s[0].x).toBeCloseTo(0.1, 6);
    expect(s[4].x).toBeCloseTo(0.3, 6);
    const v0 = "result" in s[0].result && !("error" in s[0].result) ? (s[0].result as any).result.value : NaN;
    const v4 = "result" in s[4].result && !("error" in s[4].result) ? (s[4].result as any).result.value : NaN;
    expect(v0).toBeGreaterThan(v4);
  });
});

describe("runBatch", () => {
  it("runs cylinderVolume over rows and captures a bad row inline", () => {
    const rows = [
      { radius: { value: 1, unit: "m" }, length: { value: 1, unit: "m" } },
      { radius: { value: 0, unit: "m" }, length: { value: 1, unit: "m" } }, // guard: throws -> inline error
    ];
    const out = runBatch("cylinderVolume", rows, CALC_REGISTRY);
    expect(out.length).toBe(2);
    expect("error" in out[1]).toBe(true);
    expect("result" in out[0]).toBe(true);
  });
});
