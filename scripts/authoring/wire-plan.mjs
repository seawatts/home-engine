import { openImageCache } from './image-cache.mjs';
import { prepareImageRequest } from './image-wire.mjs';

const money = n => Number.isSafeInteger(n) && n >= 0;
const hash = /^[a-f0-9]{64}$/;

// Offline planning only. Exact v2 request identity includes ordered reference
// bytes and routing policy. A price reviewed for one job is not authorization
// for another job, even on the same model. No API calls or file writes.
export async function planWireBatch(inputs, {
  budgetMicros = 0, reviewedCeilings = {}, cacheRoot, checkoutRoot,
} = {}) {
  if (!money(budgetMicros)) throw Error('Invalid budget');
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 100) throw Error('Expected 1–100 image jobs');
  if (!reviewedCeilings || typeof reviewedCeilings !== 'object' || Array.isArray(reviewedCeilings)) throw Error('Invalid reviewed ceilings');
  for (const [key, price] of Object.entries(reviewedCeilings)) {
    if (!hash.test(key) || !money(price) || price === 0) throw Error('Invalid exact-job ceiling');
  }
  const cache = await openImageCache(cacheRoot, { checkoutRoot });
  const seen = new Set(), jobs = [];
  let reservedMicros = 0;
  for (const entry of inputs) {
    if (!entry || typeof entry !== 'object' || Object.keys(entry).some(k => !['input', 'references'].includes(k))) throw Error('Invalid job fields');
    const { key, body } = prepareImageRequest(entry.input, entry.references);
    if (seen.has(key)) continue;
    seen.add(key);
    const record = cache ? await cache.read(key) : null;
    if (record) {
      jobs.push({ key, model: body.model, status: 'cached', reserveMicros: 0 });
      continue;
    }
    if (!Object.hasOwn(reviewedCeilings, key)) throw Error('Missing reviewed ceiling for exact job');
    const reserveMicros = reviewedCeilings[key];
    reservedMicros += reserveMicros;
    if (!money(reservedMicros)) throw Error('Invalid total reservation');
    jobs.push({ key, model: body.model, status: 'planned', reserveMicros });
  }
  // Only this redacted shape leaves the planner, never prompt, reference bytes,
  // paths, cache contents or provider receipt IDs.
  return { budgetMicros, reservedMicros, withinBudget: reservedMicros <= budgetMicros, jobs };
}
