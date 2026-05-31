import type { Quantity, CalcResult } from "../core/types";

export function parseTsv(
  text: string,
  fieldOrder: { name: string; unit: string }[],
  opts?: { delimiter?: string; hasHeader?: boolean },
): { rows: Record<string, Quantity>[]; errors: { line: number; message: string }[] } {
  const delim = opts?.delimiter ?? "\t";
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: { line: number; message: string }[] = [];
  const rows: Record<string, Quantity>[] = [];
  const start = opts?.hasHeader ? 1 : 0;
  for (let i = start; i < lines.length; i++) {
    const cells = lines[i].split(delim);
    const row: Record<string, Quantity> = {};
    let ok = true;
    for (let j = 0; j < fieldOrder.length; j++) {
      const v = Number(cells[j]);
      if (!isFinite(v)) {
        errors.push({ line: i, message: `non-numeric cell "${cells[j] ?? ""}" for ${fieldOrder[j].name}` });
        ok = false;
        break;
      }
      row[fieldOrder[j].name] = { value: v, unit: fieldOrder[j].unit };
    }
    if (ok) rows.push(row);
  }
  return { rows, errors };
}

export function resultsToTsv(
  results: (CalcResult | { error: string })[],
  opts?: { delimiter?: string },
): string {
  const delim = opts?.delimiter ?? "\t";
  return results
    .map((r) => ("error" in r ? `ERROR: ${r.error}` : `${r.result.value}${delim}${r.result.unit}`))
    .join("\n");
}
