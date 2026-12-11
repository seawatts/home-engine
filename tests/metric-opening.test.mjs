import {test} from 'node:test';
import assert from 'node:assert/strict';
import {containsMetricOpening} from '../src/engine/metric-plan.ts';
const rect=[[0,0],[10,0],[10,8],[0,8]];
const notch=[[0,0],[10,0],[10,8],[6,8],[6,3],[4,3],[4,8],[0,8]];
test('contained openings are accepted; boundary-aligned openings are rejected',()=>{
  assert.equal(containsMetricOpening(rect,[1,1,9,7]),true);
  assert.equal(containsMetricOpening(rect,[0,0,10,8]),false);
  assert.equal(containsMetricOpening(notch,[0,3,4,8]),false);
});
test('rejects openings crossing a concave notch even with all corners inside',()=>{
  assert.equal(containsMetricOpening(notch,[2,4,8,7]),false);
  assert.equal(containsMetricOpening([...notch].reverse(),[2,4,8,7]),false);
  assert.equal(containsMetricOpening(notch,[2,1,8,3]),false);
  assert.equal(containsMetricOpening(notch,[2,1,8,2]),true);
});
test('rejects out-of-bounds, degenerate and nonfinite openings',()=>{
  for(const hole of [[-1,1,4,4],[1,1,1,4],[2,1,1,4],[1,1,Infinity,4],[1,1,4]])assert.equal(containsMetricOpening(rect,hole),false);
});
