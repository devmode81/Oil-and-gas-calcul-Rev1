export interface LLMClient {
  /** Return the raw model completion for a fully-assembled prompt. */
  complete(prompt: string): Promise<string>;
}

export class LlmUnavailableError extends Error {
  constructor(message = "LLM unavailable") {
    super(message);
    this.name = "LlmUnavailableError";
  }
}
