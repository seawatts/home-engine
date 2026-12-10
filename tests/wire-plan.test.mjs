import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openImageCache } from '../scripts/authoring/image-cache.mjs';
import { imageJob } from '../scripts/authoring/image-plan.mjs';
import { prepareImageRequest } from '../scripts/authoring/image-wire.mjs';
import { planWireBatch } from '../scripts/authoring/wire-plan.mjs';

const input = { model:'example/image', prompt:'fictional-private-prompt' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
const job = { input, references:[png] };
const key = prepareImageRequest(input,[png]).key;
const textKey = prepareImageRequest(input).key;
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'home-engine-wire-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const checkoutRoot = join(root,'checkout'), cacheRoot = join(root,'cache');
  await mkdir(checkoutRoot);
  await mkdir(cacheRoot,{mode:0o700});
  return {checkoutRoot,cacheRoot};
}
test('deduplicates exact requests and defaults to zero authorization',async t=>{
  const opts = await fixture(t);
  const result = await planWireBatch([job,job],{...opts,reviewedCeilings:{[key]:10000}});
  assert.deepEqual(result,{budgetMicros:0,reservedMicros:10000,withinBudget:false,
    jobs:[{key,model:input.model,status:'planned',reserveMicros:10000}]});
  assert.doesNotMatch(JSON.stringify(result),/fictional-private-prompt|data:image|iVBOR/);
});
test('different reference sets require independently reviewed ceilings',async t=>{
  const opts = await fixture(t);
  await assert.rejects(planWireBatch([job,{input}],{...opts,reviewedCeilings:{[key]:10000}}),/Missing reviewed ceiling/);
  const result = await planWireBatch([job,{input}],{...opts,budgetMicros:15000,reviewedCeilings:{[key]:10000,[textKey]:5000}});
  assert.equal(result.reservedMicros,15000);
  assert.equal(result.withinBudget,true);
});
test('verified v2 cache hit needs no price or budget; v1 hit does not alias',async t=>{
  const opts = await fixture(t);
  const cache = await openImageCache(opts.cacheRoot,opts);
  await cache.store(imageJob(input).key,png,{requestId:'fixture-old',costMicros:10000});
  await assert.rejects(planWireBatch([{input}],opts),/Missing reviewed ceiling/);
  await cache.store(key,png,{requestId:'fixture-new',costMicros:10000});
  const result = await planWireBatch([job],opts);
  assert.equal(result.withinBudget,true);
  assert.equal(result.reservedMicros,0);
  assert.equal(result.jobs[0].status,'cached');
  assert.doesNotMatch(JSON.stringify(result),/fixture-new/);
});
test('missing directory is a miss; corrupt records fail closed',async t=>{
  const opts = await fixture(t);
  const result = await planWireBatch([job],{...opts,cacheRoot:join(opts.cacheRoot,'missing'),reviewedCeilings:{[key]:1}});
  assert.equal(result.jobs[0].status,'planned');
  await writeFile(join(opts.cacheRoot,key+'.json'),'{}',{mode:0o600});
  await assert.rejects(planWireBatch([job],{...opts,reviewedCeilings:{[key]:1}}),/Invalid cached image record/);
});
test('rejects fake cache claims, invalid ceilings and integer overflow',async t=>{
  const opts = await fixture(t);
  await assert.rejects(planWireBatch([{...job,cached:true}],opts),/Invalid job fields/);
  for(const price of [0,-1,0.5,'10000']) await assert.rejects(planWireBatch([job],{...opts,reviewedCeilings:{[key]:price}}),/Invalid exact-job ceiling/);
  await assert.rejects(planWireBatch([job,{input}],{...opts,reviewedCeilings:{[key]:Number.MAX_SAFE_INTEGER,[textKey]:1}}),/Invalid total reservation/);
});
