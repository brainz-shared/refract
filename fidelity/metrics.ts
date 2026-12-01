// SPDX-License-Identifier: MPL-2.0
// Pixel metrics between a reference image (ictool) and a candidate (Refract), a TypeScript port of
// render-lab/m/cmp2.py plus windowed SSIM and CIEDE2000. Pure: no file access, testable on synthetic images.
import { converter, differenceCiede2000 } from "culori";

/** Straight (non-premultiplied) RGBA, 8 bits per channel, row-major. */
export interface Rgba { width: number; height: number; data: Uint8Array | Uint8ClampedArray | Buffer }

export interface Metrics {
  /** Mean absolute error over the RGB channels, 0..255. */
  mae: number;
  /** Percent of pixels whose mean channel difference exceeds 10 % of full scale. */
  pctOver10: number;
  /** dB; capped at PSNR_CAP for identical images. */
  psnr: number;
  /** Intersection over union of the alpha > 0.5 masks (1 when both are empty). */
  maskIou: number;
  /** One SSIM over the whole luminance plane (as cmp2.py). */
  globalSsim: number;
  /** Mean SSIM over non-overlapping 8x8 luminance windows. */
  windowedSsim: number;
  /** Mean CIEDE2000 over all pixels (8-bit quantised composite). */
  deltaE: number;
}

export const PSNR_CAP = 100;
export const WINDOW = 8;
const C1 = 0.01 ** 2;
const C2 = 0.03 ** 2;

export type Backdrop = readonly [number, number, number];

export function parseHex(hex: string): Backdrop {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) throw new Error(`backdrop ${JSON.stringify(hex)} must be #rrggbb`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const WHITE: Backdrop = [255, 255, 255];

/** Composite straight RGBA over an opaque backdrop: RGB floats 0..1 (3 per pixel) and alpha floats 0..1. */
export function composite(img: Rgba, bg: Backdrop): { rgb: Float64Array; alpha: Float64Array } {
  const n = img.width * img.height;
  const rgb = new Float64Array(n * 3);
  const alpha = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = img.data[i * 4 + 3]! / 255;
    alpha[i] = a;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (img.data[i * 4 + c]! / 255) * a + (bg[c]! / 255) * (1 - a);
  }
  return { rgb, alpha };
}

export function luminance(rgb: Float64Array): Float64Array {
  const n = rgb.length / 3;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = rgb[i * 3]! * 0.2126 + rgb[i * 3 + 1]! * 0.7152 + rgb[i * 3 + 2]! * 0.0722;
  return y;
}

function ssimOf(x: ArrayLike<number>, y: ArrayLike<number>, idx: number[] | null): number {
  const n = idx ? idx.length : x.length;
  let sx = 0, sy = 0;
  for (let k = 0; k < n; k++) { const i = idx ? idx[k]! : k; sx += x[i]!; sy += y[i]!; }
  const mx = sx / n, my = sy / n;
  let vx = 0, vy = 0, cxy = 0;
  for (let k = 0; k < n; k++) {
    const i = idx ? idx[k]! : k;
    const dx = x[i]! - mx, dy = y[i]! - my;
    vx += dx * dx; vy += dy * dy; cxy += dx * dy;
  }
  vx /= n; vy /= n; cxy /= n;
  return ((2 * mx * my + C1) * (2 * cxy + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2));
}

export function globalSsim(x: Float64Array, y: Float64Array): number {
  return ssimOf(x, y, null);
}

/** Mean SSIM over non-overlapping WINDOW x WINDOW blocks (edge blocks are clipped). */
export function windowedSsim(x: Float64Array, y: Float64Array, width: number, height: number, win = WINDOW): number {
  let sum = 0, count = 0;
  for (let by = 0; by < height; by += win) {
    for (let bx = 0; bx < width; bx += win) {
      const idx: number[] = [];
      for (let yy = by; yy < Math.min(by + win, height); yy++) for (let xx = bx; xx < Math.min(bx + win, width); xx++) idx.push(yy * width + xx);
      sum += ssimOf(x, y, idx);
      count++;
    }
  }
  return sum / count;
}

const toLab = converter("lab65");
const dE = differenceCiede2000();

/** Mean CIEDE2000 of two RGB planes (floats 0..1), quantised to 8 bits so identical colours share one conversion. */
export function meanDeltaE(a: Float64Array, b: Float64Array): number {
  const n = a.length / 3;
  const labCache = new Map<number, ReturnType<typeof toLab>>();
  const lab = (p: Float64Array, i: number) => {
    const r = Math.round(p[i * 3]! * 255), g = Math.round(p[i * 3 + 1]! * 255), bl = Math.round(p[i * 3 + 2]! * 255);
    const key = (r << 16) | (g << 8) | bl;
    let v = labCache.get(key);
    if (!v) { v = toLab({ mode: "rgb", r: r / 255, g: g / 255, b: bl / 255 }); labCache.set(key, v); }
    return v;
  };
  const pairCache = new Map<number, number>();
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const ka = (Math.round(a[i * 3]! * 255) << 16) | (Math.round(a[i * 3 + 1]! * 255) << 8) | Math.round(a[i * 3 + 2]! * 255);
    const kb = (Math.round(b[i * 3]! * 255) << 16) | (Math.round(b[i * 3 + 1]! * 255) << 8) | Math.round(b[i * 3 + 2]! * 255);
    if (ka === kb) continue;
    // 48-bit key stays exact in a double (< 2^53).
    const key = ka * 16777216 + kb;
    let d = pairCache.get(key);
    if (d === undefined) { d = dE(lab(a, i), lab(b, i)); pairCache.set(key, d); }
    sum += d;
  }
  return sum / n;
}

export function compare(ref: Rgba, cand: Rgba, bg: Backdrop): Metrics {
  if (ref.width !== cand.width || ref.height !== cand.height) {
    throw new Error(`size mismatch: reference ${ref.width}x${ref.height}, candidate ${cand.width}x${cand.height}`);
  }
  const A = composite(ref, bg);
  const B = composite(cand, bg);
  const n = ref.width * ref.height;
  let abs = 0, sq = 0, big = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(A.rgb[i * 3 + c]! - B.rgb[i * 3 + c]!);
      m += d; sq += d * d;
    }
    m /= 3;
    abs += m;
    if (m > 0.1) big++;
  }
  const mse = sq / (n * 3);
  let inter = 0, union = 0;
  for (let i = 0; i < n; i++) {
    const ma = A.alpha[i]! > 0.5, mb = B.alpha[i]! > 0.5;
    if (ma && mb) inter++;
    if (ma || mb) union++;
  }
  const x = luminance(A.rgb), y = luminance(B.rgb);
  return {
    mae: (abs / n) * 255,
    pctOver10: (big / n) * 100,
    psnr: mse === 0 ? PSNR_CAP : Math.min(PSNR_CAP, 10 * Math.log10(1 / mse)),
    maskIou: union === 0 ? 1 : inter / union,
    globalSsim: globalSsim(x, y),
    windowedSsim: windowedSsim(x, y, ref.width, ref.height),
    deltaE: meanDeltaE(A.rgb, B.rgb),
  };
}
