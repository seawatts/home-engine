import { createHash } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest('hex');
const integer = (value, name) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${name}: expected nonnegative integer microdollars`);
  return value;
};
const add = (a, b) => integer(a + b, 'total');
const modelPattern = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;

// Version the request format to avoid reuse across incompatible API changes.
// First slice intentionally supports only text-to-image, one output, inline bytes.
export function imageJob(input) {
  if (!input || typeof input.model !== 'string' || !modelPattern.test(input.model)) {
    throw new Error('An exact OpenRouter image model ID is required');
  }
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 12000) {
    throw new Error('Expected a nonempty prompt of at most 12000 characters');
  }
  if (Object.keys(input).some(k => !['model', 'prompt'].includes(k))) {
    throw new Error('Unsupported image request parameter');
  }
  const request = { model: input.model, prompt: input.prompt };
  const key = hash(JSON.stringify({ version: 1, endpoint: 'https://openrouter.ai/api/v1/images', request }));
  return { key, request };
}

export function planImageBatch(inputs, { budgetMicros = 0, reviewedPrices = {}, cachedKeys = [] } = {}) {
  integer(budgetMicros, 'budget');
  if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > 100) {
    throw new Error('Expected 1–100 image jobs');
  }
  const seen = new Set(), cached = new Set(cachedKeys), jobs = [];
  let reservedMicros = 0;
  for (const input of inputs) {
    const job = imageJob(input);
    if (seen.has(job.key)) continue;
    seen.add(job.key);
    if (cached.has(job.key)) {
      jobs.push({ ...job, status: 'cached', reserveMicros: 0 });
      continue;
    }
    // An operator-reviewed ceiling is a planning assumption, not an API billing guarantee.
    if (!Object.hasOwn(reviewedPrices, job.request.model)) {
      throw new Error('Missing reviewed price for requested model');
    }
    const reserveMicros = integer(reviewedPrices[job.request.model], 'reviewed price');
    if (reserveMicros === 0) throw new Error('Zero-price hosted image requests are not supported');
    reservedMicros = add(reservedMicros, reserveMicros);
    jobs.push({ ...job, status: 'planned', reserveMicros });
  }
  return { jobs, budgetMicros, reservedMicros, withinBudget: reservedMicros <= budgetMicros };
}

// Only consume cached bytes after validating their content hash.
// The cache reader will supply these verified keys to the planner in a later slice.
export function verifyCachedImage(bytes, expectedSha256) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) return false;
  return typeof expectedSha256 === 'string' && /^[a-f0-9]{64}$/.test(expectedSha256)
    && hash(bytes) === expectedSha256;
}

// A dry-run summary never exposes prompts, images, API keys or source paths.
export function summarizePlan(plan) {
  return {
    budgetMicros: plan.budgetMicros,
    reservedMicros: plan.reservedMicros,
    withinBudget: plan.withinBudget,
    jobs: plan.jobs.map(({ key, request, status, reserveMicros }) => ({
      key, model: request.model, status, reserveMicros,
    })),
  };
}
