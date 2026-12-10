import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { flatImageEstimate, readImageMetadata, summarizeImageModels } from '../scripts/authoring/openrouter-catalog.mjs';
import { reserveBatch, persistReservation } from '../scripts/authoring/spending-ledger.mjs';

const id = 'example/image';
const line = { billable: 'output_image', unit: 'image', cost_usd: 0.008 };
const endpoint = pricing => ({ pricing });

test('flat estimate uses highest eligible provider price, never authorization', () => {
  const estimate = flatImageEstimate({ id, endpoints: [endpoint([line]), endpoint([{ ...line, cost_usd: 0.018 }])] }, id);
  assert.deepEqual(estimate, { model: id, endpoints: 2, flatEstimateMicros: 18000, authorization: false });
});
test('unknown pricing, token costs and tiers remain unpriced', () => {
  for (const bad of [[], [{ ...line, unit: 'token' }], [{ ...line, tier: '1K' }], [line, line], [{ ...line, cost_usd: 0 }]]) {
    assert.equal(flatImageEstimate({ id, endpoints: [endpoint([line]), endpoint(bad)] }, id).flatEstimateMicros, null);
  }
  assert.throws(() => flatImageEstimate({ id: 'other/model', endpoints: [endpoint([line])] }, id));
});
test('image catalog exposes supported input references without guessing', () => {
  const data = [{ id, architecture: { input_modalities: ['text','image'], output_modalities: ['image'] }, supported_parameters: { input_references: { max: 4 } } }];
  assert.equal(summarizeImageModels({ data })[0].referenceImages, true);
});
test('metadata request uses fixed GET and no redirects; invalid slugs never call fetch', async () => {
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    assert.equal(url, 'https://openrouter.ai/api/v1/images/models/example/image/endpoints');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    return { ok: true, json: async () => ({ id, endpoints: [endpoint([line])] }) };
  };
  await readImageMetadata({ model: id, apiKey: 'fixture', fetchImpl });
  await assert.rejects(readImageMetadata({ model: '../x', apiKey: 'fixture', fetchImpl }));
  assert.equal(calls, 1);
});
const a = { key: 'a'.repeat(64), reserveMicros: 8000 }, b = { key: 'b'.repeat(64), reserveMicros: 9000 };
test('reservation accounting rejects zero budget, duplicates and cumulative overrun', () => {
  assert.throws(() => reserveBatch([], [a], 0));
  assert.throws(() => reserveBatch([a], [a], 20000), /already reserved/);
  assert.throws(() => reserveBatch([a], [b], 16000), /cap exceeded/);
  assert.deepEqual(reserveBatch([a], [b], 17000), [a,b]);
});
async function setup(t) {
  const parent = await mkdtemp(join(tmpdir(), 'home-engine-ledger-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, 'ledger'), checkoutRoot = join(parent, 'repo');
  await mkdir(root, { mode: 0o700 }); await mkdir(checkoutRoot);
  return { root, checkoutRoot };
}
test('durable reservation survives restart and blocks repeat purchases', async t => {
  const options = await setup(t);
  assert.equal((await persistReservation([a], 17000, options)).reservedMicros, 8000);
  await assert.rejects(persistReservation([a], 17000, options), /already reserved/);
  assert.equal((await persistReservation([b], 17000, options)).reservedMicros, 17000);
});
test('stale lock and corrupted ledger fail closed', async t => {
  const options = await setup(t);
  const lock = join(options.root, 'spending.lock');
  await mkdir(lock);
  await assert.rejects(persistReservation([a], 17000, options), { code: 'EEXIST' });
  await rm(lock, { recursive: true });
  await writeFile(join(options.root, 'spending-v1.json'), 'broken', { mode: 0o600 });
  await assert.rejects(persistReservation([a], 17000, options));
});
