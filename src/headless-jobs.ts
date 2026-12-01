// SPDX-License-Identifier: MPL-2.0
// Pure job validation for the headless entry (no DOM, no GPU): testable with `bun test`.

export const RENDITIONS = ["Default", "Dark", "TintedLight", "TintedDark", "ClearLight", "ClearDark"] as const;
export type HeadlessRendition = (typeof RENDITIONS)[number];

export const MIN_SIZE = 16;
export const MAX_SIZE = 1024;

/** ictool's flat body colour per rendition (the spike's `tuned` mapping). */
export const DEFAULT_BACKDROP: Record<HeadlessRendition, string | null> = {
  Default: null,
  Dark: null,
  TintedLight: "#6d5ac9",
  TintedDark: "#242030",
  ClearLight: "#808080",
  ClearDark: "#2b2b2b",
};

/** The only tint the approximate renderer accepts (v1). */
export const DEFAULT_TINT = { r: 109 / 255, g: 90 / 255, b: 201 / 255, a: 1 };
export const DEFAULT_TINT_STRENGTH = 1;
export const LIGHT_ANGLE_DEG = 45;

export interface RenderJob { rendition: HeadlessRendition; size: number; backdrop?: string | null }
export interface ResolvedJob { rendition: HeadlessRendition; size: number; backdrop: string | null }

const JOB_KEYS = new Set(["rendition", "size", "backdrop"]);
const TINT_KEYS = new Set(["tint", "tintColor", "tintStrength", "tint_color", "tint_strength"]);
const HEX = /^#[0-9a-fA-F]{6}$/;

export const needsBackdrop = (r: HeadlessRendition) => DEFAULT_BACKDROP[r] !== null;

export function resolveJob(job: unknown, index = 0): ResolvedJob {
  const at = `jobs[${index}]`;
  if (typeof job !== "object" || job === null || Array.isArray(job)) throw new Error(`${at}: must be an object`);
  const j = job as Record<string, unknown>;
  for (const k of Object.keys(j)) {
    if (TINT_KEYS.has(k)) throw new Error(`${at}.${k}: custom tint is not supported; only the default tint is accepted`);
    if (!JOB_KEYS.has(k)) throw new Error(`${at}.${k}: unknown field`);
  }
  const rendition = j.rendition;
  if (typeof rendition !== "string" || !(RENDITIONS as readonly string[]).includes(rendition)) {
    throw new Error(`${at}.rendition: ${JSON.stringify(rendition)} is not one of ${RENDITIONS.join(", ")}`);
  }
  const r = rendition as HeadlessRendition;
  const size = j.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new Error(`${at}.size: ${JSON.stringify(size)} must be an integer from ${MIN_SIZE} to ${MAX_SIZE}`);
  }
  const def = DEFAULT_BACKDROP[r];
  let backdrop: string | null;
  if (j.backdrop === undefined) backdrop = def;
  else if (j.backdrop === null) {
    if (def !== null) throw new Error(`${at}.backdrop: ${r} requires a backdrop; null would give transparent output`);
    backdrop = null;
  } else if (typeof j.backdrop === "string" && HEX.test(j.backdrop)) backdrop = j.backdrop.toLowerCase();
  else throw new Error(`${at}.backdrop: ${JSON.stringify(j.backdrop)} must be a #rrggbb colour`);
  return { rendition: r, size, backdrop };
}

export function resolveJobs(jobs: unknown): ResolvedJob[] {
  if (!Array.isArray(jobs)) throw new Error("jobs: must be an array");
  return jobs.map((j, i) => resolveJob(j, i));
}
