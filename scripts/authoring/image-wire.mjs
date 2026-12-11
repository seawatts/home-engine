import { createHash } from 'node:crypto';
import { imageJob } from './image-plan.mjs';

const maxBytes = 16 * 1024 * 1024;
const maxReferences = 4;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Screen bytes, not filenames or externally supplied URLs. Full decoding is a
// separate local reconstruction check.
export function rasterType(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > maxBytes) throw Error('Invalid raster size');
  const b = Buffer.from(bytes);
  if (b.length >= 24 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'image/png';
  if (b.length >= 4 && b[0]===255 && b[1]===216 && b[2]===255 && b.at(-2)===255 && b.at(-1)===217) return 'image/jpeg';
  if (b.length >= 16 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP') return 'image/webp';
  throw Error('Unsupported raster format');
}

// Include ordered reference digests and routing settings in the identity. Do not
// use legacy text-only cache keys for a new wire format or edited request.
export function prepareImageRequest(input, references = []) {
  const { request } = imageJob(input);
  if (!Array.isArray(references) || references.length > maxReferences) throw Error('Too many references');
  for (let i = 0; i < references.length; i++) {
    if (!Object.hasOwn(references, i)) throw Error('Invalid reference list');
  }
  let total = 0;
  const items = references.map(bytes => {
    const mime = rasterType(bytes);
    const b = Buffer.from(bytes);
    total += b.length;
    if (total > maxBytes) throw Error('Reference batch too large');
    return { mime, sha256: hash(b), dataUrl: 'data:' + mime + ';base64,' + b.toString('base64') };
  });
  const body = { ...request, provider: { allow_fallbacks: false, zdr: true, data_collection: 'deny' },
    ...(items.length ? { input_references: items.map(item => ({type:'image_url',image_url:{url:item.dataUrl}})) } : {}) };
  const key = hash(JSON.stringify({ version:2, endpoint:'https://openrouter.ai/api/v1/images', request,
    provider:body.provider, references:items.map(({mime,sha256})=>({mime,sha256})) }));
  return { key, body };
}

// Image API returns inline bytes and optional usage. Missing usage is ambiguous,
// never zero. Receipt ID availability is not guaranteed by the public examples.
export function parseImageResponse(payload, { reservedMicros, providerRequestId = null } = {}) {
  if (!Number.isSafeInteger(reservedMicros) || reservedMicros <= 0) throw Error('Positive reservation required');
  if (!Array.isArray(payload?.data) || payload.data.length !== 1) throw Error('Expected exactly one image');
  const item = payload.data[0], encoded = item?.b64_json;
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > Math.ceil(maxBytes/3)*4) throw Error('Missing or oversized inline image');
  const bytes = Buffer.from(encoded,'base64');
  if (bytes.toString('base64') !== encoded) throw Error('Invalid inline base64');
  const mediaType = rasterType(bytes);
  if (item.media_type !== undefined && item.media_type !== mediaType) throw Error('Image media type mismatch');
  const cost = payload.usage?.cost;
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) throw Error('Missing or invalid billed usage');
  const costMicros = Math.ceil(cost * 1e6);
  if (!Number.isSafeInteger(costMicros)) throw Error('Invalid billed usage');
  const receipt = providerRequestId ?? payload.id ?? null;
  if (receipt !== null && (typeof receipt !== 'string' || !/^[a-zA-Z0-9._:-]{1,200}$/.test(receipt))) throw Error('Invalid provider receipt');
  return { bytes, sha256:hash(bytes), mediaType, costMicros, providerRequestId:receipt,
    withinReservation: costMicros <= reservedMicros };
}

// One request via explicitly supplied transport; deliberately no default fetch
// or CLI. The caller must later integrate preflight, durable reservation,
// receipt reconciliation and explicit spend approval before using real network.
export async function submitImageFixture({ input, references, reservedMicros, transport } = {}) {
  if (typeof transport !== 'function' || !Number.isSafeInteger(reservedMicros) || reservedMicros <= 0) throw Error('Explicit transport and reservation required');
  const { key, body } = prepareImageRequest(input,references);
  let response;
  try {
    response = await transport(body);
  } catch {
    throw Error('Image transport failed; billing outcome unknown');
  }
  const result = parseImageResponse(response?.payload,{reservedMicros,providerRequestId:response?.providerRequestId});
  return { key, ...result };
}
