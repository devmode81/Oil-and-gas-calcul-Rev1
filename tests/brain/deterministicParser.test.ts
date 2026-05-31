import { describe, it, expect } from "vitest";
import { parse } from "../../src/brain/parse/deterministicParser";

describe("deterministicParser", () => {
  it("resolves a unit conversion: 1550 psi to bar", () => {
    const r = parse("1550 psi to bar");
    expect(r?.kind).toBe("result");
    if (r?.kind === "result") {
      expect(r.source).toBe("deterministic");
      expect(r.result.result.value).toBeCloseTo(106.87, 2);
      expect(r.result.result.unit).toBe("bar");
    }
  });

  it("resolves cylinder volume: volume of a cylinder radius 3 m length 100 m in m3", () => {
    const r = parse("volume of a cylinder radius 3 m length 100 m in m3");
    expect(r?.kind).toBe("result");
    if (r?.kind === "result") expect(r.result.result.value).toBeCloseTo(2827.433, 2);
  });

  it("evaluates a safe math expression: sqrt(16) + 2*3", () => {
    const r = parse("sqrt(16) + 2*3");
    expect(r?.kind).toBe("result");
    if (r?.kind === "result") expect(r.result.result.value).toBeCloseTo(10, 6);
  });

  it("returns null for a natural-language engineering query", () => {
    expect(parse("size a relief valve for a vessel with fire exposure")).toBeNull();
  });
});
