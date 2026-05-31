import { describe, it, expect } from "vitest";
import { goalSeek } from "../../src/worksheet/goalSeek";
import { CALC_REGISTRY } from "../../src/index";

describe("goalSeek", () => {
  it("returns calc-error when the objective is non-finite", () => {
    // A calc that always returns NaN should never bracket; goal-seek must fail cleanly.
    const nanRegistry = {
      nan: {
        id: "nan",
        name: "nan",
        requiredInputs: [{ name: "x", exampleUnit: "" }],
        run: () => ({
          result: { value: NaN, unit: "" },
          formula: "NaN",
          inputs: {},
          assumptions: [],
          steps: [],
          method: "nan",
          trustTier: "computed" as const,
          flags: [],
        }),
      },
    };
    const r = goalSeek("nan", { x: { value: 1, unit: "" } }, "x", 5, nanRegistry);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("calc-error");
  });

  it("finds the diameter that yields lineVelocity = 3 m/s at Q=0.05", () => {
    // v = Q/(πD²/4) = 3  ->  D = sqrt(4Q/(πv)) = sqrt(0.2/9.42478) = 0.145673 m
    const r = goalSeek(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      3,
      CALC_REGISTRY,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toBeCloseTo(0.145673, 4);
      expect(r.achieved).toBeCloseTo(3, 4);
    }
  });

  it("returns no-bracket for an unreachable target", () => {
    // velocity is always > 0; target -5 cannot be reached
    const r = goalSeek(
      "lineVelocity",
      { flowrate: { value: 0.05, unit: "m^3/s" }, diameter: { value: 0.1, unit: "m" } },
      "diameter",
      -5,
      CALC_REGISTRY,
    );
    expect(r.ok).toBe(false);
  });
});
