import { describe, it, expect } from "vitest";
import { spillContainmentVolume } from "../../src/calcs/ehs/spillContainmentVolume";

describe("spillContainmentVolume", () => {
  it("benchmark: L=10, W=8, H=0.5, V_vessel=2 → 38 m³", () => {
    const res = spillContainmentVolume.run({
      inputs: {
        length: { value: 10, unit: "m" },
        width: { value: 8, unit: "m" },
        wallHeight: { value: 0.5, unit: "m" },
        vesselFootprintVolume: { value: 2, unit: "m^3" },
      },
    });
    expect(res.result.unit).toBe("m^3");
    expect(res.result.value).toBeCloseTo(38, 3);
  });

  it("no vessel footprint → V = L·W·H = 40 m³", () => {
    const res = spillContainmentVolume.run({
      inputs: {
        length: { value: 10, unit: "m" },
        width: { value: 8, unit: "m" },
        wallHeight: { value: 0.5, unit: "m" },
      },
    });
    expect(res.result.value).toBeCloseTo(40, 3);
  });

  it("non-SI: dimensions in feet", () => {
    // L=10m=32.808ft, W=8m=26.247ft, H=0.5m=1.6404ft
    // V=10*8*0.5=40 m³ (no vessel)
    const res = spillContainmentVolume.run({
      inputs: {
        length: { value: 32.808, unit: "ft" },
        width: { value: 26.247, unit: "ft" },
        wallHeight: { value: 1.6404, unit: "ft" },
      },
    });
    expect(res.result.value).toBeCloseTo(40, 1);
  });

  it("non-SI: vessel footprint in ft³", () => {
    // 2 m³ = 70.629 ft³
    const res = spillContainmentVolume.run({
      inputs: {
        length: { value: 10, unit: "m" },
        width: { value: 8, unit: "m" },
        wallHeight: { value: 0.5, unit: "m" },
        vesselFootprintVolume: { value: 70.629, unit: "ft^3" },
      },
    });
    expect(res.result.value).toBeCloseTo(38, 1);
  });

  it("throws on non-positive length", () => {
    expect(() =>
      spillContainmentVolume.run({
        inputs: {
          length: { value: 0, unit: "m" },
          width: { value: 8, unit: "m" },
          wallHeight: { value: 0.5, unit: "m" },
        },
      }),
    ).toThrow();
  });

  it("throws on non-positive wall height", () => {
    expect(() =>
      spillContainmentVolume.run({
        inputs: {
          length: { value: 10, unit: "m" },
          width: { value: 8, unit: "m" },
          wallHeight: { value: -0.1, unit: "m" },
        },
      }),
    ).toThrow();
  });
});
