import { defineConfig } from "vite";

// The web app imports the library straight from ../src, so allow fs access
// to the repo root (and its node_modules, where mathjs lives).
export default defineConfig({
  root: ".",
  server: {
    fs: { allow: [".."] },
  },
});
