import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { build, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { manifest } from "./src/manifest.ts";

const { version } = JSON.parse(
  readFileSync(new URL("package.json", import.meta.url), "utf8"),
) as { version: string };

/** Turns src/collector into one string of code that DevTools can run in the inspected page. */
const collector = (): Plugin => ({
  name: "collector",
  resolveId: (id) => (id === "virtual:collector" ? "\0collector" : undefined),
  async load(id) {
    if (id !== "\0collector") return undefined;
    const entry = new URL("src/collector/main.ts", import.meta.url).pathname;
    const result = await build({
      configFile: false,
      logLevel: "error",
      build: {
        write: false,
        target: "es2023",
        lib: { entry: process.platform === "win32" ? entry.slice(1) : entry, formats: ["iife"], name: "collector" },
      },
    });
    const output = Array.isArray(result) ? result[0] : result;
    if (!output || !("output" in output)) throw new Error("The collector was not built.");
    return `export default ${JSON.stringify(output.output[0].code)}`;
  },
});

const manifestFile = (): Plugin => ({
  name: "manifest",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "manifest.json",
      source: `${JSON.stringify(manifest(version), null, 2)}\n`,
    });
  },
});

export default defineConfig({
  base: "./",
  plugins: [react(), collector(), manifestFile()],
  build: {
    target: "es2023",
    modulePreload: false,
    assetsInlineLimit: 0,
    rolldownOptions: { input: ["devtools.html", "panel.html"] },
  },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "component",
          include: ["tests/component/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["tests/component/setup.ts"],
        },
      },
    ],
  },
});
