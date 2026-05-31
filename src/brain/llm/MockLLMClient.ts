import type { LLMClient } from "./LLMClient";

/** Deterministic LLM stand-in for tests. */
export class MockLLMClient implements LLMClient {
  private queue: string[];
  constructor(responses: string[], private error?: Error) {
    this.queue = [...responses];
  }
  async complete(_prompt: string): Promise<string> {
    if (this.error) throw this.error;
    return this.queue.shift() ?? "";
  }
}
