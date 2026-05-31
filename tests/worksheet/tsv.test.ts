import { describe, it, expect } from "vitest";
import { parseTsv, resultsToTsv } from "../../src/worksheet/tsv";
import { runBatch } from "../../src/worksheet/batch";
import { CALC_REGISTRY } from "../../src/index";

describe("tsv", () => {
  it("parses tab-separated rows into typed inputs", () => {
    const text = "1\t1\n2\t3";
    const { rows, errors } = parseTsv(text, [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    expect(errors.length).toBe(0);
    expect(rows.length).toBe(2);
    expect(rows[1].radius).toEqual({ value: 2, unit: "m" });
  });

  it("captures a non-numeric cell as an error", () => {
    const { rows, errors } = parseTsv("1\tx", [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    expect(rows.length).toBe(0);
    expect(errors.length).toBe(1);
  });

  it("round-trips values through resultsToTsv", () => {
    const { rows } = parseTsv("3\t100", [{ name: "radius", unit: "m" }, { name: "length", unit: "m" }]);
    const results = runBatch("cylinderVolume", rows, CALC_REGISTRY);
    const tsv = resultsToTsv(results);
    expect(tsv).toMatch(/2827\.43/);
    expect(tsv).toMatch(/m\^3/);
  });
});
