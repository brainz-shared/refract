// SPDX-License-Identifier: MPL-2.0
import { describe, expect, test } from "bun:test";
import { check, deriveThresholds, key, type Entry } from "./cli.ts";
import type { Metrics } from "./metrics.ts";

const m = (o: Partial<Metrics> = {}): Metrics => ({ mae: 10, pctOver10: 5, psnr: 22, maskIou: 0.99, globalSsim: 0.95, windowedSsim: 0.9, deltaE: 4, ...o });
const e = (metrics: Metrics, bundle = "a"): Entry => ({ bundle, rendition: "Default", size: 512, surface: "white", backdrop: null, metrics });

describe("thresholds", () => {
  const entries = [e(m({ mae: 8, psnr: 24 }), "a"), e(m({ mae: 10, psnr: 22 }), "b")];
  const th = deriveThresholds(entries);
  const t = th[key("Default", 512, "white")]!;
  test("worst value plus margin", () => {
    expect(t.maxMae).toBeCloseTo(11, 6);
    expect(t.minPsnr).toBeCloseTo(21, 6);
    expect(t.minGlobalSsim).toBeCloseTo(1 - 0.05 * 1.1, 4);
  });
  test("measured values pass", () => expect(check(entries, th)).toEqual([]));
  test("a worse value fails and names the metric", () => {
    const fails = check([e(m({ mae: 12 }))], th);
    expect(fails.length).toBe(1);
    expect(fails[0]).toContain("MAE");
  });
  test("a lower PSNR fails", () => expect(check([e(m({ psnr: 20 }))], th).some((f) => f.includes("PSNR"))).toBe(true));
  test("missing threshold fails", () => expect(check([e(m())], {})[0]).toContain("no threshold"));
});
