import fs from 'node:fs/promises';
import path from 'node:path';

// The current fictional viewer produces HTML, hashed Vite JS/CSS bundles, the
// separately validated engine-assets catalog and an optional release marker.
// New public file types require deliberate review, not a permissive glob.
const bundleName = /^[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;
export async function verifyPublicOutput(dist) {
  if (!(await fs.lstat(dist)).isDirectory()) throw Error('Invalid dist directory');
  const expected = new Set(['index.html', 'assets', 'engine-assets']);
  for (const entry of await fs.readdir(dist, { withFileTypes: true })) {
    const name = entry.name;
    if (name === 'release.json' || name === 'index.html') {
      if (!entry.isFile()) throw Error('Unexpected public file type: ' + name);
      if (name === 'release.json') {
        // Accept only the canonical SHA-only marker emitted by watch-main.mjs.
        // Do not allow arbitrary metadata to ride through the filename allowlist.
        const file = path.join(dist, name);
        if ((await fs.stat(file)).size !== 54 ||
            !/^\{"commit":"[0-9a-f]{40}"\}\n$/.test(await fs.readFile(file, 'utf8'))) {
          throw Error('Invalid public release marker');
        }
      }
    } else if (name === 'assets' || name === 'engine-assets') {
      if (!entry.isDirectory()) throw Error('Unexpected public directory type: ' + name);
    } else {
      throw Error('Unexpected public output: ' + name);
    }
    expected.delete(name);
  }
  if (expected.size) throw Error('Missing public output: ' + [...expected].join(', '));
  const assets = await fs.readdir(path.join(dist, 'assets'), { withFileTypes: true });
  for (const entry of assets) {
    if (!entry.isFile() || !bundleName.test(entry.name)) {
      throw Error('Unexpected viewer bundle output: ' + entry.name);
    }
  }
  if (!assets.some(entry => entry.name.endsWith('.js'))) throw Error('Missing viewer JS bundle');
  // Engine assets are separately checked by verifyAssetOutput and the source lock.
  // This is a structural allowlist, not a proof of the contents of a JS bundle.
}
