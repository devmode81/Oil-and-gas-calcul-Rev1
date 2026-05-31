import type { LLMClient } from "./LLMClient";

/** Groq chat-completions client for gemma2-9b-it. */
export class GroqClient implements LLMClient {
  constructor(private apiKey: string, private model = "gemma2-9b-it", private fetchImpl: typeof fetch = fetch) {}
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
