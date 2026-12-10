# Local-only verification and releases

Cost policy: GitHub stores source and PRs only; automatic GitHub Actions and automatic Git-triggered Vercel deployments are disabled. Do not invoke remote build/sandbox runners or create per-commit previews. Existing production remains available until an explicitly verified new release.

On a network-enabled local machine, use Node 22+, install dependencies once (npm install; use npm ci after a dependency lockfile is committed), and install the Playwright Chromium browser once with npx playwright install chromium. Install the Vercel CLI locally and link to the intended existing Home Engine project with vercel link. Verify the team and project before release; never commit credentials or .vercel configuration.

- Run npm run check, npm test and npm run test:browser against a fresh local build before merging changes. For the full release gate use npm run verify:local, which strictly validates the asset lock, builds with type and unit checks, then executes the browser tests on the built dist.
- After merging tested changes, use the dedicated authenticated release checkout and set the three guard environment variables described below. Run `npm run release:local` once to fetch and verify the current origin/main commit, stage the tested dist with its release identity, upload the prebuilt static files and verify the production marker. This command uses the same fail-stop, target, cleanliness, duplicate-prevention and SHA checks as the watcher. It does not release arbitrary branches. `npm run stage:local` alone only prepares files; do not bypass the guarded release entrypoint with a direct upload.
- Record the exact git commit, local test outputs, and deployed URL in the PR/issue. Do not close an issue until its acceptance criteria are satisfied.
- Batch releases rather than uploading every intermediate change. No functions, databases or runtime rendering services are needed. Rendering is client-side. Static hosting, asset traffic and existing Vercel plan charges may still incur costs. This policy cannot guarantee a zero invoice.
- If local dependency installation or prebuilt upload is unavailable, stop rather than using paid remote compute. A configuration commit removing cloud triggers is a control-plane change, not a graphics release.

Existing assets are content-addressed; cache headers keep immutable model and texture payloads cached for a year. The catalog revalidates, so changed assets are fetched using their new hashed names.


## Automatically release main, without remote build compute

Use a dedicated clean checkout on a network-enabled local machine that stays online (not a GitHub-hosted runner). Link the Vercel CLI to Home Engine and install Playwright Chromium once. Set HOME_ENGINE_RELEASE_CHECKOUT=1, HOME_ENGINE_VERCEL_PROJECT_ID and HOME_ENGINE_VERCEL_ORG_ID to the expected IDs from your verified project; keep them and all credentials local. Run:

```sh
npm run release:local -- --watch
```

Without `--watch`, `npm run release:local` runs once. The watcher checks origin/main every 60 seconds, checks the served production commit, verifies the exact new commit locally, stages the tested output, uploads prebuilt static files, then checks /release.json on the production domain. It skips already-deployed and superseded commits, refuses duplicate deployment when native Git builds are enabled, and stops rather than repeatedly deploying on a failure. It does not merge PRs or modify feature branches. On abrupt termination, check that no process is running before removing the stale .git/home-engine-release.lock file. If the production marker is inaccessible, inspect production rather than restarting blindly. Do not operate the release watcher and native Git builds together.

Three local unit tests for identity, origin and target guards passed; actual Git/Vercel roundtrip still requires network access, an authenticated linked CLI and a real release checkout. Browser and full application tests remain required.

## Native Git deployments remain disabled

Keep `git.deploymentEnabled: false` in `vercel.json`. Do not enable main-only builds, previews, paid concurrency or remote runners under the current cost policy. If the local gate or prebuilt upload is unavailable, leave production unchanged. Any future change to this policy requires explicit user authorization.
