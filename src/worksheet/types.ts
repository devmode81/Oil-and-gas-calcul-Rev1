import type { Quantity, CalcResult } from "../core/types";

export type Binding =
  | { kind: "literal"; value: number; unit: string }
  | { kind: "ref"; entryId: string };

export type WorksheetEntry =
  | { kind: "value"; id: string; name: string; quantity: Quantity }
  | { kind: "calc"; id: string; name: string; calcId: string; inputs: Record<string, Binding> };

export interface Worksheet {
  entries: WorksheetEntry[];
}

export interface EvaluatedEntry {
  id: string;
  name: string;
  quantity?: Quantity;
  calcResult?: CalcResult;
  error?: string;
}

export type GoalSeekResult =
  | { ok: true; value: number; achieved: number; iterations: number }
  | { ok: false; reason: "no-bracket" | "max-iterations" | "calc-error" };

export interface SavedCalc {
  calcId: string;
  inputs: Record<string, Quantity>;
  result: CalcResult;
}

export interface StoredItem {
  id: string;
  title: string;
  createdAt: number;
  kind: "worksheet" | "calc";
  payload: Worksheet | SavedCalc;
}
