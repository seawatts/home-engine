import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReservationJournal } from '../scripts/authoring/reservation-journal.mjs';

const a = 'a'.repeat(64), b = 'b'.repeat(64);
const job = (key, reserveMicros) => ({ key, status: 'planned', reserveMicros });
const plan = { budgetMicros: 10, jobs: [job(a, 4), job(b, 6)] };
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'he-reservation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkoutRoot = join(root, 'checkout'), dir = join(root, 'journal');
  await mkdir(checkoutRoot); await mkdir(dir, { mode: 0o700 });
  return { root, checkoutRoot, dir, journal: await openReservationJournal(dir, { checkoutRoot }) };
}

test('persisted reservations survive reopen and never permit duplicate claims', async t => {
  const { journal, checkoutRoot, dir } = await fixture(t);
  await journal.reserveBatch(plan);
  assert.deepEqual(await journal.claimJob(a), { key: a, reserveMicros: 4 });
  const reopened = await openReservationJournal(dir, { checkoutRoot });
  await assert.rejects(reopened.claimJob(a), { code: 'EEXIST' });
  await assert.rejects(reopened.reserveBatch({ ...plan, budgetMicros: 100 }), { code: 'EEXIST' });
  assert.deepEqual(await reopened.claimJob(b), { key: b, reserveMicros: 6 });
  assert.equal((await stat(join(dir, 'batch.json'))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, a + '.claim.json'))).mode & 0o777, 0o600);
});

test('zero, excess, duplicate, cached-only and overflowing reservations fail closed', async t => {
  const { journal } = await fixture(t);
  for (const bad of [{ ...plan, budgetMicros: 0 }, { ...plan, budgetMicros: 9 },
    { ...plan, jobs: [job(a, 4), job(a, 4)] }, { ...plan, jobs: [{ key: a, status: 'cached', reserveMicros: 0 }] },
    { budgetMicros: Number.MAX_SAFE_INTEGER, jobs: [job(a, Number.MAX_SAFE_INTEGER), job(b, 1)] }]) {
    await assert.rejects(journal.reserveBatch(bad));
  }
  await assert.rejects(journal.claimJob(a), { code: 'ENOENT' });
  await journal.reserveBatch(plan);
});

test('concurrent attempts cannot consume the same reservation twice', async t => {
  const { journal, checkoutRoot, dir } = await fixture(t);
  const other = await openReservationJournal(dir, { checkoutRoot });
  const batches = await Promise.allSettled([journal.reserveBatch(plan), other.reserveBatch(plan)]);
  assert.equal(batches.filter(r => r.status === 'fulfilled').length, 1);
  const claims = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => (i % 2 ? journal : other).claimJob(a)));
  assert.equal(claims.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(claims.filter(r => r.status === 'rejected').every(r => r.reason.code === 'EEXIST'));
});

test('partial claim is never retried; unknown and cached jobs cannot be claimed', async t => {
  const { journal, dir } = await fixture(t);
  await journal.reserveBatch({ budgetMicros: 4, jobs: [job(a, 4), { key: b, status: 'cached', reserveMicros: 0 }] });
  await writeFile(join(dir, a + '.claim.json'), '', { mode: 0o600 });
  await assert.rejects(journal.claimJob(a), { code: 'EEXIST' });
  await assert.rejects(journal.claimJob(b), /no durable reservation/);
  assert.equal(await readFile(join(dir, a + '.claim.json'), 'utf8'), '');
});

test('invalid journal, checkout location and symlink paths are rejected', async t => {
  const { journal, dir, root, checkoutRoot } = await fixture(t);
  const internal = join(checkoutRoot, 'journal'); await mkdir(internal, { mode: 0o700 });
  await assert.rejects(openReservationJournal(internal, { checkoutRoot }), /outside checkout/);
  const alias = join(root, 'alias'); await symlink(dir, alias);
  await assert.rejects(openReservationJournal(alias, { checkoutRoot }), /private journal/);
  await writeFile(join(dir, 'batch.json'), '{', { mode: 0o600 });
  await assert.rejects(journal.claimJob(a));
  await assert.rejects(journal.reserveBatch(plan), { code: 'EEXIST' });
});
