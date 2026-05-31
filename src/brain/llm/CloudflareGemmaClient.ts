import type { LLMClient } from "./LLMClient";

/** Cloudflare Workers AI client (failover). Uses the @cf/meta/llama-3.1-8b-instruct GA model via the AI binding passed in. */
export class CloudflareGemmaClient implements LLMClient {
  constructor(private ai: { run: (model: string, input: unknown) => Promise<{ response?: string }> }, private model = "@cf/meta/llama-3.1-8b-instruct") {}
  async complete(prompt: string): Promise<string> {
    const out = await this.ai.run(this.model, { prompt });
    return out.response ?? "";
  }
}
