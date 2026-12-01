import type { IconDocument } from "../model/types";
import { RENDITIONS } from "../model/types";
import { UNIFORM_FLOAT_COUNT } from "./uniformLayout";

// iOS 26.4 ICRRenderingParameters.standardHighlights, initializer 0x1b308f4a8.
// SizeBasedValue storage order: display, large, medium, small. Thresholds at
// 0x1b30dc9e0/0x1b308fb84 are 25, 60, 128. Using render pixels to select a size
// class is our preview adapter; native device/display-scale routing is pending.
type SizeValues = readonly [number, number, number, number];
function sizeValue(values: SizeValues, size: number): number {
  return values[size < 25 ? 3 : size < 60 ? 2 : size < 128 ? 1 : 0];
}

export function glyphHighlightParameters(size: number, width: number | null) {
  return {
    width: width ?? 0.3 * sizeValue([12, 12, 10, 10], size), // run 1: 0.3x, ictool layer rim is about 2 px at 512
    inset: sizeValue([6, 0, 2, 3], size),
    minInsetPixels: sizeValue([1, 0, 0, 0], size),
    staticOpacity: sizeValue([0.08, 0.05, 0.05, 0.03], size),
    dynamicOpacity: sizeValue([0.3, 0.18, 0.2, 0.2], size),
    curvature: sizeValue([0.8, 0, 0, 0], size),
  };
}

const TOP_RIM_WIDTH = 0.7, TOP_RIM_OPACITY = 1.5, BOTTOM_RIM_WIDTH = 0.7, BOTTOM_RIM_OPACITY = 1.15;

/** Pass-specific packing for chiclet_highlight; never used as material uniforms. */
export function chicletHighlightUniforms(renderSize: number, iconSize: number, doc: IconDocument): Float32Array<ArrayBuffer> {
  const u = new Float32Array(UNIFORM_FLOAT_COUNT);
  u.set([renderSize, renderSize, 1 / renderSize, 1 / renderSize]);
  u[4] = 0.18 * renderSize;
  const scale = iconSize / 1024;
  const angle = doc.lightAngleDeg * Math.PI / 180;
  const dark = RENDITIONS[doc.previewRendition].dark;
  const width = sizeValue([22, 22, 30, 39], iconSize) * scale;
  // Each lobe: width in render pixels, angular threshold, inset, opacity.
  // Native angular spreads are 78/65/180 degrees. Cosine is the preview's
  // angle-to-dot adapter; the native CPU conversion has not been reconstructed.
  // Run 1 (fidelity/HISTORY.md): with the vertical light, lobe 0 is the top rim and lobe 1 the bottom rim; the
  // measured ictool rims are a strong top edge and a narrower bottom one.
  u.set([width * TOP_RIM_WIDTH, Math.cos(78 * Math.PI / 180), 0,
    TOP_RIM_OPACITY * sizeValue(dark ? [0.4, 0.4, 0.3, 0.2] : [0.6, 0.6, 0.5, 0.4], iconSize)], 20);
  u.set([width * BOTTOM_RIM_WIDTH, Math.cos(65 * Math.PI / 180), 0,
    BOTTOM_RIM_OPACITY * sizeValue(dark ? [0.25, 0.25, 0.2, 0.15] : [0.4, 0.4, 0.3, 0.25], iconSize)], 24);
  u.set([width, -1, 0,
    sizeValue(dark ? [0.05, 0.05, 0.04, 0.03] : [0.08, 0.08, 0.06, 0.04], iconSize)], 28);
  // Static and dynamic: incoming direction XY, bias, intensity.
  u.set([1, 0, 1, 0], 32); // run 1: static light off
  u.set([0, 1, 0.5, 1], 36); // run 1: vertical (ictool's container rim is lit top/bottom, not at the light angle)
  u.set([1.1, 1.1, 1, 0], 40); // key, fill, rim brightness
  u[44] = sizeValue([0.8, 0, 0, 0], iconSize);
  return u;
}
