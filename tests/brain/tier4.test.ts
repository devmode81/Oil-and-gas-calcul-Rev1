import { describe, it, expect } from "vitest";
import { evaluateTier4 } from "../../src/brain/tier4";

describe("evaluateTier4", () => {
  it("evaluates a formula over variables and labels it ai-estimate", () => {
    const res = evaluateTier4({
      kind: "tier4",
      formula: "0.5 * rho * v^2",
      variables: { rho: { value: 1000, unit: "" }, v: { value: 2, unit: "" } },
      resultUnit: "Pa",
    });
    expect(res.result.value).toBeCloseTo(2000, 6);
    expect(res.trustTier).toBe("ai-estimate");
    expect(res.flags.some((f) => /verify/i.test(f.message))).toBe(true);
  });

  it("rejects an unsafe formula referencing unknown symbols", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: "process.exit(1)", variables: {}, resultUnit: "" }),
    ).toThrow();
  });

  it("rejects assignments", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: "x = 5", variables: {}, resultUnit: "" }),
    ).toThrow();
  });
});
