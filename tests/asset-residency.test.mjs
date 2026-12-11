import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AssetResidency} from '../src/engine/asset-residency.ts';

test('concurrent clones share a source; only final release destroys it',async()=>{
 const loads=[],destroyed=[];let finish;
 const cache=new AssetResidency(key=>{loads.push(key);return new Promise(r=>{finish=r})},v=>destroyed.push(v));
 const a=cache.acquire('chair'),b=cache.acquire('chair');await Promise.resolve();
 assert.deepEqual(loads,['chair']);assert.equal(cache.size,1);
 const source={id:1};finish(source);const [x,y]=await Promise.all([a,b]);assert.equal(x.value,y.value);
 x.release();x.release();assert.deepEqual(destroyed,[]);assert.equal(cache.size,1);
 y.release();assert.deepEqual(destroyed,[source]);assert.equal(cache.size,0);
 const c=cache.acquire('chair');await Promise.resolve();finish({id:2});const z=await c;
 assert.equal(loads.length,2);assert.equal(z.value.id,2);z.release();assert.equal(destroyed.length,2);
});
test('failed shared decode releases all reservations and allows retry',async()=>{
 let loads=0;const destroyed=[];const cache=new AssetResidency(async()=>{if(++loads===1)throw Error('decode');return 'ok'},v=>destroyed.push(v));
 const result=await Promise.allSettled([cache.acquire('sofa'),cache.acquire('sofa')]);
 assert.deepEqual(result.map(r=>r.status),['rejected','rejected']);assert.equal(loads,1);assert.equal(cache.size,0);assert.deepEqual(destroyed,[]);
 const lease=await cache.acquire('sofa');assert.equal(lease.value,'ok');lease.release();assert.deepEqual(destroyed,['ok']);
});
test('different model keys have independent lifetimes',async()=>{
 const destroyed=[];const cache=new AssetResidency(async k=>k,v=>destroyed.push(v));
 const a=await cache.acquire('a'),b=await cache.acquire('b'),a2=await cache.acquire('a');
 a.release();b.release();assert.deepEqual(destroyed,['b']);assert.equal(cache.size,1);a2.release();assert.deepEqual(destroyed,['b','a']);
});
