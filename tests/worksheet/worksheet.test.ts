import { describe, it, expect } from "vitest";
import { evaluate } from "../../src/worksheet/worksheet";
import { CALC_REGISTRY } from "../../src/index";
import type { Worksheet } from "../../src/worksheet/types";

describe("evaluate", () => {
  it("chains a value into a calc and references that result into another calc", () => {
    const ws: Worksheet = {
      entries: [
        { kind: "value", id: "Q", name: "Q", quantity: { value: 0.05, unit: "m^3/s" } },
        { kind: "value", id: "D", name: "D", quantity: { value: 0.1, unit: "m" } },
        { kind: "calc", id: "vel", name: "velocity", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "Q" }, diameter: { kind: "ref", entryId: "D" } } },
        { kind: "calc", id: "re", name: "Reynolds", calcId: "reynolds", inputs: {
          density: { kind: "literal", value: 1000, unit: "kg/m^3" },
          velocity: { kind: "ref", entryId: "vel" },
          diameter: { kind: "ref", entryId: "D" },
          viscosity: { kind: "literal", value: 0.001, unit: "Pa s" },
        } },
      ],
    };
    const r = evaluate(ws, CALC_REGISTRY);
    expect(r.vel.quantity?.value).toBeCloseTo(6.366, 2); // 0.05/(π·0.1²/4)
    expect(r.re.quantity?.value).toBeCloseTo(636620, 0); // 1000·6.366·0.1/0.001
    expect(r.re.error).toBeUndefined();
  });

  it("flags a cycle with an error and still evaluates independent entries", () => {
    const ws: Worksheet = {
      entries: [
        { kind: "value", id: "ok", name: "ok", quantity: { value: 1, unit: "m" } },
        { kind: "calc", id: "a", name: "a", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "b" }, diameter: { kind: "literal", value: 1, unit: "m" } } },
        { kind: "calc", id: "b", name: "b", calcId: "lineVelocity", inputs: { flowrate: { kind: "ref", entryId: "a" }, diameter: { kind: "literal", value: 1, unit: "m" } } },
      ],
    };
    const r = evaluate(ws, CALC_REGISTRY);
    expect(r.ok.quantity?.value).toBe(1);
    expect(r.a.error).toBeDefined();
    expect(r.b.error).toBeDefined();
  });
});
