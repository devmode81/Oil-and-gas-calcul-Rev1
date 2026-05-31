import type { CalcResult } from "../core/types";

/** A numeric value with a unit, as produced by the LLM or parser. */
export interface ResolvedInput {
  value: number;
  unit: string;
}

/** Raw (pre-validation) routing object parsed from the LLM JSON. */
export interface LlmRouting {
  kind: "calc" | "tier4" | "clarify" | "unsupported";
  calcId?: string;
  inputs?: Record<string, ResolvedInput>;
  missing?: string[];
  clarification?: string;
  formula?: string;
  variables?: Record<string, ResolvedInput>;
  resultUnit?: string;
  explanation?: string;
}

/** Validated routing (checked against the registry). */
export type RoutingResult =
  | { kind: "calc"; calcId: string; inputs: Record<string, ResolvedInput> }
  | { kind: "tier4"; formula: string; variables: Record<string, ResolvedInput>; resultUnit: string; explanation?: string }
  | { kind: "clarify"; question: string; calcId?: string; missing?: string[] }
  | { kind: "unsupported"; message: string };

/** Final outcome returned to the caller/UI. */
export type BrainResult =
  | { kind: "result"; result: CalcResult; source: "deterministic" | "calc" | "tier4" }
  | { kind: "clarify"; question: string; calcId?: string; missing?: string[] }
  | { kind: "unsupported"; message: string }
  | { kind: "degraded"; message: string };
