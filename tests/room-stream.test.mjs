import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FloorAssetStream} from '../src/engine/asset-stream.ts';
const settle = () => new Promise(resolve => setImmediate(resolve));
const job = (key,x,floor=0) => ({key,floor,position:{x,z:0}});

test('walk focus prioritizes nearby jobs and defers distant visible jobs; overview drains all',async()=>{
 const calls=[];
 const s=new FloorAssetStream([job('far',12),job('middle',5),job('near',1),job('otherFloor',0,1)],async j=>{calls.push(j.key);return true},()=>{},1);
 s.setView([0],{x:0,z:0});await settle();
 assert.deepEqual(calls,['near','middle']);assert.equal(s.status.deferred,1);assert.equal(s.status.queued,2);assert.equal(s.status.focused,true);
 s.setView([0],{x:12,z:0});await settle();assert.deepEqual(calls,['near','middle','far']);assert.equal(s.status.deferred,0);
 s.setVisible([0,1]);await settle();assert.deepEqual(calls,['near','middle','far','otherFloor']);assert.equal(s.status.focused,false);assert.equal(s.status.ready,4);
});
test('changing focus never cancels an in-flight decode or starts hidden work',async()=>{
 const calls=[],reports=[];let finish;
 const s=new FloorAssetStream([job('first',0),job('old',1),job('new',20,1)],j=>{calls.push(j.key);return j.key==='first'?new Promise(r=>{finish=r}):Promise.resolve(true)},r=>reports.push(r),1);
 s.setView([0],{x:0,z:0});await settle();s.setView([1],{x:20,z:0});await settle();assert.deepEqual(calls,['first']);
 finish(true);await settle();assert.deepEqual(calls,['first','new']);assert.equal(s.status.queued,1);
 assert.ok(reports.every(r=>r.loading<=1&&r.queued+r.ready+r.loading+r.failed===r.total));
});
test('movement threshold accumulates and focus is copied, unlocated assets remain eligible',async()=>{
 const calls=[];let reports=0;
 const s=new FloorAssetStream([job('edge',6.4),{key:'unknown',floor:0}],async j=>{calls.push(j.key);return true},()=>{reports++},1);
 const p={x:0,z:0};s.setView([0],p);await settle();assert.deepEqual(calls,['unknown']);
 const before=reports;p.x=.3;s.setView([0],p);assert.equal(reports,before);p.x=.5;s.setView([0],p);await settle();assert.deepEqual(calls,['unknown','edge']);
 assert.throws(()=>s.setView([0],{x:NaN,z:0}));assert.throws(()=>new FloorAssetStream([job('invalid',Infinity)],async()=>true,()=>{}));
});
test('failed focused jobs keep fallback and never restart; dispose blocks new work',async()=>{
 const calls=[];const s=new FloorAssetStream([job('bad',0),job('far',20)],async j=>{calls.push(j.key);return false},()=>{});
 s.setView([0],{x:0,z:0});await settle();assert.equal(s.status.failed,1);
 s.setView([0],{x:1,z:0});await settle();s.dispose();s.setVisible([0]);await settle();assert.deepEqual(calls,['bad']);
});
