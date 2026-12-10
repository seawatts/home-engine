import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { hash } from '../scripts/asset-utils.mjs';
import { readLockedAsset } from '../scripts/asset-source-cache.mjs';

const bytes = Buffer.from([255,216,...Array(20).fill(7),255,217]);
const entry = { source: 'https://dl.polyhaven.org/example.jpg', sha256: hash(bytes), bytes: bytes.length, kind: 'jpg' };
const fail = async () => { throw Error('offline'); };
async function fixture(t) {
  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'home-engine-cache-'));
  t.after(() => fs.rm(cacheDir, { recursive: true, force: true }));
  return { cacheDir, file: path.join(cacheDir, `${entry.sha256}.jpg`) };
}

test('cold source then verified offline cache hit; no second download', async t => {
  const { cacheDir } = await fixture(t);
  let calls = 0;
  const first = await readLockedAsset(entry, { cacheDir, download: async () => { calls++; return bytes; } });
  const second = await readLockedAsset(entry, { cacheDir, download: fail });
  assert.equal(calls, 1);
  assert.equal(first.cacheHit, false); assert.equal(second.cacheHit, true);
  assert.deepEqual(second.bytes, bytes);
});
test('same-size corrupt cache is not served and is atomically repaired', async t => {
  const { cacheDir, file } = await fixture(t);
  await fs.writeFile(file, Buffer.alloc(bytes.length));
  await assert.rejects(readLockedAsset(entry, { cacheDir, download: fail }), /offline/);
  const repaired = await readLockedAsset(entry, { cacheDir, download: async () => bytes });
  assert.equal(repaired.cacheHit, false);
  assert.deepEqual(await fs.readFile(file), bytes);
  assert.deepEqual(await fs.readdir(cacheDir), [path.basename(file)]);
});
test('bad downloads are never cached; changed lock cannot reuse old bytes', async t => {
  const { cacheDir, file } = await fixture(t);
  await assert.rejects(readLockedAsset(entry, { cacheDir, download: async () => Buffer.alloc(bytes.length) }), /Locked asset/);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  await readLockedAsset(entry, { cacheDir, download: async () => bytes });
  await assert.rejects(readLockedAsset({ ...entry, sha256: 'a'.repeat(64) }, { cacheDir, download: fail }), /offline/);
});
test('validate origin, key and byte format even when cached', async t => {
  const { cacheDir } = await fixture(t);
  await readLockedAsset(entry, { cacheDir, download: async () => bytes });
  await assert.rejects(readLockedAsset({ ...entry, source: 'https://example.com/x.jpg' }, { cacheDir, download: fail }), /Unapproved/);
  await assert.rejects(readLockedAsset({ ...entry, sha256: '../file' }, { cacheDir, download: fail }), /Invalid locked/);
  const invalid = Buffer.alloc(24);
  await assert.rejects(readLockedAsset({ ...entry, sha256: hash(invalid) }, { cacheDir, download: async () => invalid }), /Invalid JPEG/);
});
test('concurrent verified downloads leave a single complete cache entry', async t => {
  const { cacheDir, file } = await fixture(t);
  await Promise.all(Array.from({ length: 8 }, () => readLockedAsset(entry, { cacheDir, download: async () => bytes })));
  assert.deepEqual(await fs.readFile(file), bytes);
  assert.deepEqual(await fs.readdir(cacheDir), [path.basename(file)]);
});
