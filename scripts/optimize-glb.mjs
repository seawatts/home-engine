import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
import {validateAsset} from './asset-utils.mjs';

function glbJson(bytes){const b=Buffer.from(bytes);return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))}
export function verifySource(bytes,entry,hash){if(bytes.length!==entry.bytes||hash(bytes)!==entry.sha256)throw Error('Locked asset bytes differ from reviewed source')}
export async function optimizeGLB(bytes){
 validateAsset(bytes,'glb');
 const original=glbJson(bytes);
 await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
 const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
 const doc=await io.readBinary(bytes);
 await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium'}));
 const compressed=Buffer.from(await io.writeBinary(doc));validateAsset(compressed,'glb');
 const next=glbJson(compressed);
 // Preserve material extensions and scene structure; do not silently discard an unsupported feature.
 const missing=(original.extensionsUsed??[]).filter(x=>!(next.extensionsUsed??[]).includes(x));
 if(missing.length)throw Error('Compression removed extensions: '+missing.join(', '));
 if(!(next.extensionsUsed??[]).includes('EXT_meshopt_compression'))throw Error('Meshopt output missing extension');
 const decoded=await io.readBinary(compressed);
 const counts=(d)=>d.getRoot().listMeshes().reduce((n,m)=>n+m.listPrimitives().length,0);
 if(counts(decoded)!==counts(doc))throw Error('Mesh primitive roundtrip failed');
 return compressed.length<bytes.length?{bytes:compressed,compression:'meshopt'}:{bytes,compression:'original (no size benefit)'};
}
