import { describe, it, expect } from "vitest";
import { parseAssignment } from "../../src/worksheet/parseAssignment";

describe("parseAssignment", () => {
  it("parses 'D = 6 in' into a named quantity", () => {
    const r = parseAssignment("D = 6 in", {});
    expect(r).toEqual({ name: "D", quantity: { value: 6, unit: "in" } });
  });

  it("evaluates an expression over existing names", () => {
    const r = parseAssignment("A = D * 2", { D: { value: 6, unit: "in" } });
    expect(r?.name).toBe("A");
    expect(r?.quantity.value).toBe(12);
  });

  it("evaluates allowlisted math", () => {
    const r = parseAssignment("x = sqrt(16) + 2", {});
    expect(r?.quantity.value).toBe(6);
  });

  it("rejects unknown symbols / unsafe input", () => {
    expect(parseAssignment("D = rm - rf", {})).toBeNull();
    expect(parseAssignment("not an assignment", {})).toBeNull();
  });
});
