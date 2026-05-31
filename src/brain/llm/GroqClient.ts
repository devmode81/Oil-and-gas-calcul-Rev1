import type { LLMClient } from "./LLMClient";

/** Minimal fetch signature compatible with both DOM fetch and node-fetch. */
type MinimalFetch = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Groq chat-completions client for gemma2-9b-it. */
export class GroqClient implements LLMClient {
  constructor(
    private apiKey: string,
    private model = "gemma2-9b-it",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private fetchImpl: MinimalFetch = (globalThis as any).fetch,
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
