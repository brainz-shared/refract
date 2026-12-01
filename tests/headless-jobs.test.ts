// SPDX-License-Identifier: MPL-2.0
import { test, expect } from "bun:test";
import { resolveJob, resolveJobs, RENDITIONS, MIN_SIZE, MAX_SIZE } from "../src/headless-jobs";

test("default backdrops per rendition match ictool's flat body", () => {
  const bd = (rendition: string) => resolveJob({ rendition, size: 64 }).backdrop;
  expect(bd("Default")).toBeNull();
  expect(bd("Dark")).toBeNull();
  expect(bd("TintedLight")).toBe("#6d5ac9");
  expect(bd("TintedDark")).toBe("#242030");
  expect(bd("ClearLight")).toBe("#808080");
  expect(bd("ClearDark")).toBe("#2b2b2b");
});

test("explicit null backdrop is an error for Tinted and Clear, fine for Default and Dark", () => {
  for (const r of ["TintedLight", "TintedDark", "ClearLight", "ClearDark"]) expect(() => resolveJob({ rendition: r, size: 64, backdrop: null })).toThrow(/requires a backdrop/);
  expect(resolveJob({ rendition: "Default", size: 64, backdrop: null }).backdrop).toBeNull();
});

test("custom backdrop must be #rrggbb and is lower-cased", () => {
  expect(resolveJob({ rendition: "ClearLight", size: 64, backdrop: "#AABBCC" }).backdrop).toBe("#aabbcc");
  expect(() => resolveJob({ rendition: "ClearLight", size: 64, backdrop: "red" })).toThrow(/#rrggbb/);
  expect(() => resolveJob({ rendition: "ClearLight", size: 64, backdrop: "#abc" })).toThrow(/#rrggbb/);
});

test("custom tint is rejected with a clear message", () => {
  for (const k of ["tint", "tintColor", "tintStrength"]) expect(() => resolveJob({ rendition: "TintedLight", size: 64, [k]: 1 })).toThrow(/only the default tint/);
});

test("rendition names", () => {
  expect([...RENDITIONS]).toEqual(["Default", "Dark", "TintedLight", "TintedDark", "ClearLight", "ClearDark"]);
  expect(() => resolveJob({ rendition: "Mono", size: 64 })).toThrow(/rendition/);
  expect(() => resolveJob({ size: 64 })).toThrow(/rendition/);
});

test("size bounds 16 to 1024, integers only", () => {
  expect(resolveJob({ rendition: "Default", size: MIN_SIZE }).size).toBe(16);
  expect(resolveJob({ rendition: "Default", size: MAX_SIZE }).size).toBe(1024);
  for (const s of [15, 1025, 0, -1, 64.5, "64", NaN]) expect(() => resolveJob({ rendition: "Default", size: s })).toThrow(/size/);
});

test("unknown fields and non-arrays are rejected; errors name the index", () => {
  expect(() => resolveJob({ rendition: "Default", size: 64, foo: 1 })).toThrow(/unknown field/);
  expect(() => resolveJobs("x")).toThrow(/array/);
  expect(() => resolveJobs([{ rendition: "Default", size: 64 }, { rendition: "Dark", size: 5 }])).toThrow(/jobs\[1\]\.size/);
});
