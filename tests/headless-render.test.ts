// SPDX-License-Identifier: MPL-2.0
// One real-browser render; skips when Chromium is not installed or dist-headless is not built.
import { test, expect } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const dist = join(import.meta.dir, "..", "dist-headless");
const bundle = join(import.meta.dir, "fixtures", "dot.icon");
const ready = existsSync(join(dist, "headless.html")) && existsSync(chromium.executablePath());

test.skipIf(!ready)("renders Default at 256 px to a PNG of that size", async () => {
  const { main } = await import("../scripts/headless-render.mjs");
  const out = mkdtempSync(join(tmpdir(), "refract-headless-"));
  try {
    await main(["--out", out, "--size", "256", "--renditions", "Default", bundle]);
    const png = readFileSync(join(out, "256", "Default", "dot.png"));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([256, 256]);
    expect(png.length).toBeGreaterThan(1000);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 60_000);
