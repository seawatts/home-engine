import { readFile } from 'node:fs/promises';
import { planImageBatch, summarizePlan } from './authoring/image-plan.mjs';
import { openImageCache, verifiedCacheKeys } from './authoring/image-cache.mjs';

// Offline only. No fetch, no credentials, no writes and no provider charges.
// Prices are manually reviewed upper-bound estimates in integer microdollars.
try {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/plan-images.mjs <local-plan.json>');
  const input = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const cache = await openImageCache();
  const cachedKeys = await verifiedCacheKeys(cache, input.jobs);
  const plan = planImageBatch(input.jobs, {
    budgetMicros: input.budgetMicros,
    reviewedPrices: input.reviewedPrices,
    cachedKeys, // Only verified local records; never caller-provided hit claims.
  });
  console.log(JSON.stringify(summarizePlan(plan), null, 2));
  if (!plan.withinBudget) process.exitCode = 2;
} catch {
  // Do not log untrusted input, source paths or parser diagnostics with secrets.
  console.error('Invalid authoring plan or cache; check job fields, reviewed pricing and private cache integrity.');
  process.exitCode = 1;
}
