// Cloudflare Worker: authenticated LLM proxy. Holds GROQ_API_KEY as a secret.
// Receives { query, catalog }, builds the prompt, calls Groq, fails over to Workers AI Gemma,
// and returns { completion }. It never computes engineering results.
import { buildPrompt } from "../src/brain/router";
import { GroqClient } from "../src/brain/llm/GroqClient";
import { CloudflareGemmaClient } from "../src/brain/llm/CloudflareGemmaClient";
import { FailoverLLMClient } from "../src/brain/llm/FailoverLLMClient";

export interface Env {
  GROQ_API_KEY: string;
  AI: { run: (model: string, input: unknown) => Promise<{ response?: string }> };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method !== "POST") return new Response("POST only", { status: 405 });
    const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
    try {
      const { query, catalog } = (await req.json()) as { query: string; catalog: string };
      const prompt = buildPrompt(query, catalog);
      const llm = new FailoverLLMClient([
        new GroqClient(env.GROQ_API_KEY),
        new CloudflareGemmaClient(env.AI),
      ]);
      const completion = await llm.complete(prompt);
      return new Response(JSON.stringify({ completion }), { headers: cors });
    } catch {
      return new Response(JSON.stringify({ error: "busy" }), { status: 503, headers: cors });
    }
  },
};
