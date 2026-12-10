import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readFile, writeFile, symlink, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openImageCache, verifiedCacheKeys } from '../scripts/authoring/image-cache.mjs';
import { imageJob, planImageBatch } from '../scripts/authoring/image-plan.mjs';

const job = { model: 'example/image-model', prompt: 'Fictional room' };
const key = imageJob(job).key;
// Real 1x1 PNG fixture, not private source imagery.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=', 'base64');
const metadata = { requestId: 'test-request-1', costMicros: 10000 };

async function setup(t) {
  const parent = await mkdtemp(join(tmpdir(), 'home-engine-cache-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const repo = join(parent, 'repo'), root = join(parent, 'cache');
  await mkdir(repo, { mode: 0o700 });
  await mkdir(root, { mode: 0o700 });
  const cache = await openImageCache(root, { checkoutRoot: repo });
  return { parent, repo, root, cache };
}

test('persisted image is reused across cache instances at zero new planned cost', async t => {
  const { repo, root, cache } = await setup(t);
  assert.equal(await cache.read(key), null);
  await cache.store(key, png, metadata);
  const reopened = await openImageCache(root, { checkoutRoot: repo });
  const result = await reopened.read(key);
  assert.deepEqual(result.bytes, png);
  assert.equal(result.requestId, metadata.requestId);
  assert.equal(result.costMicros, metadata.costMicros);
  const cachedKeys = await verifiedCacheKeys(reopened, [job, job]);
  assert.deepEqual(cachedKeys, [key]);
  assert.equal(planImageBatch([job], { cachedKeys }).reservedMicros, 0);
});

test('missing cache directory is a read-only miss', async t => {
  const { parent, repo } = await setup(t);
  assert.equal(await openImageCache(join(parent, 'missing'), { checkoutRoot: repo }), null);
  assert.deepEqual(await verifiedCacheKeys(null, [job]), []);
});

test('corrupt cache fails closed instead of silently scheduling another purchase', async t => {
  const { root, cache } = await setup(t);
  await cache.store(key, png, metadata);
  const path = join(root, key + '.json');
  const record = JSON.parse(await readFile(path, 'utf8'));
  record.sha256 = '0'.repeat(64);
  await writeFile(path, JSON.stringify(record));
  await assert.rejects(verifiedCacheKeys(cache, [job]), /integrity/);
  await assert.rejects(cache.store(key, png, metadata), /integrity/);
});

test('rejects cache paths within the checkout and symlinked roots', async t => {
  const { parent, repo, root, cache } = await setup(t);
  await assert.rejects(openImageCache(join(repo, 'public'), { checkoutRoot: repo }), /outside/);
  const alias = join(parent, 'alias');
  await symlink(root, alias);
  await assert.rejects(openImageCache(alias, { checkoutRoot: repo }), /private directory/);
  await assert.rejects(cache.read('../secret'), /Invalid image cache key/);
});

test('rejects public permissions and symlinked records', async t => {
  const { root, repo, cache } = await setup(t);
  await chmod(root, 0o755);
  await assert.rejects(openImageCache(root, { checkoutRoot: repo }), /private directory/);
  await chmod(root, 0o700);
  await symlink(join(root, 'missing'), join(root, key + '.json'));
  await assert.rejects(cache.read(key));
});

test('concurrent identical records are safe; conflicting records never overwrite', async t => {
  const { cache } = await setup(t);
  await Promise.all([cache.store(key, png, metadata), cache.store(key, png, metadata)]);
  await assert.rejects(cache.store(key, png, { ...metadata, requestId: 'other-request' }), /Conflicting/);
  assert.equal((await cache.read(key)).requestId, metadata.requestId);
});

test('unsupported images and invalid usage metadata cannot be cached', async t => {
  const { cache } = await setup(t);
  await assert.rejects(cache.store(key, Buffer.from('not an image'), metadata), /format/);
  await assert.rejects(cache.store(key, png, { ...metadata, costMicros: -1 }), /cost/);
  assert.equal(await cache.read(key), null);
});
