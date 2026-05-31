import { CALC_REGISTRY } from "../index";
import { parse } from "./parse/deterministicParser";
import { buildCatalog, catalogToPrompt } from "./catalog";
import { buildPrompt, parseResponse, validate } from "./router";
import { evaluateTier4 } from "./tier4";
import type { LLMClient } from "./llm/LLMClient";
import type { BrainResult } from "./types";

const CATALOG_TEXT = catalogToPrompt(buildCatalog(CALC_REGISTRY));

export async function ask(query: string, llm: LLMClient): Promise<BrainResult> {
  // 1. Deterministic fast path.
  const fast = parse(query);
  if (fast) return fast;

  // 2. LLM routing.
  let raw: string;
  try {
    raw = await llm.complete(buildPrompt(query, CATALOG_TEXT));
  } catch {
    return { kind: "degraded", message: "The assistant is busy. Pick a calculation and enter values directly." };
  }

  const routing = validate(parseResponse(raw), CALC_REGISTRY);
  switch (routing.kind) {
    case "calc": {
      try {
        const result = CALC_REGISTRY[routing.calcId].run({ inputs: routing.inputs });
        return { kind: "result", result, source: "calc" };
      } catch {
        return { kind: "unsupported", message: "That calculation could not run with those inputs." };
      }
    }
    case "tier4":
      try {
        return { kind: "result", result: evaluateTier4(routing), source: "tier4" };
      } catch {
        return { kind: "unsupported", message: "Could not safely evaluate the AI-constructed formula." };
      }
    case "clarify":
      return { kind: "clarify", question: routing.question, calcId: routing.calcId, missing: routing.missing };
    case "unsupported":
      return { kind: "unsupported", message: routing.message };
  }
}
