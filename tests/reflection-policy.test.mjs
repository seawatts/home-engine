import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearestProbe,canCapture,PROBE_SETTLE_MS,PROBE_COOLDOWN_MS} from '../src/engine/reflection-policy.ts';
const anchors=[{id:'a',floor:0,x:0,z:0,y:1.4},{id:'b',floor:0,x:5,z:0,y:1.4},{id:'c',floor:1,x:0,z:0,y:4.2}];
test('room probes are selected on the same floor and nearest anchor',()=>{
 assert.equal(nearestProbe(anchors,0,1,0).id,'a');
 assert.equal(nearestProbe(anchors,0,4,0).id,'b');
 assert.equal(nearestProbe(anchors,1,1,0).id,'c');
 assert.equal(nearestProbe(anchors,2,0,0),null);
});
test('probe captures require invalidation, stationary time and cooldown',()=>{
 assert.equal(canCapture(1000,1000-PROBE_SETTLE_MS,-Infinity,true),true);
 assert.equal(canCapture(1000,999,-Infinity,true),false);
 assert.equal(canCapture(1000,0,1000-PROBE_COOLDOWN_MS+1,true),false);
 assert.equal(canCapture(1000,0,-Infinity,false),false);
 assert.equal(canCapture(1000,0,1000-PROBE_COOLDOWN_MS,true),true);
});
