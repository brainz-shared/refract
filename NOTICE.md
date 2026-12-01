# Changes in this fork

SPDX-License-Identifier: MPL-2.0

This repository is a fork of Refract, licensed under MPL-2.0 (see `LICENSE`; third-party notices in `THIRD_PARTY_NOTICES`).
Upstream base commit: `7b8f11a` ("update: Bump version to 0.1.8"). Upstream source files carry no per-file headers and we added none.
Our new files carry `SPDX-License-Identifier: MPL-2.0`. The changes below are made available under the same licence.

The Tauri app and its build (`vite.config.ts`, `src-tauri/`) are unchanged.

## Added
- `src/headless.ts`: headless entry (Canvas2D + WebGL2 only, WebGL2 forced, no React/UI): `renderJobs`, `rendererInfo`. Why: server-side approximate renders (App Master render worker) with the same renderer as the editor canvas.
- `src/headless-jobs.ts`: pure job validation (renditions, size 16-1024, default backdrops, tint rejection). Why: testable without a GPU.
- `vite.headless.config.ts`: library build to `dist-headless/refract-headless.js`; injects package version + git commit.
- `headless.html`: page that loads the library and exposes `window.refractHeadless` for Playwright.
- `scripts/headless-render.mjs`: renders `.icon` bundle directories to PNG files with headless Chromium (SwiftShader).
- `scripts/check-published.sh`: fails unless HEAD is contained in `origin/master` (a pinned commit must be public).
- `tests/headless-jobs.test.ts`, `tests/headless-render.test.ts`, `tests/fixtures/dot.icon/`: tests and a small original fixture icon.
- `docs/FORK.md`: upstream, pinned base, how consumers pin a commit.
- `NOTICE.md`: this file.

## Modified
- `src/render/compositor.ts`, `src/render/highlightParameters.ts`, `src/render/uniforms.ts`: Default/Dark glass retuned against Apple ictool renders (background gradient span 0.82, container static light off and light vector (0,1), narrower top/bottom rim, thinner layer highlight); measured in `fidelity/HISTORY.md`. Also shifts the WebGPU path (shared constants), not measured there.
- Run 2 of the same retune: `src/render/glsl.ts` (chiclet_highlight: the omnidirectional edge-ring lobe is applied first, as a darkening; the top and bottom rims add light at 128 px and up instead of mixing to white; rim profile `(1 - d/width)^3` in `glassHighlightStrength`; glass_highlight's second light points at the bottom edge), `src/render/highlightParameters.ts` (layer rim on the edge and wider, dark edge ring, rim widths and opacities), `src/render/uniforms.ts` (bottom-edge layer rim opacity) and `src/model/types.ts` (a glass group without a `translucency` key is enabled at 0.3, as ictool renders it). GLSL only: the WGSL shaders were not changed, so the WebGPU path now differs from WebGL2. Measured in `fidelity/HISTORY.md`; no liquid-composer value used.
- Run 3 (automatic fills): `src/render/compositor.ts` (ictool's automatic document background measured from its goldens: neutral vertical ramp 255 -> 246 in Default and 31 -> 15 in Dark; automatic-gradient layer fills as fitted per-channel multiples of the authored colour, 0.82 span), `fidelity/cli.ts` (`--own` per-bundle thresholds, bundle keys looked up first by `check`) and its test. Measured in `fidelity/HISTORY.md`.
- `fidelity/thresholds.json`: tightened from the retuned measurements; re-derived in run 3 (pooled keys from the 7 old bundles, own keys for the 3 automatic-fill bundles).
- `package.json`: scripts `build:headless` and `test`; dev dependency `playwright-core@1.65.1` (also moves `@webgpu/types` into alphabetical order).
- `bun.lock`: follows the dependency change.
- `.gitignore`: ignores `dist-headless`.
