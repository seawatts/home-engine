import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hash} from '../scripts/asset-utils.mjs';
import {verifyBuiltAsset} from '../scripts/built-asset.mjs';

const jpeg = Buffer.concat([Buffer.from([255,216]),Buffer.alloc(20),Buffer.from([255,217])]);
function glb(extensionsUsed = [], padding = 0) {
 const json = Buffer.from(JSON.stringify({asset:{version:'2.0'},extensionsUsed})+' '.repeat(padding));
 const b = Buffer.alloc(20+json.length);b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(json.length,12);b.write('JSON',16);json.copy(b,20);return b;
}
function fixture(kind,original,output=original,compression='none') {
 const source = {source:'https://dl.polyhaven.org/fixture.'+kind,sha256:hash(original),bytes:original.length,license:'fixture license',sourcePage:'https://polyhaven.com/fixture'};
 const sha256=hash(output);
 const asset={state:'bundled',source:source.source,sourceSha256:source.sha256,sourceBytes:source.bytes,license:source.license,sourcePage:source.sourcePage,bytes:output.length,sha256,url:'/engine-assets/fixture-'+sha256.slice(0,12)+'.'+kind,compression};
 return {source,asset,output};
}
const verify=({source,asset,output})=>verifyBuiltAsset('fixture',source,asset,output);
test('pinned JPEG and original GLB fallback pass',()=>{
 verify(fixture('jpg',jpeg));verify(fixture('glb',glb(),glb(),'original (conversion fallback)'));
});
test('self-consistent replacement of a raw texture does not pass the source lock',()=>{
 const changed=Buffer.from(jpeg);changed[8]=1;
 assert.throws(()=>verify(fixture('jpg',jpeg,changed)),/unmodified payload differs/);
});
test('catalog cannot change source provenance or output format',()=>{
 const f=fixture('jpg',jpeg);
 for(const [key,value] of Object.entries({source:'https://dl.polyhaven.org/other.jpg',sourceBytes:999,license:'other',sourcePage:'https://example.com',sourceSha256:'0'.repeat(64)}))
  assert.throws(()=>verify({...f,asset:{...f.asset,[key]:value}}),/provenance/);
 assert.throws(()=>verify({...f,asset:{...f.asset,url:f.asset.url.replace('.jpg','.hdr')}}),/identity/);
});
test('derived GLB requires smaller payload and meshopt extension',()=>{
 const original=glb([],200),optimized=glb(['EXT_meshopt_compression']);
 verify(fixture('glb',original,optimized,'meshopt'));
 assert.throws(()=>verify(fixture('glb',original,glb(),'meshopt')),/missing meshopt extension/);
 assert.throws(()=>verify(fixture('glb',glb(),optimized,'meshopt')),/not smaller/);
 assert.throws(()=>verify(fixture('glb',original,optimized,'original (no size benefit)')),/unmodified payload differs/);
});
test('unknown compression and malformed bytes fail even with matching metadata',()=>{
 assert.throws(()=>verify(fixture('jpg',jpeg,jpeg,'meshopt')),/unmodified payload differs/);
 assert.throws(()=>verify(fixture('jpg',Buffer.alloc(24))),/Invalid JPEG/);
 const f=fixture('jpg',jpeg);assert.throws(()=>verify({...f,output:Buffer.alloc(jpeg.length)}),/identity/);
});
