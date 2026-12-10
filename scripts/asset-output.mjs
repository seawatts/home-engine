import fs from 'node:fs/promises';
import path from 'node:path';

const generated = /^[A-Za-z0-9_]+-[0-9a-f]{12}\.(jpg|hdr|glb)$/;
const basisFiles = ['basis_transcoder.js', 'basis_transcoder.wasm'];

/** Validate catalog filenames and inspect the dedicated generated asset directory.
 * Only prune recognized, unreferenced regular files; never remove unknown files.
 * Use after a successful preparation, before building, or in read-only release mode.
 */
export async function verifyAssetOutput(dir, assets, { prune = false } = {}) {
  const expected = new Set(['catalog.json']);
  for (const [key, asset] of Object.entries(assets)) {
    if (asset.state !== 'bundled') throw Error('Unbundled asset: ' + key);
    const name = asset.url?.slice('/engine-assets/'.length);
    if (!asset.url?.startsWith('/engine-assets/') || !generated.test(name) ||
        !/^[a-f0-9]{64}$/.test(asset.sha256) ||
        !name.startsWith(key + '-' + asset.sha256.slice(0, 12) + '.') || expected.has(name)) {
      throw Error('Invalid asset output name: ' + key);
    }
    expected.add(name);
  }
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('Invalid asset output directory');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const stale = [];
  for (const entry of entries) {
    const name = entry.name;
    if (name === 'basis' && entry.isDirectory()) continue;
    if (!entry.isFile()) throw Error('Unexpected asset output type: ' + name);
    if (expected.delete(name)) continue;
    if (!generated.test(name)) throw Error('Unexpected asset output file: ' + name);
    stale.push(name);
  }
  if (expected.size) throw Error('Missing asset output: ' + [...expected].join(', '));
  const basisDir = path.join(dir, 'basis');
  if (!(await fs.lstat(basisDir)).isDirectory()) throw Error('Invalid Basis directory');
  const basis = await fs.readdir(basisDir, { withFileTypes: true });
  if (basis.length !== basisFiles.length || basis.some(e => !e.isFile() || !basisFiles.includes(e.name))) throw Error('Unexpected Basis output');
  if (stale.length && !prune) throw Error('Stale generated asset output: ' + stale.join(', '));
  let bytes = 0;
  for (const name of stale) {
    const file = path.join(dir, name);
    const stat = await fs.lstat(file);
    if (!stat.isFile()) throw Error('Unexpected stale asset type: ' + name);
    await fs.unlink(file);
    bytes += stat.size;
  }
  return { removed: stale.length, bytes };
}
