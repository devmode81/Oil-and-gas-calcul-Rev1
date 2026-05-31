import { describe, it, expect } from "vitest";
import { ask } from "../../src/brain/brain";
import { MockLLMClient } from "../../src/brain/llm/MockLLMClient";
import { LlmUnavailableError } from "../../src/brain/llm/LLMClient";

describe("ask", () => {
  it("resolves deterministically without calling the LLM", async () => {
    const llm = new MockLLMClient([]); // empty: would fail if used
    const r = await ask("1550 psi to bar", llm);
    expect(r.kind).toBe("result");
    if (r.kind === "result") {
      expect(r.source).toBe("deterministic");
      expect(r.result.result.value).toBeCloseTo(106.87, 2);
    }
  });

  it("routes an NL query to a calc via the LLM", async () => {
    const llm = new MockLLMClient([
      '{"kind":"calc","calcId":"transitTime","inputs":{"flowrate":{"value":0.01,"unit":"m^3/s"},"diameter":{"value":0.1,"unit":"m"},"distance":{"value":300,"unit":"m"}}}',
    ]);
    const r = await ask("how long for fluid to travel 300 m in a 0.1 m line at 0.01 m3/s", llm);
    expect(r.kind).toBe("result");
    if (r.kind === "result") {
      expect(r.source).toBe("calc");
      expect(r.result.result.value).toBeCloseTo(235.6, 1);
    }
  });

  it("evaluates a tier4 formula", async () => {
    const llm = new MockLLMClient(['{"kind":"tier4","formula":"a+b","variables":{"a":{"value":2,"unit":""},"b":{"value":3,"unit":""}},"resultUnit":""}']);
    const r = await ask("something exotic", llm);
    expect(r.kind).toBe("result");
    if (r.kind === "result") {
      expect(r.source).toBe("tier4");
      expect(r.result.result.value).toBe(5);
    }
  });

  it("returns clarify when inputs are missing", async () => {
    const llm = new MockLLMClient(['{"kind":"calc","calcId":"cylinderVolume","inputs":{"radius":{"value":3,"unit":"m"}}}']);
    const r = await ask("volume of a cylinder", llm);
    expect(r.kind).toBe("clarify");
  });

  it("degrades gracefully when the LLM is unavailable", async () => {
    const llm = new MockLLMClient([], new LlmUnavailableError());
    const r = await ask("size a relief valve", llm);
    expect(r.kind).toBe("degraded");
  });

  it("degrades gracefully when the LLM throws a plain Error", async () => {
    const llm = new MockLLMClient([], new Error("network error"));
    const r = await ask("size a relief valve", llm);
    expect(r.kind).toBe("degraded");
  });
});
