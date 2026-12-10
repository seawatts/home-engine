import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FloorAssetStream} from '../src/engine/asset-stream.ts';

const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return {promise,resolve}; };

test('only visible floor jobs start; concurrency is bounded and completed jobs are not restarted', async () => {
  const jobs = [{key:'lower',floor:0},{key:'main1',floor:1},{key:'main2',floor:1},{key:'main3',floor:1},{key:'upper',floor:2}];
  const calls=[], pending=new Map(), reports=[];
  const stream = new FloorAssetStream(jobs,job=>{calls.push(job.key);const d=deferred();pending.set(job.key,d);return d.promise},s=>reports.push(s),2);
  stream.setVisible([1]); await settle();
  assert.deepEqual(calls,['main1','main2']); assert.equal(stream.status.loading,2);
  stream.setVisible([2]); pending.get('main1').resolve(true); await settle();
  assert.deepEqual(calls,['main1','main2','upper']);
  pending.get('main2').resolve(true);pending.get('upper').resolve(true);await settle();
  assert.equal(stream.status.ready,3);assert.equal(stream.status.queued,2);
  stream.setVisible([1,0,2]);await settle();
  assert.deepEqual(calls,['main1','main2','upper','lower','main3']);
  pending.get('lower').resolve(true);pending.get('main3').resolve(true);await settle();
  assert.equal(stream.status.ready,5);
  stream.setVisible([0]);stream.setVisible([1]);await settle();assert.equal(calls.length,5);
  assert.ok(reports.every(s=>s.loading<=2&&s.ready+s.loading+s.queued+s.failed===s.total));
});
test('failed jobs retain fallback; disposal stops queued work',async()=>{
  const d=deferred(),calls=[];
  const s=new FloorAssetStream([{key:'a',floor:0},{key:'b',floor:0},{key:'c',floor:1}],j=>{calls.push(j.key);if(j.key==='a')return Promise.reject(Error('decode'));return d.promise},()=>{},1);
  s.setVisible([0]);await settle();assert.deepEqual(calls,['a','b']);assert.equal(s.status.failed,1);
  s.dispose();d.resolve(true);await settle();s.setVisible([1]);await settle();assert.deepEqual(calls,['a','b']);
});
test('reject duplicate keys and invalid concurrency',()=>{
  assert.throws(()=>new FloorAssetStream([{key:'a',floor:0},{key:'a',floor:1}],async()=>true,()=>{}));
  assert.throws(()=>new FloorAssetStream([],async()=>true,()=>{},0));
});
