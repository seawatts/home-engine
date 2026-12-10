import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateKeyPreflight, readKeyPreflight } from '../scripts/authoring/key-preflight.mjs';

const opts = { authorizedCapMicros: 250000, reserveMicros: 100000 };
const fixture = changes => ({ data: { is_management_key: false, is_provisioning_key: false,
  limit_reset: null, include_byok_in_limit: true, limit: 0.25, limit_remaining: 0.20,
  usage: 0.05, label: 'must-not-leak', ...changes } });

test('non-resetting capped key returns only conservative numeric headroom', () => {
  assert.deepEqual(validateKeyPreflight(fixture(), opts), {
    limitMicros: 250000, availableMicros: 200000, reserveMicros: 100000,
  });
});

test('zero authorization rejects before any metadata fetch', async () => {
  let calls = 0;
  await assert.rejects(readKeyPreflight({ apiKey: 'mock-key', fetchImpl: async () => { calls++; } }), /authorization/);
  assert.equal(calls, 0);
});

test('rejects uncapped, resetting, management and BYOK-excluding keys', () => {
  for (const changes of [{ limit: null }, { limit_reset: 'daily' }, { limit_reset: undefined },
    { include_byok_in_limit: false }, { include_byok_in_limit: undefined },
    { is_management_key: true }, { is_management_key: undefined }, { is_provisioning_key: true }]) {
    assert.throws(() => validateKeyPreflight(fixture(changes), opts));
  }
});

test('rejects excess configured limit, unknown balances and insufficient headroom', () => {
  for (const changes of [{ limit: 2 }, { limit_remaining: null }, { usage: undefined },
    { usage: -1 }, { limit_remaining: '0.2' }, { limit_remaining: 0.09 },
    { usage: 0.16 }, { limit_remaining: 0.26 }]) {
    assert.throws(() => validateKeyPreflight(fixture(changes), opts));
  }
});

test('fractional microdollar credit is rounded down', () => {
  assert.throws(() => validateKeyPreflight(fixture({ limit_remaining: 0.0999999 }), opts), /budget/);
  assert.throws(() => validateKeyPreflight(fixture({ limit: 0.2500001 }), opts), /budget/);
});

test('metadata uses fixed GET origin, refuses redirects and returns no secrets', async () => {
  let calls = 0;
  const result = await readKeyPreflight({ ...opts, apiKey: 'mock-key', fetchImpl: async (url, init) => {
    calls++;
    assert.equal(url, 'https://openrouter.ai/api/v1/key');
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer mock-key');
    return { ok: true, json: async () => fixture() };
  } });
  assert.equal(calls, 1);
  assert.equal(result.availableMicros, 200000);
  assert.doesNotMatch(JSON.stringify(result), /mock-key|must-not-leak/);
});

test('network or parse failures never expose raw provider errors', async () => {
  for (const fetchImpl of [
    async () => { throw new Error('mock-key'); },
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => { throw new Error('mock-key'); } }),
  ]) {
    await assert.rejects(readKeyPreflight({ ...opts, apiKey: 'mock-key', fetchImpl }), {
      message: 'OpenRouter key metadata unavailable',
    });
  }
});
