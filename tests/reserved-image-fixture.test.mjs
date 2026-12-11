import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareImageRequest } from '../scripts/authoring/image-wire.mjs';
import { openReservationJournal } from '../scripts/authoring/reservation-journal.mjs';
import { submitReservedImageFixture } from '../scripts/authoring/reserved-image-fixture.mjs';

const input = { model: 'example/image', prompt: 'Fictional room' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=', 'base64');
const payload = { data: [{ b64_json: png.toString('base64') }], usage: { cost: 0.008 } };
const key = prepareImageRequest(input, [png]).key;
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'he-reserved-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkoutRoot = join(root, 'checkout'), journalRoot = join(root, 'journal');
  await mkdir(checkoutRoot); await mkdir(journalRoot, { mode: 0o700 });
  const journal = await openReservationJournal(journalRoot, { checkoutRoot });
  await journal.reserveBatch({ budgetMicros: 7000, jobs: [{ key, status: 'planned', reserveMicros: 7000 }] });
  return { input, references: [Buffer.from(png)], checkoutRoot, journalRoot };
}

test('claim is durable before transport and journal amount controls overrun result', async t => {
  const options = await fixture(t);
  const result = await submitReservedImageFixture({ ...options, transport: async body => {
    const claim = JSON.parse(await readFile(join(options.journalRoot, key + '.claim.json'), 'utf8'));
    assert.deepEqual(claim, { version: 1, key, reserveMicros: 7000 });
    assert.deepEqual(body, prepareImageRequest(input, [png]).body);
    return { payload, providerRequestId: 'fixture-1' };
  } });
  assert.equal(result.key, key);
  assert.equal(result.costMicros, 8000);
  assert.equal(result.withinReservation, false);
});

test('changed prompt or references cannot spend a different reservation', async t => {
  const options = await fixture(t);
  let calls = 0;
  const transport = async () => { calls++; return { payload }; };
  await assert.rejects(submitReservedImageFixture({ ...options, input: { ...input, prompt: 'Different room' }, transport }), /no durable reservation/);
  await assert.rejects(submitReservedImageFixture({ ...options, references: [], transport }), /no durable reservation/);
  assert.equal(calls, 0);
  await submitReservedImageFixture({ ...options, transport });
  assert.equal(calls, 1);
});

test('concurrent fixture submissions invoke transport only once', async t => {
  const options = await fixture(t);
  let calls = 0;
  const transport = async () => { calls++; return { payload }; };
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => submitReservedImageFixture({ ...options, transport })));
  assert.equal(calls, 1);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(results.filter(r => r.status === 'rejected').every(r => r.reason.code === 'EEXIST'));
});

test('unknown transport or malformed receipt consumes reservation without retry', async t => {
  for (const transport of [async () => { throw Error('secret'); }, async () => ({ payload: {} })]) {
    const options = await fixture(t);
    let calls = 0;
    await assert.rejects(submitReservedImageFixture({ ...options, transport: async () => { calls++; return transport(); } }), /billing outcome unknown/);
    await assert.rejects(submitReservedImageFixture({ ...options, transport: async () => { calls++; } }), { code: 'EEXIST' });
    assert.equal(calls, 1);
  }
});

test('missing injected transport never consumes a reservation', async t => {
  const options = await fixture(t);
  await assert.rejects(submitReservedImageFixture(options), /Explicit fixture transport/);
  await submitReservedImageFixture({ ...options, transport: async () => ({ payload }) });
});
