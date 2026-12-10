const endpoint = 'https://openrouter.ai/api/v1/key';
const positiveMicros = n => Number.isSafeInteger(n) && n > 0;

// Round obligations up and available credit down. Sub-microdollar values
// never increase the amount we consider available.
function dollarsToMicros(value, round) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Unknown key credit metadata');
  const amount = round(value * 1e6);
  if (!Number.isSafeInteger(amount)) throw new Error('Unknown key credit metadata');
  return amount;
}

// This is a necessary check, not permission to generate. The operator must
// independently confirm the key is dedicated to this workload. Metadata can
// race other requests and does not establish provider billing guarantees.
export function validateKeyPreflight(payload, { authorizedCapMicros = 0, reserveMicros = 0 } = {}) {
  if (!positiveMicros(authorizedCapMicros) || !positiveMicros(reserveMicros) || reserveMicros > authorizedCapMicros) {
    throw new Error('Explicit positive authorization and reservation required');
  }
  const data = payload?.data;
  if (!data || data.is_management_key !== false || data.is_provisioning_key === true ||
      data.limit_reset !== null || data.include_byok_in_limit !== true) {
    throw new Error('Expected a non-resetting capped inference key including BYOK usage');
  }
  const limit = dollarsToMicros(data.limit, Math.ceil);
  const remaining = dollarsToMicros(data.limit_remaining, Math.floor);
  const usage = dollarsToMicros(data.usage, Math.ceil);
  // Do not trust an inconsistent remaining balance. Usage and remaining are
  // rounded independently, so the lower of both headroom estimates wins.
  const available = Math.min(remaining, dollarsToMicros(data.limit, Math.floor) - usage);
  if (limit === 0 || limit > authorizedCapMicros || remaining > limit ||
      usage > limit || available < reserveMicros) {
    throw new Error('Key limit or available credit incompatible with authorized budget');
  }
  return { limitMicros: limit, availableMicros: available, reserveMicros };
}

// Read-only metadata; never create/update keys, reserve funds, or generate.
// Pass the same key used for any future request; do not log provider payloads.
export async function readKeyPreflight({ apiKey, authorizedCapMicros = 0, reserveMicros = 0, fetchImpl = globalThis.fetch } = {}) {
  if (!positiveMicros(authorizedCapMicros) || !positiveMicros(reserveMicros) || reserveMicros > authorizedCapMicros) {
    throw new Error('Explicit positive authorization and reservation required');
  }
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new Error('Missing OpenRouter key');
  let payload;
  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Request failed');
    payload = await response.json();
  } catch {
    throw new Error('OpenRouter key metadata unavailable');
  }
  return validateKeyPreflight(payload, { authorizedCapMicros, reserveMicros });
}
