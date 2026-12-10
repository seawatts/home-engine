import { readFile } from 'node:fs/promises';
import { planImageBatch, summarizePlan } from './authoring/image-plan.mjs';

// Offline only. No fetch, no credentials, no writes and no provider charges.
// Prices are manually reviewed upper-bound estimates in integer microdollars.
try {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/plan-images.mjs <local-plan.json>');
  const input = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const plan = planImageBatch(input.jobs, {
    budgetMicros: input.budgetMicros,
    reviewedPrices: input.reviewedPrices,
    // Never trust caller-provided cache hits; persistent cache verification is separate work.
  });
  console.log(JSON.stringify(summarizePlan(plan), null, 2));
  if (!plan.withinBudget) process.exitCode = 2;
} catch {
  // Do not log untrusted input, source paths or parser diagnostics with secrets.
  console.error('Invalid or unreadable authoring plan; check job fields and reviewed pricing.');
  process.exitCode = 1;
}
