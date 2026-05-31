# UpstreamCalc — Field Instrument (web UI)

The browser UI for the oil & gas calc engine. A keyboard-first command bar over the
deterministic core + brain + worksheet, with a "show your work" result card, a searchable
palette of all 69 calcs, and local history. Dark technical "field instrument" aesthetic.

## Run

```bash
cd web
npm install
npm run dev      # → http://localhost:5173
```

It imports the library straight from `../src` (Vite compiles the TypeScript), so no build
of the core is required.

## What works offline (no deployment needed)

- **Command bar** — unit conversions (`1550 psi to bar`), geometry (`volume of a cylinder
  radius 3 m length 100 m in m3`), and arithmetic (`sqrt(16) + 2*3`) resolve via the
  deterministic parser — instant, no LLM.
- **Calc palette** — pick any of the 69 calcs, fill inputs, compute. Full "show your work"
  card with trust badge, steps, editable assumptions, standard citations, and sanity flags.
- **History** — recent results saved to `localStorage`.

## Natural-language routing

Free-text engineering questions ("size a separator for…") route through the LLM brain,
which needs the Cloudflare Worker deployed (see `../worker/DEPLOY.md`). Until then the app
degrades gracefully and points you to the palette. To wire it up, point the brain's LLM
client at your deployed Worker URL.

## Tech

Vite + vanilla TypeScript (no framework). Fonts: Saira / IBM Plex Sans / IBM Plex Mono.
