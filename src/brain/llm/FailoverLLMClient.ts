import type { LLMClient } from "./LLMClient";
import { LlmUnavailableError } from "./LLMClient";

export class FailoverLLMClient implements LLMClient {
  constructor(private clients: LLMClient[]) {}
  async complete(prompt: string): Promise<string> {
    for (const c of this.clients) {
      try {
        return await c.complete(prompt);
      } catch {
        // try the next client
      }
    }
    throw new LlmUnavailableError("all LLM providers failed");
  }
}
