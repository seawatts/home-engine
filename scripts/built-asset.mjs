import {hash,validateAsset,approvedURL} from './asset-utils.mjs';

// The catalog is generated output, not an independent trust anchor. Raw
// textures/HDR and uncompressed GLBs must equal the pinned original bytes.
export function verifyBuiltAsset(id, source, asset, bytes) {
 const fail = reason => { throw Error('Invalid built asset: '+id+' ('+reason+')'); };
 if (!source || !asset || asset.state !== 'bundled') fail('missing asset');
 const kind = new URL(approvedURL(source.source)).pathname.split('.').at(-1);
 if (!['jpg','hdr','glb'].includes(kind)) fail('unsupported source format');
 if (!/^[a-f0-9]{64}$/.test(source.sha256) || !Number.isSafeInteger(source.bytes) || source.bytes <= 0) fail('invalid source lock');
 if (asset.source !== source.source || asset.sourceSha256 !== source.sha256 ||
     asset.sourceBytes !== source.bytes || asset.license !== source.license ||
     asset.sourcePage !== source.sourcePage) fail('catalog provenance differs from source lock');
 if (!/^[a-f0-9]{64}$/.test(asset.sha256) ||
     asset.url !== '/engine-assets/'+id+'-'+asset.sha256.slice(0,12)+'.'+kind ||
     bytes.length !== asset.bytes || hash(bytes) !== asset.sha256) fail('output identity mismatch');
 validateAsset(bytes,kind);
 if (kind === 'glb' && asset.compression === 'meshopt') {
  if (bytes.length >= source.bytes) fail('meshopt output is not smaller');
  const json = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
  if (!Array.isArray(json.extensionsUsed) || !json.extensionsUsed.includes('EXT_meshopt_compression')) fail('missing meshopt extension');
  // Format/metadata checks cannot prove derived GLB lineage. The reviewed
  // local optimizer and exact clean build remain required.
  return;
 }
 const modes = kind === 'glb' ? ['none','original (conversion fallback)','original (no size benefit)'] : ['none'];
 if (!modes.includes(asset.compression) || asset.sha256 !== source.sha256 || bytes.length !== source.bytes) fail('unmodified payload differs from lock');
}
