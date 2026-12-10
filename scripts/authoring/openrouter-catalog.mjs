const root = 'https://openrouter.ai/api/v1';
const slug = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;

function modelId(id) {
  if (typeof id !== 'string' || !slug.test(id)) throw new Error('Expected exact model ID');
  return id;
}

export function summarizeImageModels(payload) {
  if (!Array.isArray(payload?.data)) throw new Error('Invalid image catalog');
  return payload.data.flatMap(model => {
    if (!model?.architecture?.input_modalities?.includes('text') ||
        !model?.architecture?.output_modalities?.includes('image')) return [];
    const id = modelId(model.id);
    const params = model.supported_parameters ?? {};
    return [{ id, referenceImages: Object.hasOwn(params, 'input_references'),
      resolutions: Array.isArray(params.resolution?.values) ? params.resolution.values : [],
      aspectRatios: Array.isArray(params.aspect_ratio?.values) ? params.aspect_ratio.values : [] }];
  });
}

// Only a single unqualified flat output-image line is eligible for an estimate.
// Tiered, token, megapixel or mixed billing stays manual; do not guess.
export function flatImageEstimate(payload, id) {
  if (payload?.id !== modelId(id) || !Array.isArray(payload.endpoints) || !payload.endpoints.length) {
    throw new Error('Invalid model endpoint response');
  }
  const estimates = payload.endpoints.map(endpoint => {
    const pricing = endpoint?.pricing;
    if (!Array.isArray(pricing) || pricing.length !== 1) return null;
    const line = pricing[0];
    if (!line || Object.keys(line).some(k => !['billable','unit','cost_usd'].includes(k)) ||
        line.billable !== 'output_image' || line.unit !== 'image' ||
        typeof line.cost_usd !== 'number' || !Number.isFinite(line.cost_usd) || line.cost_usd <= 0) return null;
    const micros = Math.ceil(line.cost_usd * 1e6);
    return Number.isSafeInteger(micros) && micros > 0 ? micros : null;
  });
  return { model: id, endpoints: estimates.length,
    flatEstimateMicros: estimates.some(x => x === null) ? null : Math.max(...estimates),
    authorization: false };
}

// Metadata only: fixed origin, no redirects, no POST and no credentials in output.
export async function readImageMetadata({ model, apiKey, fetchImpl = globalThis.fetch } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new Error('Missing OpenRouter key');
  const path = model === undefined ? '/images/models' : '/images/models/' + modelId(model) + '/endpoints';
  const response = await fetchImpl(root + path, {
    method: 'GET', redirect: 'error',
    headers: { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('OpenRouter metadata unavailable');
  const payload = await response.json();
  return model === undefined ? summarizeImageModels(payload) : flatImageEstimate(payload, model);
}
