import { describe, it, expect } from "vitest";
import { MockLLMClient } from "../../src/brain/llm/MockLLMClient";

describe("MockLLMClient", () => {
  it("returns the queued response", async () => {
    const m = new MockLLMClient(['{"kind":"unsupported"}']);
    expect(await m.complete("anything")).toBe('{"kind":"unsupported"}');
  });

  it("throws the configured error to simulate an outage", async () => {
    const m = new MockLLMClient([], new Error("rate limited"));
    await expect(m.complete("x")).rejects.toThrow("rate limited");
  });
});
