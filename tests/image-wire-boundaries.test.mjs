import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareImageRequest, submitImageFixture } from '../scripts/authoring/image-wire.mjs';

const input = { model: 'example/image', prompt: 'Fictional room' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=', 'base64');

test('sparse reference lists fail before transport or job identity creation', async () => {
  for (const references of [new Array(1), [png, , png]]) {
    assert.throws(() => prepareImageRequest(input, references), /Invalid reference list/);
    let calls = 0;
    await assert.rejects(submitImageFixture({ input, references, reservedMicros: 1,
      transport: async () => { calls++; } }), /Invalid reference list/);
    assert.equal(calls, 0);
  }
});

test('ambiguous transport errors are redacted and never retried', async () => {
  let calls = 0;
  const secret = 'fixture-secret-token';
  await assert.rejects(submitImageFixture({ input, reservedMicros: 1,
    transport: async () => { calls++; throw new Error(secret); } }), error => {
    assert.equal(error.message, 'Image transport failed; billing outcome unknown');
    assert.equal(error.cause, undefined);
    assert.doesNotMatch(error.stack, /fixture-secret-token/);
    return true;
  });
  assert.equal(calls, 1);
});
