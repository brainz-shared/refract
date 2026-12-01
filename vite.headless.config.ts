// SPDX-License-Identifier: MPL-2.0
// Library build of the headless entry. The Tauri app's build (vite.config.ts) is untouched.
import { defineConfig } from "vite";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
let commit = "unknown";
try { commit = execSync("git rev-parse --short=12 HEAD", { encoding: "utf8" }).trim(); } catch { /* not a git checkout */ }

export default defineConfig({
  assetsInclude: ["**/*.wgsl", "**/*.inc"],
  define: { __REFRACT_HEADLESS_VERSION__: JSON.stringify(`${pkg.version}+${commit}`) },
  build: {
    outDir: "dist-headless",
    emptyOutDir: true,
    target: "es2022",
    lib: { entry: "src/headless.ts", formats: ["es"], fileName: () => "refract-headless.js" },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
