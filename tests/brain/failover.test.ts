import { describe, it, expect } from "vitest";
import { FailoverLLMClient } from "../../src/brain/llm/FailoverLLMClient";
import { MockLLMClient } from "../../src/brain/llm/MockLLMClient";
import { LlmUnavailableError } from "../../src/brain/llm/LLMClient";

describe("FailoverLLMClient", () => {
  it("uses the primary when it succeeds", async () => {
    const f = new FailoverLLMClient([new MockLLMClient(["primary"]), new MockLLMClient(["fallback"])]);
    expect(await f.complete("x")).toBe("primary");
  });

  it("falls back when the primary throws", async () => {
    const f = new FailoverLLMClient([new MockLLMClient([], new Error("boom")), new MockLLMClient(["fallback"])]);
    expect(await f.complete("x")).toBe("fallback");
  });

  it("throws LlmUnavailableError when all fail", async () => {
    const f = new FailoverLLMClient([new MockLLMClient([], new Error("a")), new MockLLMClient([], new Error("b"))]);
    await expect(f.complete("x")).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});
