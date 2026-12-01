// SPDX-License-Identifier: MPL-2.0
// Headless entry: Canvas2D + WebGL2 only (WebGL2 forced, WebGPU is never attempted). No React/UI imports.
import { decodeIcon } from "./model/io";
import { specSlot } from "./model/types";
import { Renderer } from "./render/renderer";
import { WebGlGpu } from "./render/webgl";
import { Compositor, AssetStore } from "./render/compositor";
import { resolveJobs, DEFAULT_TINT, DEFAULT_TINT_STRENGTH, LIGHT_ANGLE_DEG, type RenderJob } from "./headless-jobs";

export type { RenderJob } from "./headless-jobs";
export interface Bundle { iconJson: string; assets: Record<string, Uint8Array | string> }
export interface JobResult { rendition: RenderJob["rendition"]; size: number; backdrop: string | null; png: Uint8Array }

declare const __REFRACT_HEADLESS_VERSION__: string;
const VERSION = typeof __REFRACT_HEADLESS_VERSION__ === "string" ? __REFRACT_HEADLESS_VERSION__ : "dev";

let rendererP: Promise<{ renderer: Renderer; gl: WebGL2RenderingContext }> | undefined;
const init = () =>
  (rendererP ??= WebGlGpu.create().then((gpu) => ({ renderer: new Renderer(gpu), gl: (gpu as unknown as { gl: WebGL2RenderingContext }).gl })));

const mime = (n: string) => (n.toLowerCase().endsWith(".svg") ? "image/svg+xml" : n.toLowerCase().endsWith(".png") ? "image/png" : "application/octet-stream");
function b64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
/** A string asset is a `data:` URL when it starts with "data:", else the file's UTF-8 text. */
function toDataUrl(name: string, v: Uint8Array | string) {
  if (typeof v === "string") {
    if (v.startsWith("data:")) return v;
    return `data:${mime(name)};base64,${b64(new TextEncoder().encode(v))}`;
  }
  return `data:${mime(name)};base64,${b64(v)}`;
}
const parseHex = (h: string) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a: 1 });

export async function rendererInfo() {
  const { renderer, gl } = await init();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  return {
    backend: renderer.backendKind,
    vendor: dbg ? (gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) as string) : null,
    renderer: dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) as string) : null,
    glVersion: gl.getParameter(gl.VERSION) as string,
    floatTargets: !!gl.getExtension("EXT_color_buffer_float"),
    halfFloatTargets: !!gl.getExtension("EXT_color_buffer_half_float"),
    floatLinear: !!gl.getExtension("OES_texture_float_linear"),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    version: VERSION,
  };
}

export async function renderJobs(bundle: Bundle, jobs: RenderJob[], opts: { deterministic?: true } = {}): Promise<JobResult[]> {
  if (opts.deterministic !== undefined && opts.deterministic !== true) throw new Error("opts.deterministic: only `true` is supported");
  const resolved = resolveJobs(jobs); // validate everything before touching the GPU
  if (typeof bundle?.iconJson !== "string") throw new Error("bundle.iconJson: must be a string");
  const { renderer } = await init();
  const assets = new AssetStore();
  await assets.set(Object.entries(bundle.assets ?? {}).map(([name, v]) => ({ name: name.replace(/^Assets\//, ""), dataUrl: toDataUrl(name, v) })));
  const doc = decodeIcon(bundle.iconJson, "icon");
  const comp = new Compositor(renderer, assets);
  const out: JobResult[] = [];
  for (const j of resolved) {
    // Fixed settings identical to the measured runs: light angle 45, iOS, default tint, no time-based effects.
    const d = { ...doc, previewRendition: j.rendition, lightAngleDeg: LIGHT_ANGLE_DEG, previewPlatform: "iOS", tintColor: DEFAULT_TINT, tintStrength: DEFAULT_TINT_STRENGTH } as typeof doc;
    const bd = j.backdrop ? { kind: "color" as const, color: j.backdrop, image: 0 } : undefined;
    const c = await comp.render(d, j.size, specSlot(j.rendition), bd, { clipChiclet: true, chicletHighlight: true });
    const blob: Blob = await new Promise((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error("PNG encode failed"))), "image/png"));
    out.push({ rendition: j.rendition, size: j.size, backdrop: j.backdrop, png: new Uint8Array(await blob.arrayBuffer()) });
  }
  return out;
}
