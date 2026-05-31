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

  it("rejects evaluate() as a formula symbol (sandbox escape attempt)", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: 'evaluate("x=5")', variables: {}, resultUnit: "" }),
    ).toThrow();
  });

  it("rejects parse() as a formula symbol (sandbox escape attempt)", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: 'parse("1")', variables: {}, resultUnit: "" }),
    ).toThrow();
  });

  it("allows allowlisted function sqrt() with a variable", () => {
    const res = evaluateTier4({
      kind: "tier4",
      formula: "sqrt(a)",
      variables: { a: { value: 16, unit: "" } },
      resultUnit: "",
    });
    expect(res.result.value).toBeCloseTo(4, 6);
  });
});
