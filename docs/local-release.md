# Local-only verification and releases

Cost policy: GitHub stores source and PRs only; automatic GitHub Actions and automatic Git-triggered Vercel deployments are disabled. Do not invoke remote build/sandbox runners or create per-commit previews. Existing production remains available until an explicitly verified new release.

On a network-enabled local machine, use Node 22+, install dependencies once (npm install; use npm ci after a dependency lockfile is committed), and install the Playwright Chromium browser once with npx playwright install chromium. Install the Vercel CLI locally and link to the intended existing Home Engine project with vercel link. Verify the team and project before release; never commit credentials or .vercel configuration.

- Run npm run check, npm test and npm run test:browser against a fresh local build before merging changes. For the full release gate use npm run verify:local, which strictly validates the asset lock, builds with type and unit checks, then executes the browser tests on the built dist.
- After merging the tested changes, checkout the exact intended main commit on the local machine. Run npm run release:local. It runs the full gate, stages the same tested dist into the Vercel Build Output API static directory, verifies served asset bytes and refuses private directories/symlinks, then uploads via vercel deploy --prebuilt --prod. It stops on any failure. The release command assumes that the CLI is installed, authenticated and linked to the verified project.
- Record the exact git commit, local test outputs, and deployed URL in the PR/issue. Do not close an issue until its acceptance criteria are satisfied.
- Batch releases rather than uploading every intermediate change. No functions, databases or runtime rendering services are needed. Rendering is client-side. Static hosting, asset traffic and existing Vercel plan charges may still incur costs. This policy cannot guarantee a zero invoice.
- If local dependency installation or prebuilt upload is unavailable, stop rather than using paid remote compute. A configuration commit removing cloud triggers is a control-plane change, not a graphics release.

Existing assets are content-addressed; cache headers keep immutable model and texture payloads cached for a year. The catalog revalidates, so changed assets are fetched using their new hashed names.


## Automatically release main, without remote build compute

Use a dedicated clean checkout on a network-enabled local machine that stays online (not a GitHub-hosted runner). Link the Vercel CLI to Home Engine and install Playwright Chromium once. Set HOME_ENGINE_RELEASE_CHECKOUT=1, HOME_ENGINE_VERCEL_PROJECT_ID and HOME_ENGINE_VERCEL_ORG_ID to the expected IDs from your verified project; keep them and all credentials local. Run:

```sh
node scripts/watch-main.mjs --watch
```

Without --watch it runs once. The watcher checks origin/main every 60 seconds, checks the served production commit, verifies the exact new commit locally, stages the tested output, uploads prebuilt static files, then checks /release.json on the production domain. It skips already-deployed and superseded commits, refuses duplicate deployment when native Git builds are enabled, and stops rather than repeatedly deploying on a failure. It does not merge PRs or modify feature branches. On abrupt termination, check that no process is running before removing the stale .git/home-engine-release.lock file. If the production marker is inaccessible, inspect production rather than restarting blindly. Do not operate the release watcher and native Git builds together.

Three local unit tests for identity, origin and target guards passed; actual Git/Vercel roundtrip still requires network access, an authenticated linked CLI and a real release checkout. Browser and full application tests remain required.

## Alternative: Vercel Git deployments on main only

For true server-side deployment from any GitHub main push, Vercel can build directly without GitHub Actions. Before enabling, verify Home Engine uses Standard build machines and on-demand concurrency is OFF. Vercel documents Standard builds without on-demand concurrency as uncharged on Pro, but hosting and bandwidth remain subject to billing. Do not enable Enhanced/Turbo, paid concurrency or cloud tests. Project setting permissions prevented us from verifying/enforcing the machine/concurrency configuration remotely; leave native deployments disabled until the account owner confirms this.

Then change the git section of vercel.json to:
```json
{"git":{"deploymentEnabled":{"**":false,"main":true}}}
```
Set the production branch to main and keep preview deployments disabled in project settings. Use a production build command that strictly prepares locked assets and bundles the application (and generates lightmaps if the command exists), without rerunning the local test suite:
```sh
npm run assets:strict && npm run bake:lightmaps --if-present && npm exec --offline -- vite build
```
The explicit main rule wins when both minimatch rules match. For a manual prebuilt release, retain the current release command and disable native Git deployments to avoid duplicate builds. Source: https://vercel.com/docs/project-configuration/git-configuration and https://vercel.com/docs/builds/managing-builds. Native Git build cost is not verified for this account; do not claim it is zero.
