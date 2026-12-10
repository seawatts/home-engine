# Home Engine

Mobile-first, property-independent residential walkthrough engine. Three.js / TypeScript / Vite. The public repository contains a fictional demo; actual property manifests, photographs and scan data are intentionally excluded.

## Local development
Node 22+. Run `npm install`, `npm run build`, and `npm run dev`. No API keys needed. External sample assets may fail and use procedural fallbacks.

## Systems
- src/engine/manifest.ts — schema validation, plan calibration
- src/engine/spatial.ts — collision broadphase
- src/engine/quality.ts — adaptive resolution
- src/engine/render-pipeline.ts — render lifecycle, telemetry, experimental GTAO
- src/engine/assets.ts — glTF loading, cache and decoder hooks
- src/world/bootstrap.js — transitional world, navigation, lighting and controls
- src/properties/demo.json — fictional three-floor fixture
- tests/engine.test.mjs — deterministic core tests

## Property packages
For now, replace the demo import with a separately maintained property manifest in a private workspace. The prototype supports three-floor layouts; generic arbitrary-floor ingestion, meter-native geometry and per-property environment definitions still need engineering. Do not commit listing photos, addresses, exact property plans, account identifiers or credentials to the public repository. See ROADMAP.md.

## Asset attribution
Khronos glTF Sample Assets: Sheen Chair (Wayfair LLC, CC0); Sheen Wood Leather Sofa (Darmstadt Graphics Group / Eric Chadwick, CC BY 4.0, original Fran Calvente CC0); Diffuse Transmission Plant (Darmstadt Graphics Group / Eric Chadwick, CC BY 4.0, original Rico Cilliers CC0). See https://github.com/KhronosGroup/glTF-Sample-Assets and https://creativecommons.org/licenses/by/4.0/. Optional scanned material/HDR sources: Poly Haven (CC0). Verify source asset licenses before redistribution.

## Validation
Static checks and tests are mandatory and must run locally; cloud CI and automatic Git deployments are disabled. Browser and physical iPhone rendering and performance must be validated before promotion. The public demo is not a photorealistic reconstruction or measurement survey.

## Browser tests
Run `npx playwright install chromium`, `npm run build`, and `npm run test:browser`. The suite uses a landscape mobile viewport and software WebGL, with network fallback coverage. Physical iPhone performance still requires real-device testing. A read-only `?diagnostics=1` mode exposes live scene state for regression tests.

## Build-time graphics assets
`npm run assets:prepare` downloads the approved Poly Haven maps and HDR and Khronos GLBs, validates binary envelopes and embedded glTF dependencies, applies byte limits and writes a content-addressed catalog to `public/engine-assets/`. Local builds package those assets using `npm run build:assets`. `npm run assets:strict` fails if any selected asset is missing. The browser loads only same-origin packaged assets; missing entries retain procedural substitutes. Source URLs, checksums and licensing are recorded in the catalog. Source bytes are pinned in `assets.lock.json` from the verified production catalog; a changed source fails validation. GLB models are converted using Meshopt and retained only when smaller and their extension/primitive roundtrip checks pass. Source and served hashes, sizes and compression status are recorded. KTX2 conversion and LODs remain tracked in issue #2.

## Compact viewer and contact lighting
The mobile viewer starts with a compact toolbar. Options expands a height-bounded scrolling panel, and diagnostics is separately dismissible. Furniture grounding uses one instanced contact decal batch per floor, rebuilt after GLTF replacement. It is a low-cost AO approximation, not baked global illumination. Daylight ambient fill has been reduced to emphasize direct sunlight. Verify both quality and frame rate on actual devices.


## Local-only release policy
See [the local release guide](docs/local-release.md). Use `npm run verify:local` before merging, then release a verified main commit with `npm run release:local` from an authenticated, correctly linked local machine. GitHub Actions and Git-triggered Vercel deployments are disabled. No remote build is permitted as a fallback.
