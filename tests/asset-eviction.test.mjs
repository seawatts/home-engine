import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FloorAssetStream} from '../src/engine/asset-stream.ts';
const settle = () => new Promise(resolve => setImmediate(resolve));
const job = (key,x,floor=0) => ({key,floor,position:{x,z:0}});

test('eviction restores eligibility with hysteresis; overview reloads queued jobs',async()=>{
 const loaded=[],evicted=[];
 const s=new FloorAssetStream([job('a',0),job('b',12),job('c',24)],async j=>{loaded.push(j.key);return true},()=>{},2,j=>{evicted.push(j.key);return true});
 s.setVisible([0]);await settle();assert.equal(s.status.ready,3);
 s.setView([0],{x:0,z:0});await settle();assert.deepEqual(evicted,['b','c']);assert.equal(s.status.ready,1);
 s.setView([0],{x:7,z:0});await settle();assert.equal(s.status.ready,2);assert.deepEqual(evicted,['b','c']);
 s.setView([0],{x:10,z:0});await settle();assert.deepEqual(evicted,['b','c','a']);assert.equal(s.status.evicted,3);
 s.setVisible([0]);await settle();assert.equal(s.status.ready,3);assert.equal(s.status.queued,0);
 assert.equal(loaded.filter(k=>k==='a').length,2);
});
test('late decode on a hidden floor is evicted only after it completes',async()=>{
 let finish;const evicted=[],calls=[];
 const s=new FloorAssetStream([job('old',0),job('new',0,1)],j=>{calls.push(j.key);return j.key==='old'?new Promise(r=>{finish=r}):Promise.resolve(true)},()=>{},1,j=>{evicted.push(j.key);return true});
 s.setView([0],{x:0,z:0});await settle();s.setView([1],{x:0,z:0});assert.deepEqual(evicted,[]);
 finish(true);await settle();assert.deepEqual(evicted,['old']);assert.deepEqual(calls,['old','new']);assert.equal(s.status.ready,1);assert.equal(s.status.loading,0);
});
test('failed eviction leaves the ready job intact, unlocated visible jobs remain resident',async()=>{
 const evicted=[];const s=new FloorAssetStream([job('far',20),{key:'unknown',floor:0}],async()=>true,()=>{},2,j=>{evicted.push(j.key);return false});
 s.setVisible([0]);await settle();s.setView([0],{x:0,z:0});await settle();assert.deepEqual(evicted,['far']);assert.equal(s.status.ready,2);assert.equal(s.status.evicted,0);
});
