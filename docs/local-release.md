# Local-only verification and releases

Cost policy: GitHub stores source and PRs only; automatic GitHub Actions and automatic Git-triggered Vercel deployments are disabled. Do not invoke remote build/sandbox runners or create per-commit previews. Existing production remains available until an explicitly verified new release.

On a network-enabled local machine, use Node 22+, install dependencies once (npm install; use npm ci after a dependency lockfile is committed), and install the Playwright Chromium browser once with npx playwright install chromium. Install the Vercel CLI locally and link to the intended existing Home Engine project with vercel link. Verify the team and project before release; never commit credentials or .vercel configuration.

- Run npm run check, npm test and npm run test:browser against a fresh local build before merging changes. For the full release gate use npm run verify:local, which strictly validates the asset lock, builds with type and unit checks, then executes the browser tests on the built dist.
- After merging the tested changes, checkout the exact intended main commit on the local machine. Run npm run release:local. It runs the full gate, stages the same tested dist into the Vercel Build Output API static directory, verifies served asset bytes and refuses private directories/symlinks, then uploads via vercel deploy --prebuilt --prod. It stops on any failure. The release command assumes that the CLI is installed, authenticated and linked to the verified project.
- Record the exact git commit, local test outputs, and deployed URL in the PR/issue. Do not close an issue until its acceptance criteria are satisfied.
- Batch releases rather than uploading every intermediate change. No functions, databases or runtime rendering services are needed. Rendering is client-side. Static hosting, asset traffic and existing Vercel plan charges may still incur costs. This policy cannot guarantee a zero invoice.
- If local dependency installation or prebuilt upload is unavailable, stop rather than using paid remote compute. A configuration commit removing cloud triggers is a control-plane change, not a graphics release.

Existing assets are content-addressed; cache headers keep immutable model and texture payloads cached for a year. The catalog revalidates, so changed assets are fetched using their new hashed names.

## Reuse reviewed source assets

After a successful asset download, original source bytes are stored in the ignored `.asset-cache/v1/` directory outside `public`. Each subsequent asset build checks the approved URL, locked byte count, SHA-256 and format before accepting a cache hit; invalid entries must be fetched again and verified. Downloads are committed to the cache atomically. The current nine-source lock totals 33,837,617 bytes (about 33.8 MB), so a fully warmed cache can avoid that much repeated source download per build. This is a lock-derived potential saving, not a measured CDN transfer. Derived Meshopt assets are still rebuilt with the installed toolchain; neither the release validation gate nor optimizer checks are skipped. The cache is per checkout, requires an initial successful download, and does not replace npm or Playwright caches. It may be removed manually to reclaim disk space; never copy it into the deployment. `SOURCE_CACHE_SUMMARY` reports hits and reused bytes.
