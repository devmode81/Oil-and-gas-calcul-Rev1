import { CALC_REGISTRY, toSigFigs } from "../../src/index";
import type { CalcResult, Quantity } from "../../src/core/types";
import { ask, GroqClient, FailoverLLMClient } from "../../src/brain";
import type { LLMClient, BrainResult } from "../../src/brain";
import { LlmUnavailableError } from "../../src/brain";
import { LocalStorageStore } from "../../src/worksheet";
import type { StoredItem, SavedCalc } from "../../src/worksheet";

/* ---------- assistant wiring ----------
   Two ways to turn on natural-language routing:
   (a) a deployed Cloudflare Worker URL (recommended — key stays server-side), or
   (b) a Groq API key entered directly (quick local test; key lives in this browser).
   Until one is set, NL queries degrade gracefully. Conversions/geometry/arithmetic
   and every palette calc work offline regardless. */

interface AssistantSettings {
  workerUrl?: string;
  groqKey?: string;
}
const SETTINGS_KEY = "upstreamcalc.assistant";
function loadSettings(): AssistantSettings {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function saveSettings(s: AssistantSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore QuotaExceededError
  }
}

/** Talks to a deployed Worker proxy: POST { prompt } -> { completion }. */
class WorkerLLMClient implements LLMClient {
  constructor(private url: string) {}
  async complete(prompt: string): Promise<string> {
    let res: Response;
    try {
      res = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
    } catch {
      throw new LlmUnavailableError();
    }
    if (!res.ok) throw new LlmUnavailableError();
    const data = (await res.json()) as { completion?: string };
    if (!data.completion) throw new LlmUnavailableError();
    return data.completion;
  }
}

class UnavailableLLM implements LLMClient {
  async complete(): Promise<string> {
    throw new LlmUnavailableError();
  }
}

function buildLLM(): LLMClient {
  const s = loadSettings();
  if (s.workerUrl) return new WorkerLLMClient(s.workerUrl);
  // FailoverLLMClient converts any Groq failure (incl. CORS) into LlmUnavailableError,
  // so the app degrades gracefully rather than throwing.
  if (s.groqKey) return new FailoverLLMClient([new GroqClient(s.groqKey)]);
  return new UnavailableLLM();
}
let llm = buildLLM();

function assistantOnline(): boolean {
  const s = loadSettings();
  return Boolean(s.workerUrl || s.groqKey);
}

const store = new LocalStorageStore("upstreamcalc.history");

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
    ? ` · alt: ${res.alternativeMethods.join(", ")}`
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
        <span class="badge ${esc(tier)}">${esc(TIER_LABEL[tier] ?? tier)}</span>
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

  $("#copy-val").addEventListener("click", () => navigator.clipboard?.writeText(fmt(res.result))?.catch(() => {}));
  $("#copy-md").addEventListener("click", () => navigator.clipboard?.writeText(toMarkdown(res, title))?.catch(() => {}));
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
let busy = false;
async function runQuery(q: string): Promise<void> {
  if (!q.trim()) return;
  if (busy) return;
  busy = true;
  const runBtn = $<HTMLButtonElement>(".run");
  const cmdInput = $("#command") as HTMLInputElement;
  runBtn.disabled = true;
  cmdInput.disabled = true;
  renderMessage("Routing your request…");
  let r: BrainResult;
  try {
    r = await ask(q, llm);
  } catch {
    renderMessage(`Something went wrong evaluating <b>${esc(q)}</b>.`);
    return;
  } finally {
    busy = false;
    runBtn.disabled = false;
    cmdInput.disabled = false;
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
      renderMessage(
        assistantOnline()
          ? `<b>The assistant is busy right now.</b> The free-tier model rate-limited this request — try again in a moment, or pick a calculation from the palette below.`
          : `<b>The assistant isn't connected yet.</b> Click <b>“connect assistant”</b> in the top-right to point UpstreamCalc at your Cloudflare Worker (or paste a Groq key). Unit conversions, geometry and arithmetic work now — and all <b>69 calculations</b> are in the palette below.`,
      );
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
  c.setAttribute("role", "button");
  c.setAttribute("tabindex", "0");
  const activateChip = () => {
    ($("#command") as HTMLInputElement).value = h;
    runQuery(h);
  };
  c.addEventListener("click", activateChip);
  c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activateChip(); } });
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
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.addEventListener("click", () => openCalcForm(r.id));
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCalcForm(r.id); } });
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
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.addEventListener("click", () => renderCard(res, it.title));
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); renderCard(res, it.title); } });
    historyList.appendChild(row);
  });
}
$("#history-clear").addEventListener("click", () => {
  store.list().forEach((i) => store.remove(i.id));
  renderHistory();
});
renderHistory();

/* ---------- assistant status + settings ---------- */
function updateStatus(): void {
  const text = $("#status-text");
  const dot = document.querySelector(".status .dot") as HTMLElement;
  if (assistantOnline()) {
    const s = loadSettings();
    text.textContent = s.workerUrl ? "assistant online · worker" : "assistant online · groq";
    dot.style.background = "var(--tier-exact)";
    dot.style.boxShadow = "0 0 0 3px rgba(70, 208, 138, 0.14)";
  } else {
    text.textContent = "connect assistant · 69 calcs offline";
    dot.style.background = "var(--ink-faint)";
    dot.style.boxShadow = "0 0 0 3px rgba(93,106,126,0.12)";
  }
}

function openSettings(): void {
  const s = loadSettings();
  const existing = document.getElementById("settings-overlay");
  if (existing) existing.remove();
  const overlay = el("div", "settings-overlay");
  overlay.id = "settings-overlay";
  overlay.innerHTML = `
    <div class="settings-panel">
      <div class="settings-head">
        <h3>Connect the assistant</h3>
        <button class="ghost-btn" id="set-close">esc</button>
      </div>
      <p class="settings-note">Natural-language routing needs an LLM. The model only <b>picks the method</b> — the maths still runs locally.</p>

      <label for="set-url" class="set-label">Cloudflare Worker URL <span>(recommended — key stays server-side)</span></label>
      <input id="set-url" class="set-input" type="text" placeholder="https://oilgas-brain.&lt;you&gt;.workers.dev" value="${esc(s.workerUrl ?? "")}" />

      <div class="set-or">— or, for a quick local test —</div>

      <label for="set-key" class="set-label">Groq API key <span>(stored in this browser only)</span></label>
      <input id="set-key" class="set-input" type="password" placeholder="${s.groqKey ? "••••••••••  (saved — leave blank to keep)" : "gsk_…"}" value="" />
      <p class="settings-note dim">Note: a deployed Worker is the robust path — calling Groq directly from the browser may be blocked by CORS.</p>

      <div class="settings-actions">
        <button class="ghost-btn" id="set-clear">disconnect</button>
        <button class="compute-btn" id="set-save">Save</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  $("#set-close").addEventListener("click", close);
  document.addEventListener("keydown", function onEsc(e) {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", onEsc);
    }
  });
  $("#set-save").addEventListener("click", () => {
    const url = ($("#set-url") as HTMLInputElement).value.trim();
    const key = ($("#set-key") as HTMLInputElement).value.trim();
    const keepKey = !key && !url && Boolean(s.groqKey);
    saveSettings({ workerUrl: url || undefined, groqKey: url ? undefined : (key || (keepKey ? s.groqKey : undefined)) });
    llm = buildLLM();
    updateStatus();
    close();
  });
  $("#set-clear").addEventListener("click", () => {
    saveSettings({});
    llm = buildLLM();
    updateStatus();
    close();
  });
  ($("#set-url") as HTMLInputElement).focus();
}

$("#status").addEventListener("click", openSettings);
$("#status").style.cursor = "pointer";
$("#status").title = "connect the AI assistant";
updateStatus();

/* focus the command bar on load */
($("#command") as HTMLInputElement).focus();
