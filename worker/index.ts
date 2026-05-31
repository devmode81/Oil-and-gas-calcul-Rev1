// Cloudflare Worker: authenticated LLM proxy. Holds GROQ_API_KEY as a secret.
// Receives { prompt } (already assembled client-side by the brain's buildPrompt),
// completes it via Groq gemma2-9b-it, fails over to Workers AI Gemma, and returns
// { completion }. It never computes engineering results.
import { GroqClient } from "../src/brain/llm/GroqClient";
import { CloudflareGemmaClient } from "../src/brain/llm/CloudflareGemmaClient";
import { FailoverLLMClient } from "../src/brain/llm/FailoverLLMClient";

export interface Env {
  GROQ_API_KEY: string;
  AI: { run: (model: string, input: unknown) => Promise<{ response?: string }> };
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return new Response("POST only", { status: 405, headers: CORS });
    try {
      const { prompt } = (await req.json()) as { prompt?: string };
      if (!prompt) return new Response(JSON.stringify({ error: "missing prompt" }), { status: 400, headers: CORS });
      const llm = new FailoverLLMClient([new GroqClient(env.GROQ_API_KEY), new CloudflareGemmaClient(env.AI)]);
      const completion = await llm.complete(prompt);
      return new Response(JSON.stringify({ completion }), { headers: CORS });
    } catch {
      return new Response(JSON.stringify({ error: "busy" }), { status: 503, headers: CORS });
    }
  },
};
