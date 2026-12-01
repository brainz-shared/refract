# Fidelity history

SPDX-License-Identifier: MPL-2.0

Numbers: Default / Dark at 512 px over white, ranges over the 7 corpus bundles (PSNR dB, windowed SSIM), measured on the
WebGL2 path (SwiftShader, Docker arm64) against the ictool goldens.

## T3.4 run 1 analysis (Default retune)

Method: per-bundle signed diff images, pixel probes along the container edge, and an error-energy split by region.
At baseline (PSNR 21-24.5) the error was:

| region | share of squared error |
| --- | --- |
| container rim, 0-12 px from the squircle edge | about 45 % |
| flat interior (the static light's wide halo, layer shadow areas) | about 36 % |
| layer edges (bevel, shadow edge) | 5-20 % |

Findings:

1. Interior colour is already exact (P3 numbers used as stored; no tone or gamma mismatch: probes agree within 1-2 levels).
2. Container rim: Refract lights it at left and right (static light (1,0) plus the 45 degree light), a 11 px wide white
   band. ictool has no left/right rim (a 6 px darkening of about 25 % instead), a strong narrow top edge (peak 1.0, about
   8 px, convex) and a narrower bottom edge (peak 0.5, about 6 px).
3. The layer highlight has the same problem: lit at the 45 degree angle (left and top edges, 5 px) where ictool draws a
   2 px top edge.
4. The background gradient reaches its end stops about 9 % in from each edge (span about 0.82 of the canvas); Refract
   spanned the full canvas.
5. Not addressed (run 2): the left/right edge darkening, the convex rim profile, layer shadow darkness near layer edges,
   the golden's 1-2 px crisp specular line along layer tops.

## Steps (Default PSNR / wSSIM, Dark worst PSNR / wSSIM)

| step | change | Default PSNR | Default wSSIM | Dark worst PSNR | Dark worst wSSIM | kept |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | baseline | 21.1-24.5 | 0.894-0.932 | 22.8 | 0.893 | |
| 1 | background gradient span 0.82 (`BACKGROUND_GRADIENT_SPAN`, compositor.ts) | 21.1-24.8 | 0.898-0.934 | 22.8 | 0.899 | yes |
| 2 | chiclet static light intensity 1 -> 0 (highlightParameters.ts) | 25.1-29.4 | 0.912-0.949 | 25.4 | 0.913 | yes |
| 3 | chiclet dynamic light vector (cos a, sin a) -> (0, 1): top and bottom rims | 26.0-32.1 | 0.927-0.965 | 26.4 | 0.926 | yes |
| 4 | top rim width x1.3, opacity x1.5; bottom width x0.6 | 23.5-28.7 | 0.927-0.965 | 25.1 | 0.925 | no (too wide) |
| 5 | top rim width x0.7, opacity x1.5; bottom width x0.7, opacity x1.15 | 25.7-32.0 | 0.938-0.975 | 26.4 | 0.936 | yes |
| 6 | layer highlight: light vector (0, 1), static opacity 0 (uniforms.ts) | 26.0-32.0 | 0.937-0.975 | 26.9 | 0.935 | yes (neutral, sets up 7) |
| 7 | layer highlight width x0.5 | 26.4-32.0 | 0.946-0.975 | 27.0 | 0.945 | yes |
| 8 | layer highlight width x0.3 | 26.5-32.0 | 0.949-0.975 | 27.1 | 0.948 | yes (final) |

Final (512): Default PSNR 26.5-32.0, wSSIM 0.949-0.975; Dark PSNR 27.1-32.2, wSSIM 0.948-0.976. Target (PSNR >= 30 and
wSSIM >= 0.98 on all 7) is NOT met: PSNR >= 30 on 4 of 7 (appicon 32.0, sunrise 31.5, fan 30.5, crest 30.2), wSSIM best 0.975.
Worst bundles: moon 26.6 / 0.949, pick-indigo 26.5 / 0.954, split 29.2 / 0.965.

The light vector and static-light changes edit constants shared with the WGSL path through `uniforms.ts` and
`highlightParameters.ts`; the shaders are untouched and the WebGPU build is unchanged (tsc and tests pass), but its output
changes in the same way and was not measured. No liquid-composer value was used.
