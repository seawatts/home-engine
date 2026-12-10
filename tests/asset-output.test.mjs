import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { verifyAssetOutput } from '../scripts/asset-output.mjs';

const name = 'chair-aaaaaaaaaaaa.glb';
const stale = 'chair-bbbbbbbbbbbb.glb';
const assets = { chair: { state: 'bundled', url: '/engine-assets/' + name, sha256: 'a'.repeat(64) } };
async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'home-asset-output-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'basis'));
  for (const file of ['catalog.json', name, 'basis/basis_transcoder.js', 'basis/basis_transcoder.wasm']) await fs.writeFile(path.join(dir, file), 'fixture');
  return dir;
}
test('clean output passes without mutation', async t => {
  const dir = await fixture(t);
  assert.deepEqual(await verifyAssetOutput(dir, assets), { removed: 0, bytes: 0 });
});
test('warm builds prune only obsolete generated payloads and count bytes', async t => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, stale), Buffer.alloc(4096));
  await fs.writeFile(path.join(dir, 'removedModel-cccccccccccc.jpg'), Buffer.alloc(1024));
  await assert.rejects(verifyAssetOutput(dir, assets), /Stale generated/);
  assert.deepEqual(await verifyAssetOutput(dir, assets, { prune: true }), { removed: 2, bytes: 5120 });
  assert.deepEqual(await verifyAssetOutput(dir, assets), { removed: 0, bytes: 0 });
  assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'fixture');
});
test('unexpected files fail before any stale payload is removed', async t => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, stale), 'old');
  await fs.writeFile(path.join(dir, 'private-plan.png'), 'private');
  await assert.rejects(verifyAssetOutput(dir, assets, { prune: true }), /Unexpected asset output file/);
  assert.equal(await fs.readFile(path.join(dir, stale), 'utf8'), 'old');
  assert.equal(await fs.readFile(path.join(dir, 'private-plan.png'), 'utf8'), 'private');
});
test('reject symlinks and unknown Basis files without removing them', async t => {
  const dir = await fixture(t);
  await fs.symlink(name, path.join(dir, stale));
  await assert.rejects(verifyAssetOutput(dir, assets, { prune: true }), /Unexpected asset output type/);
  await fs.unlink(path.join(dir, stale));
  await fs.writeFile(path.join(dir, 'basis/extra.js'), 'extra');
  await assert.rejects(verifyAssetOutput(dir, assets, { prune: true }), /Unexpected Basis output/);
});
test('incomplete or misnamed catalogs fail before pruning', async t => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, stale), 'old');
  for (const bad of [{...assets.chair, state: 'fallback'}, {...assets.chair, sha256: 'b'.repeat(64)}, {...assets.chair, url: '/engine-assets/../chair.glb'}]) {
    await assert.rejects(verifyAssetOutput(dir, { chair: bad }, { prune: true }), /Unbundled|Invalid asset output name/);
  }
  await fs.unlink(path.join(dir, name));
  await assert.rejects(verifyAssetOutput(dir, assets, { prune: true }), /Missing asset output/);
  assert.equal(await fs.readFile(path.join(dir, stale), 'utf8'), 'old');
});
