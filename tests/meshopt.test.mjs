import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Document,NodeIO} from '@gltf-transform/core';
import {optimizeGLB,verifySource} from '../scripts/optimize-glb.mjs';
import {hash,validateAsset} from '../scripts/asset-utils.mjs';
test('source lock rejects altered or differently sized input',()=>{const bytes=Buffer.from('original'),entry={bytes:bytes.length,sha256:hash(bytes)};verifySource(bytes,entry,hash);assert.throws(()=>verifySource(Buffer.from('modified'),entry,hash));assert.throws(()=>verifySource(bytes,{...entry,bytes:1},hash))});
test('meshopt roundtrip preserves a static mesh and never increases delivered bytes',async()=>{const doc=new Document(),buffer=doc.createBuffer();const positions=[],indices=[];for(let i=0;i<3000;i++){const j=i*3;positions.push(i%100,0,Math.floor(i/100),i%100+1,0,Math.floor(i/100),i%100,1,Math.floor(i/100));indices.push(j,j+1,j+2)}
const primitive=doc.createPrimitive().setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer));
doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(primitive)));
const bytes=Buffer.from(await new NodeIO().writeBinary(doc));const out=await optimizeGLB(bytes);validateAsset(out.bytes,'glb');assert.ok(out.bytes.length<=bytes.length);assert.equal(out.compression,'meshopt');
});
