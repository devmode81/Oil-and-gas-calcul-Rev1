import { describe, it, expect } from "vitest";
import { buildCatalog, catalogToPrompt } from "../../src/brain/catalog";
import { CALC_REGISTRY } from "../../src/index";

describe("catalog", () => {
  it("builds one entry per registered calc", () => {
    const cat = buildCatalog(CALC_REGISTRY);
    expect(cat.length).toBe(Object.keys(CALC_REGISTRY).length);
    const tt = cat.find((e) => e.id === "transitTime");
    expect(tt?.name).toMatch(/transit/i);
    expect(tt?.inputs.map((i) => i.name)).toContain("diameter");
  });

  it("renders a compact prompt block", () => {
    const txt = catalogToPrompt(buildCatalog(CALC_REGISTRY));
    expect(txt).toMatch(/cylinderVolume/);
    expect(txt.split("\n").length).toBe(Object.keys(CALC_REGISTRY).length);
  });
});
