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

## T3.4 run 2 (Default retune, continued)

Numbers are Default / Dark at 512 px over white (PSNR dB, windowed SSIM, range over the 7 bundles), WebGL2 on SwiftShader.
Start (run-1 state): Default 26.5-32.0 / 0.949-0.975, Dark 27.1-32.2 / 0.948-0.976.

A false lead first: probing the goldens with sharp's default decode converts their Display P3 profile to sRGB and made the
layer colours look 10-19 levels off in red. The harness strips the profile and compares the stored numbers, and those match
(run 1 was right: interior colour is exact). Probes must strip the iCCP chunk like `stripIcc`. A p3 -> sRGB output pass was
built from that false reading, measured worse (Default 23.1-29.5) and reverted.

Findings from correct probes of the goldens:

1. Layer rim: ictool's rim is a 2 px line ON the layer edge, at the top and at the bottom edge; Refract's sat 3 px inside
   (the 6/1024 inset) and only at the top.
2. Container edge: an all-around darkening (about 25 %, gone after about 6 px, a little stronger in red) under the top and
   bottom rims; Refract had a faint white all-around ring (the omnidirectional lobe) instead.
3. Container top/bottom rims add light: the excess over the interior colour is about equal in all channels (122,255,255 over
   (76,157,178)), not a mix toward white, with a short steep part and a tail of about 8 px. Refract mixed to white along a
   linear ramp.
4. A glass group without a `translucency` key (split, pick-indigo) is translucent in the goldens: the layer fades toward the
   bottom exactly like a group with translucency 0.3 (Refract treated it as disabled). Probe split Dark x=340: golden
   244 -> 207 over y 150-375, now within 1 level to y 350.
5. Layer edge coverage is about 0.2 px larger in Refract than in ictool.

| step | change | Default PSNR | Default wSSIM | Dark PSNR | Dark wSSIM | kept |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | run-1 state | 26.5-32.0 | 0.949-0.975 | 27.1-32.2 | 0.948-0.976 | |
| 1 | layer rim inset 0 (was 3 px at 512) | 26.8-32.2 | 0.958-0.975 | 27.2-32.2 | 0.958-0.976 | yes |
| 2 | layer rim width 0.3x -> 0.45x | 26.8-32.3 | 0.959-0.975 | 27.2-32.2 | 0.959-0.976 | yes |
| 3 | glass_highlight static light at the bottom edge ((0,-1), 0.7x dynamic opacity); 1.2x tried, 0.9x kept | 26.9-32.8 | 0.963-0.975 | 27.1-32.2 | 0.963-0.976 | yes |
| 4 | layer coverage erosion (cov - 0.2)/0.8: edge pixels matched, metric flat, worse at 32 px | 26.9-32.8 | 0.962-0.975 | 27.1-32.1 | 0.963-0.975 | no (removed) |
| 5 | dark all-around edge ring (lobe 2 to black, applied first, 0.25 opacity, 0.55 width), then 0.4 / 0.6 | 27.4-33.1 | 0.965-0.979 | 27.3-32.8 | 0.964-0.978 | yes |
| 6 | rim profile (1-d/w)^2, top width 0.7 -> 1.0 | 27.8-33.6 | 0.964-0.978 | 27.4-32.8 | 0.963-0.976 | superseded |
| 7 | top/bottom rims additive instead of mix to white (width 1.0, opacity 1.5: far too strong) | 26.4-30.2 | 0.961-0.971 | 27.1-32.0 | 0.962-0.975 | superseded |
| 8 | additive, top width 0.6, opacity 1.0 | 29.3-34.4 | 0.973-0.983 | 27.5-32.9 | 0.968-0.981 | superseded |
| 9 | per-channel cyan tint on the additive rim (1, 1.35, 1.35) | 28.6-32.9 | 0.970-0.980 | 27.5-33.4 | 0.968-0.981 | no (appicon's golden rim is not cyan) |
| 10 | profile (1-d/w)^3 with the 0.2 floor removed, top width 1.2, opacity 1.0; bottom width 1.0, opacity 1.0 | 29.6-35.8 | 0.974-0.986 | 27.6-33.1 | 0.966-0.983 | yes |
| 11 | default translucency for a glass group without the key: enabled 0.5 (0.2 and 0.3 tried; 0.5 too strong) | 27.6-35.8 (0.5) | 0.962-0.986 | 25.6-33.1 | 0.959-0.983 | |
| 12 | same, 0.3 | 31.6-35.8 | 0.974-0.986 | 31.0-33.1 | 0.966-0.983 | yes |
| 13 | additive rims only from 128 px up (32 px: additive measured clearly worse, mix kept) | 31.9-36.0 | 0.974-0.986 | 31.1-33.3 | 0.967-0.983 | yes (final) |

Final (512): Default PSNR 31.9-36.0, wSSIM 0.974-0.986; Dark PSNR 31.1-33.3, wSSIM 0.967-0.983.
Target: PSNR >= 30 is met on all 7 for Default and Dark. wSSIM >= 0.98 is met on 3 of 7 Default bundles (appicon 0.986,
sunrise 0.985, crest 0.982) and on 1 of 7 for Dark (appicon 0.983); the rest are 0.974-0.979 (Default) and 0.967-0.978 (Dark).
Worst wSSIM bundles: moon 0.974 (Default), moon 0.967 (Dark).

Remaining error: the container's outer 1-2 px (golden dark outer pixel, ours lighter; the container edge anti-aliasing and
the rim at the very edge), the broad faint bottom glow (about +8 levels over 10 px in the golden), the rim's per-channel
colour (golden rim is tinted by the background, not uniform), and the ictool layer bevel gradient (about +6 over 8 px inside
the layer edge). 32 px is not retuned (Default 20.4-26.6 dB; the thresholds only tightened where it improved).

The shader edits are GLSL only (WGSL unchanged), so the WebGPU path differs from WebGL2 until ported. The default
translucency change (`defaultTranslucency` in model/types.ts) also changes the app's default for new groups.
