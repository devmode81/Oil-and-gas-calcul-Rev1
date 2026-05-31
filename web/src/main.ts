import { CALC_REGISTRY, toSigFigs } from "../../src/index";
import type { CalcResult, Quantity } from "../../src/core/types";
import { ask } from "../../src/brain";
import type { LLMClient, BrainResult } from "../../src/brain";
import { LlmUnavailableError } from "../../src/brain";
import { LocalStorageStore } from "../../src/worksheet";
import type { StoredItem, SavedCalc } from "../../src/worksheet";

/* ---------- LLM client: offline until the Worker is deployed ---------- */
class UnavailableLLM implements LLMClient {
  async complete(): Promise<string> {
    throw new LlmUnavailableError();
  }
}
const llm = new UnavailableLLM();
const store = new LocalStorageStore("datum.history");

/* ---------- helpers ---------- */
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const el = (tag: string, cls?: string, html?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
};
function esc(s: unknown): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
function fmt(q: Quantity): string {
  return `${toSigFigs(q.value, 5)}${q.unit ? " " + q.unit : ""}`;
}
const TIER_LABEL: Record<string, string> = {
  exact: "exact",
  computed: "computed",
  validated: "validated",
  "ai-estimate": "ai-estimate",
};

const output = $("#output");

/* ---------- result card ---------- */
function renderCard(res: CalcResult, title: string): void {
  const steps = res.steps
    .map(
      (s, i) => `
      <li class="step">
        <span class="step-no">${i + 1}</span>
        <span><span class="step-label">${esc(s.label)}</span><br><span class="step-expr">${esc(s.expression)}</span></span>
        <span class="step-result">${s.result ? esc(fmt(s.result)) : ""}</span>
      </li>`,
    )
    .join("");

  const inputs = Object.entries(res.inputs)
    .map(([k, q]) => `<span class="kv"><b>${esc(k)}</b> = ${esc(fmt(q))}</span>`)
    .join("");

  const assumptions = res.assumptions
    .map(
      (a) =>
        `<span class="kv assumption" title="${esc(a.source ?? "")}"><b>${esc(a.key)}</b> = ${esc(fmt(a.value))}</span>`,
    )
    .join("");

  const flags = res.flags
    .map(
      (f) => `
      <div class="flag ${f.severity === "info" ? "info" : ""}">
        <span class="flag-icon">${f.severity === "info" ? "ⓘ" : "⚠"}</span>
        <span>${esc(f.message)}${f.reference ? `<span class="ref">${esc(f.reference)}</span>` : ""}</span>
      </div>`,
    )
    .join("");

  const tier = res.trustTier;
  const alt = res.alternativeMethods?.length
    ? ` · alt: ${res.alternativeMethods.map(esc).join(", ")}`
    : "";

  output.innerHTML = `
    <article class="card">
      <div class="card-top">
        <div>
          <div class="card-title">${esc(title)}</div>
          <div class="readout">
            <span class="readout-value">${esc(toSigFigs(res.result.value, 5))}</span>
            <span class="readout-unit">${esc(res.result.unit || "")}</span>
          </div>
        </div>
        <span class="badge ${tier}">${esc(TIER_LABEL[tier] ?? tier)}</span>
      </div>
      <div class="formula-strip">${esc(res.formula)}</div>
      <div class="card-body">
        ${flags}
        <div class="section-label">Method</div>
        <p class="kv-grid"><span class="kv">${esc(res.method)}${esc(alt)}</span></p>
        <div class="section-label">Show your work</div>
        <ul class="steps">${steps}</ul>
        ${inputs ? `<div class="section-label">Inputs</div><div class="kv-grid">${inputs}</div>` : ""}
        ${assumptions ? `<div class="section-label">Assumptions (editable)</div><div class="kv-grid">${assumptions}</div>` : ""}
        ${res.reference ? `<div class="reference">standard · <b>${esc(res.reference)}</b></div>` : ""}
      </div>
      <div class="card-actions">
        <button class="act" id="copy-md">copy markdown</button>
        <button class="act" id="copy-val">copy value</button>
      </div>
    </article>`;

  $("#copy-val").addEventListener("click", () => navigator.clipboard?.writeText(fmt(res.result)));
  $("#copy-md").addEventListener("click", () => navigator.clipboard?.writeText(toMarkdown(res, title)));
  output.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function toMarkdown(res: CalcResult, title: string): string {
  const lines = [
    `### ${title}`,
    ``,
    `**Result:** ${fmt(res.result)}  _(${TIER_LABEL[res.trustTier]})_`,
    `**Formula:** \`${res.formula}\``,
    `**Method:** ${res.method}`,
    res.reference ? `**Standard:** ${res.reference}` : "",
    ``,
    `| Step | Expression | Result |`,
    `| --- | --- | --- |`,
    ...res.steps.map((s) => `| ${s.label} | \`${s.expression}\` | ${s.result ? fmt(s.result) : ""} |`),
  ];
  if (res.flags.length) lines.push(``, ...res.flags.map((f) => `> ${f.severity === "info" ? "ℹ️" : "⚠️"} ${f.message}`));
  return lines.filter((l) => l !== "").join("\n");
}

function renderMessage(html: string): void {
  output.innerHTML = `<div class="message">${html}</div>`;
}

/* ---------- command bar ---------- */
async function runQuery(q: string): Promise<void> {
  if (!q.trim()) return;
  let r: BrainResult;
  try {
    r = await ask(q, llm);
  } catch {
    renderMessage(`Something went wrong evaluating <b>${esc(q)}</b>.`);
    return;
  }
  switch (r.kind) {
    case "result":
      renderCard(r.result, r.source === "deterministic" ? "Direct evaluation" : r.result.method);
      saveHistory(r.result, r.source === "deterministic" ? q : r.result.method);
      break;
    case "clarify":
      renderMessage(`<b>Need a little more:</b> ${esc(r.question)}`);
      break;
    case "unsupported":
      renderMessage(`<b>Not recognised.</b> ${esc(r.message)}<br><br>Try a unit conversion (e.g. <code>1550 psi to bar</code>), or pick a calculation from the palette below.`);
      break;
    case "degraded":
      renderMessage(`<b>The AI assistant is offline.</b> Natural-language routing needs the Cloudflare Worker deployed. Unit conversions, geometry and arithmetic still work here — and every one of the <b>69 calculations</b> is available in the palette below.`);
      break;
  }
}

$("#command-form").addEventListener("submit", (e) => {
  e.preventDefault();
  runQuery(($("#command") as HTMLInputElement).value);
});

/* hint chips */
const HINTS = ["1550 psi to bar", "30 api to sg", "volume of a cylinder radius 3 m length 100 m in m3", "sqrt(16) + 2*3"];
const hintRow = $("#hint-row");
HINTS.forEach((h) => {
  const c = el("button", "chip", esc(h));
  c.addEventListener("click", () => {
    ($("#command") as HTMLInputElement).value = h;
    runQuery(h);
  });
  hintRow.appendChild(c);
});

/* ---------- palette ---------- */
type Row = { id: string; name: string; inputs: string };
const ROWS: Row[] = Object.values(CALC_REGISTRY).map((c) => ({
  id: c.id,
  name: c.name,
  inputs: c.requiredInputs.map((i) => i.name).join(", "),
}));
ROWS.sort((a, b) => a.name.localeCompare(b.name));

const paletteList = $("#palette-list");
function renderPalette(filter = ""): void {
  const f = filter.toLowerCase();
  const rows = ROWS.filter((r) => r.name.toLowerCase().includes(f) || r.id.toLowerCase().includes(f) || r.inputs.toLowerCase().includes(f));
  paletteList.innerHTML = "";
  if (!rows.length) {
    paletteList.appendChild(el("div", "empty", "no calcs match."));
    return;
  }
  rows.forEach((r) => {
    const row = el("div", "calc-row");
    row.innerHTML = `<span class="nm">${esc(r.name)}</span><span class="io">${esc(r.inputs)}</span>`;
    row.addEventListener("click", () => openCalcForm(r.id));
    paletteList.appendChild(row);
  });
}
$("#palette-search").addEventListener("input", (e) => renderPalette((e.target as HTMLInputElement).value));
renderPalette();

/* ---------- calc form ---------- */
function openCalcForm(calcId: string): void {
  const calc = CALC_REGISTRY[calcId];
  const fields = calc.requiredInputs
    .map(
      (i) => `
      <div class="field">
        <label>${esc(i.name)}</label>
        <div class="inrow">
          <input class="val" data-name="${esc(i.name)}" type="text" inputmode="decimal" placeholder="value" />
          <input class="unit" data-unit="${esc(i.name)}" type="text" value="${esc(i.exampleUnit)}" />
        </div>
      </div>`,
    )
    .join("");
  output.innerHTML = `
    <article class="card">
      <div class="card-top">
        <div class="card-title">${esc(calc.name)}</div>
      </div>
      <div class="card-body">
        <div class="section-label">Inputs</div>
        <div class="form-grid">${fields}</div>
        <button class="compute-btn" id="compute">Compute</button>
      </div>
    </article>`;

  $("#compute").addEventListener("click", () => {
    const inputs: Record<string, Quantity> = {};
    let bad = false;
    output.querySelectorAll<HTMLInputElement>("input.val").forEach((inp) => {
      const name = inp.dataset.name!;
      const unit = (output.querySelector(`input.unit[data-unit="${name}"]`) as HTMLInputElement).value.trim();
      const v = Number(inp.value);
      if (!isFinite(v)) bad = true;
      inputs[name] = { value: v, unit };
    });
    if (bad) {
      renderMessage(`<b>Check the inputs</b> — every field needs a number.`);
      return;
    }
    try {
      const res = calc.run({ inputs });
      renderCard(res, calc.name);
      saveHistory(res, calc.name);
    } catch (err) {
      renderMessage(`<b>${esc(calc.name)}</b> couldn't run: ${esc(err instanceof Error ? err.message : err)}`);
    }
  });
  output.scrollIntoView({ behavior: "smooth", block: "nearest" });
  (output.querySelector("input.val") as HTMLInputElement)?.focus();
}

/* ---------- history ---------- */
function saveHistory(res: CalcResult, title: string): void {
  const item: StoredItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: Date.now(),
    kind: "calc",
    payload: { calcId: title, inputs: res.inputs, result: res } as SavedCalc,
  };
  store.save(item);
  renderHistory();
}
const historyList = $("#history-list");
function renderHistory(): void {
  const items = store.list();
  historyList.innerHTML = "";
  if (!items.length) {
    historyList.appendChild(el("div", "empty", "no history yet."));
    return;
  }
  items.forEach((it) => {
    const res = (it.payload as SavedCalc).result;
    const row = el("div", "history-item");
    const t = new Date(it.createdAt);
    const time = `${t.getHours().toString().padStart(2, "0")}:${t.getMinutes().toString().padStart(2, "0")}`;
    row.innerHTML = `
      <div class="h-top"><span class="h-name">${esc(it.title)}</span><span class="h-val">${esc(fmt(res.result))}</span></div>
      <span class="h-time">${time}</span>`;
    row.addEventListener("click", () => renderCard(res, it.title));
    historyList.appendChild(row);
  });
}
$("#history-clear").addEventListener("click", () => {
  store.list().forEach((i) => store.remove(i.id));
  renderHistory();
});
renderHistory();

/* focus the command bar on load */
($("#command") as HTMLInputElement).focus();
