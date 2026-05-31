import type { LLMClient } from "./LLMClient";

/** Cloudflare Workers AI Gemma client (failover). Uses the AI binding passed in. */
export class CloudflareGemmaClient implements LLMClient {
  constructor(private ai: { run: (model: string, input: unknown) => Promise<{ response?: string }> }, private model = "@cf/google/gemma-7b-it") {}
  async complete(prompt: string): Promise<string> {
    const out = await this.ai.run(this.model, { prompt });
    return out.response ?? "";
  }
}
