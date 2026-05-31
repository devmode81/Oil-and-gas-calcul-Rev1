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

  it("falls back to an SI-magnitude estimate (with a flag) when dimensions don't match", () => {
    // sqrt(a) with a in metres gives m^0.5, which cannot convert to m/s.
    const res = evaluateTier4({
      kind: "tier4",
      formula: "sqrt(a)",
      variables: { a: { value: 4, unit: "m" } },
      resultUnit: "m/s",
    });
    expect(res.result.value).toBeCloseTo(2, 6); // sqrt(4) in SI magnitude
    expect(res.result.unit).toBe("m/s");
    expect(res.flags.some((f) => /dimension/i.test(f.message))).toBe(true);
  });

  it("rejects an unsafe formula referencing unknown symbols", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: "process.exit(1)", variables: {}, resultUnit: "" }),
    ).toThrow();
  });

  it("rejects an embedded assignment", () => {
    expect(() =>
      evaluateTier4({ kind: "tier4", formula: "5; y = 9", variables: {}, resultUnit: "" }),
    ).toThrow();
  });

  it("strips a leading 'name =' result prefix and evaluates the expression", () => {
    const res = evaluateTier4({
      kind: "tier4",
      formula: "t = a + b",
      variables: { a: { value: 2, unit: "" }, b: { value: 3, unit: "" } },
      resultUnit: "",
    });
    expect(res.result.value).toBeCloseTo(5, 6);
  });

  it("is UNIT-AWARE: converts SI variable units exactly (transit time)", () => {
    const res = evaluateTier4({
      kind: "tier4",
      formula: "length / (flowrate / (pi * (diameter/2)^2))",
      variables: {
        length: { value: 300, unit: "m" },
        flowrate: { value: 0.01, unit: "m^3/s" },
        diameter: { value: 0.1, unit: "m" },
      },
      resultUnit: "s",
    });
    expect(res.result.unit).toBe("s");
    expect(res.result.value).toBeCloseTo(235.6, 1);
  });

  it("is UNIT-AWARE with oilfield units (bbl/day, in -> s)", () => {
    const res = evaluateTier4({
      kind: "tier4",
      formula: "length / (flowrate / (pi * (diameter/2)^2))",
      variables: {
        length: { value: 300, unit: "m" },
        flowrate: { value: 1620, unit: "bbl/day" },
        diameter: { value: 4, unit: "in" },
      },
      resultUnit: "s",
    });
    expect(res.result.value).toBeCloseTo(816, 0);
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
