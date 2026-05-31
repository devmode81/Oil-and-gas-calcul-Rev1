import type { LLMClient } from "./LLMClient";

/** Minimal fetch signature compatible with both DOM fetch and node-fetch. */
type MinimalFetch = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Groq chat-completions client. Default model: llama-3.3-70b-versatile —
 *  the strongest free Groq model for engineering reasoning that still returns
 *  clean JSON (gpt-oss emits assignment-style formulas; qwen emits <think>
 *  traces; the 8B is weaker at physics). gemma2-9b-it was decommissioned. */
export class GroqClient implements LLMClient {
  constructor(
    private apiKey: string,
    private model = "llama-3.3-70b-versatile",
    // Wrap in an arrow so the native fetch is always invoked with the global
    // `this` binding — calling `globalThis.fetch` as a stored property throws
    // "Illegal invocation" in browsers (works unbound in Node, not the DOM).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private fetchImpl: MinimalFetch = (url, init) => (globalThis as any).fetch(url, init),
  ) {}
  async complete(prompt: string): Promise<string> {
    const res = await this.fetchImpl("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({ model: this.model, temperature: 0, messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok) throw new Error(`Groq error ${res.status}`);
    const data = (await res.json()) as { choices: { message: { content: string } }[] };
    return data.choices[0]?.message?.content ?? "";
  }
}
