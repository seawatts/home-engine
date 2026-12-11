import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FloorAssetStream} from '../src/engine/asset-stream.ts';
const settle = () => new Promise(resolve => setImmediate(resolve));
const job = (key,x,floor=0) => ({key,floor,position:{x,z:0}});

test('stationary quality changes alter load and retention ranges without a camera move',async()=>{
 const loaded=[],evicted=[];
 const s=new FloorAssetStream([job('near',2),job('mid',5),job('far',8),job('distant',11)],async j=>{loaded.push(j.key);return true},()=>{},1,j=>{evicted.push(j.key);return true});
 const focus={x:0,z:0};
 s.setView([0],focus,'performance');await settle();
 assert.deepEqual(loaded,['near']);assert.equal(s.status.deferred,3);
 s.setView([0],focus,'balanced');await settle();
 assert.deepEqual(loaded,['near','mid']);assert.equal(s.status.deferred,2);
 s.setView([0],focus,'ultra');await settle();
 assert.deepEqual(loaded,['near','mid','far']);assert.equal(s.status.quality,'ultra');
 s.setView([0],focus,'performance');await settle();
 assert.deepEqual(evicted,['far']);assert.equal(s.status.ready,2);
 // Mid remains inside the wider retention band, then evicts beyond it.
 s.setView([0],{x:-2,z:0},'performance');await settle();
 assert.deepEqual(evicted,['far','mid']);assert.equal(s.status.ready,1);
 s.setVisible([0]);await settle();
 assert.equal(s.status.ready,4);assert.equal(s.status.quality,'performance');
});

test('quality downgrade while decoding evicts an out-of-range late completion',async()=>{
 let finish;const evicted=[];
 const s=new FloorAssetStream([job('far',8)],()=>new Promise(r=>{finish=r}),()=>{},1,j=>{evicted.push(j.key);return true});
 s.setView([0],{x:0,z:0},'ultra');await settle();
 s.setView([0],{x:0,z:0},'performance');
 assert.equal(s.status.loading,1);assert.equal(evicted.length,0);
 finish(true);await settle();
 assert.deepEqual(evicted,['far']);assert.equal(s.status.queued,1);assert.equal(s.status.loading,0);
 assert.throws(()=>s.setView([0],{x:0,z:0},'unknown'),/Invalid streaming quality/);
 assert.equal(s.status.quality,'performance');
});
