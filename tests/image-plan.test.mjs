import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { imageJob, planImageBatch, summarizePlan, verifyCachedImage } from '../scripts/authoring/image-plan.mjs';

const model = 'example/image-model';
const job = { model, prompt: 'Fictional room, natural daylight' };
const reviewedPrices = { [model]: 10000 };

test('stable keys include exact model and prompt and reject unsupported parameters', () => {
  assert.equal(imageJob(job).key, imageJob({ ...job }).key);
  assert.notEqual(imageJob(job).key, imageJob({ ...job, prompt: 'Other room' }).key);
  assert.notEqual(imageJob(job).key, imageJob({ ...job, model: 'example/other' }).key);
  assert.throws(() => imageJob({ ...job, count: 10 }), /Unsupported/);
  assert.throws(() => imageJob({ ...job, model: 'auto' }), /exact/);
});

test('default zero budget blocks all uncached hosted jobs', () => {
  const plan = planImageBatch([job], { reviewedPrices });
  assert.equal(plan.withinBudget, false);
  assert.equal(plan.reservedMicros, 10000);
});

test('deduplication and integer budget accounting', () => {
  const second = { ...job, prompt: 'Second viewpoint' };
  const plan = planImageBatch([job, job, second], { reviewedPrices, budgetMicros: 20000 });
  assert.equal(plan.jobs.length, 2);
  assert.equal(plan.reservedMicros, 20000);
  assert.equal(plan.withinBudget, true);
  assert.equal(planImageBatch([job, second], { reviewedPrices, budgetMicros: 19999 }).withinBudget, false);
});

test('unknown, fractional and zero price estimates fail closed', () => {
  assert.throws(() => planImageBatch([job]), /Missing reviewed price/);
  for (const price of [-1, 0, 0.5, NaN, Infinity]) {
    assert.throws(() => planImageBatch([job], { reviewedPrices: { [model]: price } }));
  }
  assert.throws(() => planImageBatch([job], { reviewedPrices, budgetMicros: -1 }));
});

test('cache keys are uncharged and content hashes detect corruption', () => {
  const bytes = Buffer.from('fixture');
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(verifyCachedImage(bytes, digest), true);
  assert.equal(verifyCachedImage(Buffer.from('corrupt'), digest), false);
  assert.equal(verifyCachedImage(new Uint8Array(), digest), false);
  const plan = planImageBatch([job], { cachedKeys: [imageJob(job).key] });
  assert.equal(plan.withinBudget, true);
  assert.equal(plan.reservedMicros, 0);
  assert.equal(plan.jobs[0].status, 'cached');
});

test('summary never emits prompt or raw request', () => {
  const summary = summarizePlan(planImageBatch([job], { reviewedPrices }));
  assert.ok(!JSON.stringify(summary).includes(job.prompt));
  assert.equal(summary.jobs[0].model, model);
  assert.equal(summary.jobs[0].status, 'planned');
});
