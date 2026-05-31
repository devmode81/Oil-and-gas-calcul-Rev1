import { describe, it, expect } from "vitest";
import { adaptInputs } from "../../src/brain/adaptInputs";
import { validate } from "../../src/brain/router";
import { CALC_REGISTRY } from "../../src/index";
import type { Calc } from "../../src/core/types";

const cylinder = CALC_REGISTRY.cylinderVolume;

describe("adaptInputs", () => {
  it("derives radius from a supplied diameter (radius = diameter/2, unit preserved)", () => {
    const out = adaptInputs(cylinder, {
      diameter: { value: 4, unit: "in" },
      length: { value: 3, unit: "km" },
    });
    expect(out.radius).toEqual({ value: 2, unit: "in" });
    expect(out.length).toEqual({ value: 3, unit: "km" });
  });

  it("derives radius from ID / bore synonyms, case-insensitively", () => {
    expect(adaptInputs(cylinder, { ID: { value: 10, unit: "cm" }, length: { value: 1, unit: "m" } }).radius)
      .toEqual({ value: 5, unit: "cm" });
    expect(adaptInputs(cylinder, { bore: { value: 8, unit: "in" }, length: { value: 1, unit: "m" } }).radius)
      .toEqual({ value: 4, unit: "in" });
  });

  it("normalizes 'name(unit)' keys the model copies from the catalog", () => {
    const out = adaptInputs(cylinder, {
      "length(m)": { value: 3000, unit: "m" },
      "diameter(m)": { value: 0.1016, unit: "m" },
    });
    expect(out.length).toEqual({ value: 3000, unit: "m" });
    expect(out.radius).toEqual({ value: 0.0508, unit: "m" });
  });

  it("does not overwrite an explicitly supplied radius", () => {
    const out = adaptInputs(cylinder, {
      radius: { value: 3, unit: "m" },
      diameter: { value: 99, unit: "m" },
      length: { value: 5, unit: "m" },
    });
    expect(out.radius).toEqual({ value: 3, unit: "m" });
  });

  it("derives innerRadius from innerDiameter for a calc that needs it", () => {
    const fake: Calc = {
      id: "x",
      name: "x",
      requiredInputs: [{ name: "innerRadius", exampleUnit: "m" }],
      run: () => ({ result: { value: 0, unit: "" }, formula: "", inputs: {}, assumptions: [], steps: [], method: "", trustTier: "computed", flags: [] }),
    };
    expect(adaptInputs(fake, { innerDiameter: { value: 1, unit: "m" } }).innerRadius).toEqual({ value: 0.5, unit: "m" });
  });
});

describe("router.validate with diameter-for-radius", () => {
  it("routes cylinderVolume from {diameter, length} without clarifying", () => {
    const r = validate(
      { kind: "calc", calcId: "cylinderVolume", inputs: { diameter: { value: 4, unit: "in" }, length: { value: 3, unit: "km" } } },
      CALC_REGISTRY,
    );
    expect(r.kind).toBe("calc");
    if (r.kind === "calc") {
      expect(r.inputs.radius).toEqual({ value: 2, unit: "in" });
      // ~24.3 m^3 for a 4-inch, 3 km flowline
      const res = CALC_REGISTRY.cylinderVolume.run({ inputs: r.inputs });
      expect(res.result.value).toBeCloseTo(24.32, 1);
    }
  });
});
