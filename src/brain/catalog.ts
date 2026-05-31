import type { Calc } from "../core/types";

export interface CatalogEntry {
  id: string;
  name: string;
  inputs: { name: string; unit: string }[];
}

export function buildCatalog(registry: Record<string, Calc>): CatalogEntry[] {
  return Object.values(registry).map((c) => ({
    id: c.id,
    name: c.name,
    inputs: c.requiredInputs.map((i) => ({ name: i.name, unit: i.exampleUnit })),
  }));
}

export function catalogToPrompt(entries: CatalogEntry[]): string {
  return entries
    .map((e) => `- ${e.id}: ${e.name} | inputs: ${e.inputs.map((i) => `${i.name}(${i.unit})`).join(", ")}`)
    .join("\n");
}
