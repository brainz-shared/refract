#!/usr/bin/env node
// SPDX-License-Identifier: MPL-2.0
// Renders .icon bundle directories x renditions to PNG files with headless Chromium (WebGL2 on SwiftShader).
// usage: node scripts/headless-render.mjs --out <dir> [--size 512] [--renditions Default,Dark,...] [--bg-for <bundle name>]
//        [--allow-gpu] [--dist dist-headless] <bundle.icon>...
// Output: <out>/<size>/<Rendition>/<name>.png (and <name>-bg.png for the background-only variant).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

export const FLAGS = ["--use-angle=swiftshader", "--use-gl=angle", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const ALL = ["Default", "Dark", "TintedLight", "TintedDark", "ClearLight", "ClearDark"];

export function parseArgs(argv) {
  const o = { out: null, sizes: [512], renditions: ALL, bgFor: [], allowGpu: false, dist: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist-headless"), bundles: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") o.out = argv[++i];
    else if (a === "--size") o.sizes = argv[++i].split(",").map(Number);
    else if (a === "--renditions") o.renditions = argv[++i].split(",");
    else if (a === "--bg-for") o.bgFor.push(argv[++i]);
    else if (a === "--allow-gpu") o.allowGpu = true;
    else if (a === "--dist") o.dist = path.resolve(argv[++i]);
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else o.bundles.push(a);
  }
  if (!o.out) throw new Error("--out <dir> is required");
  if (!o.bundles.length) throw new Error("give at least one .icon bundle directory");
  return o;
}

const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name))]));
const mime = (n) => (n.endsWith(".svg") ? "image/svg+xml" : n.endsWith(".png") ? "image/png" : "application/octet-stream");

export function readBundle(dir) {
  const iconJson = fs.readFileSync(path.join(dir, "icon.json"), "utf8");
  const assets = {};
  const adir = path.join(dir, "Assets");
  if (fs.existsSync(adir)) for (const f of walk(adir)) assets[f] = `data:${mime(f)};base64,${fs.readFileSync(path.join(adir, f)).toString("base64")}`;
  return { iconJson, assets };
}

function serve(dist) {
  const types = { ".html": "text/html", ".js": "text/javascript" };
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]);
    const f = path.join(dist, u === "/" ? "headless.html" : path.normalize(u).replace(/^(\.\.[/\\])+/, ""));
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
    res.setHeader("content-type", types[path.extname(f)] ?? "application/octet-stream");
    res.end(fs.readFileSync(f));
  });
  return new Promise((r) => s.listen(0, "127.0.0.1", () => r(s)));
}

export async function main(argv) {
  const o = parseArgs(argv);
  const server = await serve(o.dist);
  const browser = await chromium.launch({ args: o.allowGpu ? [] : FLAGS });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("pageerror", e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => document.title === "REFRACT HEADLESS READY");
    const info = await page.evaluate(() => window.refractHeadless.rendererInfo());
    console.log(JSON.stringify(info));
    if (!o.allowGpu && !/swiftshader/i.test(info.renderer ?? "")) throw new Error(`renderer is ${JSON.stringify(info.renderer)}, not SwiftShader (use --allow-gpu to accept)`);
    let n = 0;
    for (const dir of o.bundles) {
      const name = path.basename(dir).replace(/\.icon$/, "");
      const bundle = readBundle(dir);
      const variants = [[name, bundle]];
      if (o.bgFor.includes(name)) variants.push([`${name}-bg`, { ...bundle, iconJson: JSON.stringify({ ...JSON.parse(bundle.iconJson), groups: [] }) }]);
      for (const [vname, b] of variants) {
        const jobs = o.sizes.flatMap((size) => o.renditions.map((rendition) => ({ rendition, size })));
        const res = await page.evaluate(([b, jobs]) => window.refractHeadless.renderJobsB64(b, jobs, { deterministic: true }), [b, jobs]);
        for (const r of res) {
          const f = path.join(o.out, String(r.size), r.rendition, `${vname}.png`);
          fs.mkdirSync(path.dirname(f), { recursive: true });
          fs.writeFileSync(f, Buffer.from(r.png, "base64"));
          n++;
        }
      }
    }
    console.log(`wrote ${n} PNGs to ${o.out}`);
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
