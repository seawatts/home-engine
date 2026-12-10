import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foliageDetail,foliageThresholds} from '../src/engine/foliage-lod.ts';
test('vegetation LOD uses hysteresis rather than oscillating',()=>{
 for(const quality of ['performance','balanced','ultra']){
  const {enter,leave}=foliageThresholds[quality];
  assert.equal(foliageDetail(enter-.01,'far',quality),'near');
  assert.equal(foliageDetail(leave+.01,'near',quality),'far');
  assert.equal(foliageDetail((enter+leave)/2,'near',quality),'near');
  assert.equal(foliageDetail((enter+leave)/2,'far',quality),'far');
 }
});
test('quality profiles retain high detail at increasingly long distances',()=>{
 assert.equal(foliageDetail(15,'near','performance'),'far');
 assert.equal(foliageDetail(15,'near','balanced'),'far');
 assert.equal(foliageDetail(15,'near','ultra'),'near');
 assert.throws(()=>foliageDetail(NaN,'near','balanced'));
});
