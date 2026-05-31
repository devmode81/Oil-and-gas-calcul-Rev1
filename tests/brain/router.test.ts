import { describe, it, expect } from "vitest";
import { buildPrompt, parseResponse, validate } from "../../src/brain/router";
import { CALC_REGISTRY } from "../../src/index";

describe("router", () => {
  it("buildPrompt includes the catalog and the query and asks for JSON", () => {
    const p = buildPrompt("transit time in a pipe", "- transitTime: ...");
    expect(p).toMatch(/transitTime/);
    expect(p).toMatch(/transit time in a pipe/);
    expect(p).toMatch(/JSON/i);
  });

  it("parseResponse tolerates code fences and preamble", () => {
    const raw = 'Sure!\n```json\n{"kind":"calc","calcId":"cylinderVolume","inputs":{"radius":{"value":3,"unit":"m"},"length":{"value":100,"unit":"m"}}}\n```';
    const r = parseResponse(raw);
    expect(r.kind).toBe("calc");
    expect(r.calcId).toBe("cylinderVolume");
  });

  it("parseResponse infers tier4 when the model omits 'kind' but gives a formula", () => {
    // Real failure mode: model set calcId:"unsupported" and no kind, but provided a valid formula.
    const raw = '{"calcId":"unsupported","explanation":"Stokes law","formula":"a*b","variables":{"a":{"value":2,"unit":""},"b":{"value":3,"unit":""}},"resultUnit":"m/s"}';
    const r = parseResponse(raw);
    expect(r.kind).toBe("tier4");
    expect(r.formula).toBe("a*b");
  });

  it("parseResponse infers calc when 'kind' is missing but a real calcId is given", () => {
    const raw = '{"calcId":"cylinderVolume","inputs":{"radius":{"value":1,"unit":"m"},"length":{"value":2,"unit":"m"}}}';
    expect(parseResponse(raw).kind).toBe("calc");
  });

  it("parseResponse returns unsupported on garbage", () => {
    expect(parseResponse("not json at all").kind).toBe("unsupported");
  });

  it("parseResponse extracts the FIRST JSON object when prose + multiple objects present", () => {
    const raw = `sure: {"kind":"calc","calcId":"x"} or maybe {"kind":"unsupported"}`;
    const r = parseResponse(raw);
    expect(r.kind).toBe("calc");
    expect(r.calcId).toBe("x");
  });

  it("validate accepts a known calc with complete inputs", () => {
    const v = validate(
      { kind: "calc", calcId: "cylinderVolume", inputs: { radius: { value: 3, unit: "m" }, length: { value: 100, unit: "m" } } },
      CALC_REGISTRY,
    );
    expect(v.kind).toBe("calc");
  });

  it("validate -> clarify when a required input is missing", () => {
    const v = validate(
      { kind: "calc", calcId: "cylinderVolume", inputs: { radius: { value: 3, unit: "m" } } },
      CALC_REGISTRY,
    );
    expect(v.kind).toBe("clarify");
    if (v.kind === "clarify") expect(v.missing).toContain("length");
  });

  it("validate -> unsupported for an unknown calcId", () => {
    const v = validate({ kind: "calc", calcId: "nope", inputs: {} }, CALC_REGISTRY);
    expect(v.kind).toBe("unsupported");
  });

  it("validate passes a tier4 routing with formula + variables", () => {
    const v = validate(
      { kind: "tier4", formula: "a*b", variables: { a: { value: 2, unit: "" }, b: { value: 3, unit: "" } }, resultUnit: "" },
      CALC_REGISTRY,
    );
    expect(v.kind).toBe("tier4");
  });
});
