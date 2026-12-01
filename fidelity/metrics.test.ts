// SPDX-License-Identifier: MPL-2.0
import { describe, expect, test } from "bun:test";
import { compare, composite, parseHex, PSNR_CAP, WHITE, type Rgba } from "./metrics.ts";

const solid = (w: number, h: number, rgba: [number, number, number, number]): Rgba => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
};
/** Deterministic pseudo-random opaque image. */
const noise = (w: number, h: number, seed = 1): Rgba => {
  const data = new Uint8Array(w * h * 4);
  let s = seed;
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) { s = (s * 1664525 + 1013904223) >>> 0; data[i * 4 + c] = s >>> 24; }
    data[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data };
};

describe("identical images", () => {
  const img = noise(32, 32);
  const m = compare(img, img, WHITE);
  test("zero error", () => {
    expect(m.mae).toBe(0);
    expect(m.pctOver10).toBe(0);
    expect(m.deltaE).toBe(0);
  });
  test("perfect similarity", () => {
    expect(m.psnr).toBe(PSNR_CAP);
    expect(m.maskIou).toBe(1);
    expect(m.globalSsim).toBeCloseTo(1, 12);
    expect(m.windowedSsim).toBeCloseTo(1, 12);
  });
});

describe("known differences", () => {
  test("uniform grey offset of 25 levels", () => {
    const a = solid(16, 16, [100, 100, 100, 255]);
    const b = solid(16, 16, [125, 125, 125, 255]);
    const m = compare(a, b, WHITE);
    expect(m.mae).toBeCloseTo(25, 0);
    expect(m.pctOver10).toBe(0); // 25/255 = 9.8 %: below 10 %
  });
  test("offset below 10 % is not counted, above is", () => {
    expect(compare(solid(8, 8, [100, 100, 100, 255]), solid(8, 8, [120, 120, 120, 255]), WHITE).pctOver10).toBe(0);
    expect(compare(solid(8, 8, [100, 100, 100, 255]), solid(8, 8, [130, 130, 130, 255]), WHITE).pctOver10).toBe(100);
  });
  test("PSNR of a constant error e is -20 log10(e)", () => {
    const a = solid(16, 16, [100, 100, 100, 255]);
    const b = solid(16, 16, [110, 110, 110, 255]);
    expect(compare(a, b, WHITE).psnr).toBeCloseTo(-20 * Math.log10(10 / 255), 6);
  });
  test("white vs black is the maximum error", () => {
    const m = compare(solid(8, 8, [255, 255, 255, 255]), solid(8, 8, [0, 0, 0, 255]), WHITE);
    expect(m.mae).toBeCloseTo(255, 9);
    expect(m.psnr).toBeCloseTo(0, 9);
    expect(m.deltaE).toBeCloseTo(100, 0);
    expect(m.windowedSsim).toBeLessThan(0.01);
  });
  test("a one pixel shift lowers SSIM below the identical image but stays high on smooth content", () => {
    const w = 32, h = 32;
    const grad = (shift: number): Rgba => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = Math.round(((x + shift) / w) * 200);
        data.set([v, v, v, 255], (y * w + x) * 4);
      }
      return { width: w, height: h, data };
    };
    const m = compare(grad(0), grad(1), WHITE);
    expect(m.globalSsim).toBeLessThan(1);
    expect(m.globalSsim).toBeGreaterThan(0.99);
    expect(m.windowedSsim).toBeLessThan(1);
    // shift of 1 px = 200/32 = 6.25 levels everywhere
    expect(m.mae).toBeCloseTo(6.25, 0);
  });
  test("a shifted hard edge is a worse match than a shifted gradient", () => {
    const w = 32, h = 32;
    const edge = (at: number): Rgba => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(x < at ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * w + x) * 4);
      return { width: w, height: h, data };
    };
    const m = compare(edge(16), edge(17), WHITE);
    expect(m.pctOver10).toBeCloseTo((1 / 32) * 100, 6);
    expect(m.windowedSsim).toBeLessThan(0.99);
  });
});

describe("alpha and backdrop", () => {
  test("mask IoU counts alpha > 0.5 pixels", () => {
    const a = solid(10, 10, [0, 0, 0, 255]);
    const b = solid(10, 10, [0, 0, 0, 255]);
    for (let i = 0; i < 50; i++) b.data[i * 4 + 3] = 0; // half the pixels vanish
    expect(compare(a, b, WHITE).maskIou).toBeCloseTo(0.5, 9);
  });
  test("two empty masks agree", () => {
    const e = solid(4, 4, [0, 0, 0, 0]);
    expect(compare(e, e, WHITE).maskIou).toBe(1);
  });
  test("transparent pixels take the backdrop, so the backdrop changes the metric", () => {
    const a = solid(8, 8, [0, 0, 0, 0]);
    const b = solid(8, 8, [255, 255, 255, 255]);
    expect(compare(a, b, WHITE).mae).toBe(0);
    expect(compare(a, b, parseHex("#000000")).mae).toBeCloseTo(255, 9);
  });
  test("composite blends straight alpha", () => {
    const { rgb } = composite(solid(1, 1, [0, 0, 0, 128]), WHITE);
    expect(rgb[0]).toBeCloseTo(1 - 128 / 255, 9);
  });
  test("size mismatch is an error", () => {
    expect(() => compare(solid(4, 4, [0, 0, 0, 255]), solid(8, 8, [0, 0, 0, 255]), WHITE)).toThrow(/size mismatch/);
  });
  test("parseHex", () => {
    expect(parseHex("#6d5ac9")).toEqual([109, 90, 201]);
    expect(() => parseHex("6d5ac9")).toThrow();
  });
});
