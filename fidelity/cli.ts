// SPDX-License-Identifier: MPL-2.0
// bun run fidelity --corpus <dir> --goldens <dir> --candidates <dir> [--out report.json]
//                  [--thresholds fidelity/thresholds.json] [--check | --write-thresholds] [--own a,b: bundles with their own thresholds]
// Layout of goldens and candidates: <size>/<Rendition>/<bundle>.png; the corpus is a directory of <bundle>.icon.
// The harness contains no icons: everything is given by path.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { DEFAULT_BACKDROP, RENDITIONS, type HeadlessRendition } from "../src/headless-jobs.ts";
import { compare, parseHex, WHITE, type Metrics, type Rgba } from "./metrics.ts";

export const SIZES = [512, 256, 32] as const;
export type Surface = "white" | "backdrop";

export interface Entry { bundle: string; rendition: HeadlessRendition; size: number; surface: Surface; backdrop: string | null; metrics: Metrics }
export interface Threshold { maxMae: number; maxPctOver10: number; minPsnr: number; minMaskIou: number; minGlobalSsim: number; minWindowedSsim: number; maxDeltaE: number }
export type Thresholds = Record<string, Threshold>;

export const key = (rendition: string, size: number, surface: Surface) => `${rendition}/${size}/${surface}`;

/** Drops the iCCP chunk. ictool tags its PNGs Display P3, libvips would convert them to sRGB on decode; the
 * established metric (cmp2.py, PIL) compares the stored numbers as they are, and so does this harness. */
export function stripIcc(png: Buffer): Buffer {
  const parts: Buffer[] = [png.subarray(0, 8)];
  for (let o = 8; o + 12 <= png.length;) {
    const len = png.readUInt32BE(o);
    const end = o + 12 + len;
    if (png.toString("latin1", o + 4, o + 8) !== "iCCP") parts.push(png.subarray(o, end));
    o = end;
  }
  return Buffer.concat(parts);
}

/** 8-bit straight RGBA of the stored numbers (libvips rounds 16-bit samples to 8 bits, PIL truncates: at most one level apart). */
async function decode(file: string): Promise<Rgba> {
  if (!fs.existsSync(file)) throw new Error(`missing image ${file}`);
  const { data, info } = await sharp(stripIcc(fs.readFileSync(file))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

export function listBundles(corpus: string): string[] {
  const names = fs.readdirSync(corpus).filter((n) => n.endsWith(".icon")).map((n) => n.slice(0, -5)).sort();
  if (!names.length) throw new Error(`no .icon bundles in ${corpus}`);
  return names;
}

export async function run(opts: { corpus: string; goldens: string; candidates: string }): Promise<Entry[]> {
  const entries: Entry[] = [];
  for (const size of SIZES) for (const rendition of RENDITIONS) for (const bundle of listBundles(opts.corpus)) {
    const rel = path.join(String(size), rendition, `${bundle}.png`);
    const [ref, cand] = await Promise.all([decode(path.join(opts.goldens, rel)), decode(path.join(opts.candidates, rel))]);
    const backdrop = DEFAULT_BACKDROP[rendition];
    entries.push({ bundle, rendition, size, surface: "white", backdrop: null, metrics: compare(ref, cand, WHITE) });
    if (backdrop) entries.push({ bundle, rendition, size, surface: "backdrop", backdrop, metrics: compare(ref, cand, parseHex(backdrop)) });
  }
  return entries;
}

const range = (xs: number[], d: number) => {
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return lo.toFixed(d) === hi.toFixed(d) ? lo.toFixed(d) : `${lo.toFixed(d)}-${hi.toFixed(d)}`;
};

export function summary(entries: Entry[]): string {
  const lines: string[] = [];
  for (const size of SIZES) {
    lines.push(`\n${size} px (ranges over the bundles)`);
    lines.push(["rendition", "surface", "MAE/255", "px>10%", "PSNR dB", "maskIoU", "gSSIM", "wSSIM", "dE2000"].map((h, i) => (i < 2 ? h.padEnd(12) : h.padStart(12))).join(""));
    for (const rendition of RENDITIONS) for (const surface of ["white", "backdrop"] as const) {
      const es = entries.filter((e) => e.size === size && e.rendition === rendition && e.surface === surface);
      if (!es.length) continue;
      const m = (f: (x: Metrics) => number, d: number) => range(es.map((e) => f(e.metrics)), d);
      lines.push([
        rendition.padEnd(12), surface.padEnd(12),
        m((x) => x.mae, 1).padStart(12), m((x) => x.pctOver10, 1).padStart(12), m((x) => x.psnr, 1).padStart(12),
        m((x) => x.maskIou, 3).padStart(12), m((x) => x.globalSsim, 3).padStart(12), m((x) => x.windowedSsim, 3).padStart(12), m((x) => x.deltaE, 1).padStart(12),
      ].join(""));
    }
  }
  return lines.join("\n");
}

/** A bundle with its own threshold set ("<bundle>/<rendition>/<size>/<surface>") wins over the pooled one. */
export const bundleKey = (bundle: string, k: string) => `${bundle}/${k}`;

/** Worst measured value per rendition x size x surface, with a 10 % margin (PSNR 1 dB, similarities 10 % of the gap to 1).
 * The bundles named in `own` are not pooled: each gets thresholds from its own measurements (a near-white icon has a
 * far lower global SSIM at the same quality, which must not loosen the check for the rest). */
export function deriveThresholds(entries: Entry[], own: string[] = []): Thresholds {
  const out: Thresholds = {};
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = own.includes(e.bundle) ? bundleKey(e.bundle, key(e.rendition, e.size, e.surface)) : key(e.rendition, e.size, e.surface);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  for (const [k, es] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const ms = es.map((e) => e.metrics);
    const hi = (f: (m: Metrics) => number) => Math.max(...ms.map(f));
    const lo = (f: (m: Metrics) => number) => Math.min(...ms.map(f));
    const sim = (f: (m: Metrics) => number) => 1 - (1 - lo(f)) * 1.1;
    out[k] = {
      maxMae: r(hi((m) => m.mae) * 1.1), maxPctOver10: r(hi((m) => m.pctOver10) * 1.1), minPsnr: r(lo((m) => m.psnr) - 1),
      minMaskIou: r(sim((m) => m.maskIou)), minGlobalSsim: r(sim((m) => m.globalSsim)), minWindowedSsim: r(sim((m) => m.windowedSsim)), maxDeltaE: r(hi((m) => m.deltaE) * 1.1),
    };
  }
  return out;
}

export function check(entries: Entry[], th: Thresholds): string[] {
  const fails: string[] = [];
  for (const e of entries) {
    const k = key(e.rendition, e.size, e.surface);
    const t = th[bundleKey(e.bundle, k)] ?? th[k];
    const id = `${e.bundle} ${e.rendition} ${e.size} ${e.surface}`;
    if (!t) { fails.push(`${id}: no threshold`); continue; }
    const m = e.metrics;
    const bad = (name: string, v: number, op: ">" | "<", lim: number) => fails.push(`${id}: ${name} ${v.toFixed(4)} is ${op === ">" ? "above" : "below"} the threshold ${lim}`);
    if (m.mae > t.maxMae) bad("MAE", m.mae, ">", t.maxMae);
    if (m.pctOver10 > t.maxPctOver10) bad("px>10%", m.pctOver10, ">", t.maxPctOver10);
    if (m.psnr < t.minPsnr) bad("PSNR", m.psnr, "<", t.minPsnr);
    if (m.maskIou < t.minMaskIou) bad("maskIoU", m.maskIou, "<", t.minMaskIou);
    if (m.globalSsim < t.minGlobalSsim) bad("gSSIM", m.globalSsim, "<", t.minGlobalSsim);
    if (m.windowedSsim < t.minWindowedSsim) bad("wSSIM", m.windowedSsim, "<", t.minWindowedSsim);
    if (m.deltaE > t.maxDeltaE) bad("dE2000", m.deltaE, ">", t.maxDeltaE);
  }
  return fails;
}

function parseArgs(argv: string[]) {
  const o = { corpus: "", goldens: "", candidates: "", out: "", thresholds: path.join(import.meta.dir, "thresholds.json"), check: false, writeThresholds: false, own: [] as string[] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    if (a === "--corpus") o.corpus = val();
    else if (a === "--goldens") o.goldens = val();
    else if (a === "--candidates") o.candidates = val();
    else if (a === "--out") o.out = val();
    else if (a === "--thresholds") o.thresholds = val();
    else if (a === "--own") o.own = val().split(",").filter(Boolean);
    else if (a === "--check") o.check = true;
    else if (a === "--write-thresholds") o.writeThresholds = true;
    else throw new Error(`unknown option ${a}`);
  }
  for (const k of ["corpus", "goldens", "candidates"] as const) if (!o[k]) throw new Error(`--${k} <dir> is required`);
  return o;
}

if (import.meta.main) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const entries = await run(o);
    console.log(summary(entries));
    if (o.out) fs.writeFileSync(o.out, JSON.stringify({ sizes: SIZES, entries }, null, 1));
    if (o.writeThresholds) {
      fs.writeFileSync(o.thresholds, JSON.stringify(deriveThresholds(entries, o.own), null, 2) + "\n");
      console.log(`\nwrote ${o.thresholds}`);
    }
    if (o.check) {
      const th = JSON.parse(fs.readFileSync(o.thresholds, "utf8")) as Thresholds;
      const fails = check(entries, th);
      if (fails.length) { console.error(`\n${fails.length} metric(s) worse than the thresholds:\n` + fails.join("\n")); process.exit(1); }
      console.log(`\ncheck passed: ${entries.length} comparisons within ${o.thresholds}`);
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  }
}
