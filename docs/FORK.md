# About this fork

SPDX-License-Identifier: MPL-2.0

- Upstream: Refract (MPL-2.0), the project this repository was forked from; see `README.md` and `LICENSE`.
- Pinned upstream base: `7b8f11a` ("update: Bump version to 0.1.8").
- Our changes: `NOTICE.md` lists every file we added or modified and why.
- Purpose: a headless, WebGL2-only entry (`src/headless.ts`) used for approximate icon renders.

## Pinning a commit
Consumers pin a full commit SHA of this repository (never a branch) in their lockfile or Dockerfile, for example
`git clone <fork-url> && git checkout <sha>`, and record the SHA as the renderer version. The pinned commit must be
public (MPL section 3.2 source availability): run `scripts/check-published.sh` before pinning; it exits non-zero when
HEAD is not contained in `origin/master`.

Until the changes are pushed to the public fork this check fails; that is expected.

## Build and use
```sh
bun install
bun run build:headless    # dist-headless/refract-headless.js + headless.html
bun test
node scripts/headless-render.mjs --out out --size 512 path/to/a.icon
```
Renders need Chromium (`playwright-core` uses the browsers installed by Playwright); the script asserts the SwiftShader
renderer unless `--allow-gpu`.
