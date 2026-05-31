import { describe, it, expect } from "vitest";
import { h2sExposureCheck } from "../../src/calcs/ehs/h2sExposureCheck";

describe("h2sExposureCheck", () => {
  it("benchmark: conc=10 ppm → ratio=10.0, ≥1 flag", () => {
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 10, unit: "ppm" },
        exposureTime: { value: 30, unit: "min" },
      },
    });
    expect(res.result.unit).toBe("");
    expect(res.result.value).toBeCloseTo(10.0, 2);
    expect(res.flags.length).toBeGreaterThanOrEqual(1);
  });

  it("conc=10 ppm: flags STEL exceeded (10>5) and above TWA (10>1)", () => {
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 10, unit: "ppm" },
        exposureTime: { value: 30, unit: "min" },
      },
    });
    const messages = res.flags.map((f) => f.message);
    expect(messages.some((m) => m.toLowerCase().includes("stel"))).toBe(true);
    expect(messages.some((m) => m.toLowerCase().includes("twa"))).toBe(true);
    // IDLH = 50 ppm; 10 < 50, so no IDLH flag
    expect(messages.some((m) => m.toLowerCase().includes("idlh"))).toBe(false);
  });

  it("conc=60 ppm: all three flags fire (TWA, STEL, IDLH)", () => {
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 60, unit: "ppm" },
        exposureTime: { value: 15, unit: "min" },
      },
    });
    const messages = res.flags.map((f) => f.message);
    expect(messages.some((m) => m.toLowerCase().includes("idlh"))).toBe(true);
    expect(messages.some((m) => m.toLowerCase().includes("stel"))).toBe(true);
    expect(messages.some((m) => m.toLowerCase().includes("twa"))).toBe(true);
    expect(res.flags.filter((f) => f.severity === "warn").length).toBeGreaterThanOrEqual(2);
  });

  it("conc=0.5 ppm: below TWA, no flags", () => {
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 0.5, unit: "ppm" },
        exposureTime: { value: 480, unit: "min" },
      },
    });
    expect(res.result.value).toBeCloseTo(0.5, 2);
    expect(res.flags.length).toBe(0);
  });

  it("non-SI: exposureTime in hours", () => {
    // 30 min = 0.5 h — should give same ratio=10
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 10, unit: "ppm" },
        exposureTime: { value: 0.5, unit: "h" },
      },
    });
    expect(res.result.value).toBeCloseTo(10.0, 2);
  });

  it("non-SI: exposureTime in s → 1800 s = 30 min", () => {
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: 10, unit: "ppm" },
        exposureTime: { value: 1800, unit: "s" },
      },
    });
    expect(res.result.value).toBeCloseTo(10.0, 2);
  });

  it("ratio equals concentration / TWA", () => {
    const TWA = 1; // ppm
    const conc = 7.5;
    const res = h2sExposureCheck.run({
      inputs: {
        concentration: { value: conc, unit: "ppm" },
        exposureTime: { value: 30, unit: "min" },
      },
    });
    expect(res.result.value).toBeCloseTo(conc / TWA, 5);
  });
});
