import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bakeDiffuse,segmentOccluded} from '../src/engine/diffuse-bake.ts';
const a={id:'a',position:[0,0,0],normal:[0,0,1],area:1,albedo:[.8,.1,.1],direct:[1,1,1]};
const b={id:'b',position:[0,0,2],normal:[0,0,-1],area:1,albedo:[.5,.5,.5],direct:[0,0,0]};
const wall=[[[-2,-2,1],[2,-2,1],[2,2,1]],[[-2,-2,1],[2,2,1],[-2,2,1]]];
test('analytic first bounce transports colored reflected light with inverse square falloff',()=>{
 const result=bakeDiffuse([a,b],[],{bounces:1});
 assert.equal(result.visiblePairs,1);assert.equal(result.normalization,1);
 const rgb=result.patches[1].indirect;
 assert.ok(Math.abs(rgb[0]-.8/(4*Math.PI))<1e-12);
 assert.ok(Math.abs(rgb[1]-.1/(4*Math.PI))<1e-12);
 const farther=bakeDiffuse([a,{...b,position:[0,0,4]}],[],{bounces:1});
 assert.ok(Math.abs(farther.patches[1].indirect[0]*4-rgb[0])<1e-12);
});
test('opaque occluders and backfaces prevent transfer, endpoint faces do not',()=>{
 assert.equal(segmentOccluded(a.position,b.position,wall),true);
 assert.equal(segmentOccluded(b.position,a.position,wall),true);
 assert.equal(segmentOccluded(a.position,b.position,[[[-2,-2,0],[2,-2,0],[2,2,0]]]),false);
 assert.deepEqual(bakeDiffuse([a,b],wall).patches[1].indirect,[0,0,0]);
 assert.equal(bakeDiffuse([a,{...b,normal:[0,0,1]}],[]).visiblePairs,0);
});
test('additional bounces, emissive surfaces, and zero bounces are separated from direct illumination',()=>{
 const one=bakeDiffuse([a,b],[],{bounces:1}),three=bakeDiffuse([a,b],[],{bounces:3});
 assert.ok(three.patches[0].indirect[0]>one.patches[0].indirect[0]);
 assert.ok(three.patches[1].indirect[0]>one.patches[1].indirect[0]);
 assert.deepEqual(bakeDiffuse([a,b],[],{bounces:0}).patches[0].indirect,[0,0,0]);
 assert.deepEqual(three.patches[0].direct,a.direct);
 const lit=bakeDiffuse([{...a,direct:[0,0,0],emission:[0,2,0]},b],[],{bounces:1});
 assert.ok(lit.patches[1].indirect[1]>0);assert.equal(lit.patches[1].indirect[0],0);
});
test('conservative normalization bounds near-field transfer and preserves area reciprocity',()=>{
 const p={...a,area:4,albedo:[1,1,1],direct:[1,1,1]},q={...b,area:2,position:[0,0,.01],albedo:[1,1,1],direct:[1,1,1]};
 const r=bakeDiffuse([p,q],[],{bounces:1});
 assert.ok(r.normalization>1);assert.ok(r.patches.every(x=>x.indirect.every(v=>v<=1+1e-12)));
 assert.ok(Math.abs(p.area*r.patches[0].indirect[0]-q.area*r.patches[1].indirect[0])<1e-12);
 assert.deepEqual(bakeDiffuse([p,q],[]),bakeDiffuse([p,q],[]));
});
test('reject invalid inputs and cap CPU work',()=>{
 assert.throws(()=>bakeDiffuse([a,a],[]));assert.throws(()=>bakeDiffuse([{...a,normal:[0,0,0]}],[]));
 assert.throws(()=>bakeDiffuse([{...a,albedo:[1.1,0,0]}],[]));assert.throws(()=>bakeDiffuse([a,b],[],{maxPatches:1}));
 assert.throws(()=>bakeDiffuse([a,b],wall,{maxTriangles:1}));assert.throws(()=>bakeDiffuse([a,b],[],{bounces:17}));
});
