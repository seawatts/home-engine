// The generated catalog is public data. Reconstruct its exact supported shape
// so extra fields, duplicate JSON keys and arbitrary whitespace cannot ride
// through staging. Asset payloads and pinned provenance are checked separately.
const fields = ['state','url','sha256','bytes','source','sourceSha256','sourceBytes','compression','license','sourcePage'];
export function parsePublicCatalog(raw) {
 const catalog = JSON.parse(raw);
 if (catalog?.schemaVersion !== 1 || !catalog.assets || Array.isArray(catalog.assets) || typeof catalog.assets !== 'object') throw Error('Invalid asset catalog');
 const keys = Object.keys(catalog.assets).sort();
 if (!keys.length) throw Error('Invalid asset catalog');
 const rows = Object.fromEntries(keys.map(key => {
  if (!/^[A-Za-z0-9_]+$/.test(key)) throw Error('Invalid catalog asset key');
  const asset = catalog.assets[key];
  if (asset?.state !== 'bundled' || fields.some(field => !Object.hasOwn(asset, field) || (['bytes','sourceBytes'].includes(field) ? !Number.isSafeInteger(asset[field]) || asset[field] <= 0 : typeof asset[field] !== 'string'))) throw Error('Invalid catalog asset: '+key);
  return [key, Object.fromEntries(fields.map(field => [field, asset[field]]))];
 }));
 const canonical = JSON.stringify({schemaVersion:1,assets:rows},null,2);
 if (raw !== canonical) throw Error('Unexpected public catalog metadata or encoding');
 return {schemaVersion:1,assets:rows};
}
