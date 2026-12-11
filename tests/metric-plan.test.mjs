import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateMetricRing,containsMetricPoint,metricPlanScale} from '../src/engine/metric-plan.ts';
const rectangle=[[0,0],[10,0],[10,8],[0,8]];
test('measured dimensions preserve one metre per plan unit',()=>{
  assert.equal(metricPlanScale(),1);
  assert.equal(validateMetricRing(rectangle,'floor'),80);
  assert.equal(validateMetricRing([...rectangle].reverse(),'floor'),80);
});
test('concave floor supports inside, boundary and excluded notch',()=>{
  const ring=[[0,0],[10,0],[10,4],[4,4],[4,8],[0,8]];
  assert.equal(validateMetricRing(ring,'floor'),56);
  assert.equal(containsMetricPoint(ring,[2,6]),true);
  assert.equal(containsMetricPoint(ring,[6,6]),false);
  assert.equal(containsMetricPoint(ring,[4,6]),true);
});
test('simple ring rejects crossing and touching non-neighbour edges',()=>{
  assert.throws(()=>validateMetricRing([[0,0],[8,8],[0,8],[8,0]],'floor'),/self-intersecting/);
  assert.throws(()=>validateMetricRing([[0,0],[8,0],[8,8],[4,0],[0,8]],'floor'),/self-intersecting/);
});
test('reject duplicate closure, backtracking and invalid numeric coordinates',()=>{
  assert.throws(()=>validateMetricRing([...rectangle,rectangle[0]],'floor'),/edge|self-intersecting/);
  assert.throws(()=>validateMetricRing([[0,0],[8,0],[4,0],[4,8],[0,8]],'floor'),/edge/);
  assert.throws(()=>validateMetricRing([[0,0],[Infinity,0],[0,8]],'floor'),/invalid/);
  assert.throws(()=>validateMetricRing([[0,0],[100001,0],[0,8]],'floor'),/invalid/);
});
test('forward collinear edges and translated local coordinates are valid',()=>{
  assert.equal(validateMetricRing([[0,0],[5,0],[10,0],[10,8],[0,8]],'floor'),80);
  assert.equal(validateMetricRing(rectangle.map(([x,z])=>[x+90000,z-90000]),'floor'),80);
});

import {validateProperty,metersPerPlanUnit} from '../src/engine/manifest.ts';
const property=()=>({schemaVersion:1,id:'synthetic-metric',name:'Synthetic',location:'Fictional',livingAreaSqFt:1600,units:'meters',origin:[0,0],floors:[0,3].map((elevation,i)=>({id:`f${i}`,name:`Floor ${i}`,elevation,height:2.6,offsetZ:0,outline:structuredClone(rectangle),opening:null,ceilingOpening:null})),garage:[],balcony:[],walls:[{floor:0,start:[0,0],end:[10,0],exterior:true,openings:[[.2,.4,0,2.1,'d']]}],rooms:[{id:'room',floor:0,name:'Room',position:[2,2],yaw:0}],entities:[],stairs:[],viewpoint:{floor:0,position:[2,2],yaw:0,photo:null},notes:'Synthetic test only'});
test('metric manifest preserves dimensions even if reported area changes; legacy area scale unchanged',()=>{
  const p=property();assert.equal(metersPerPlanUnit(validateProperty(p)),1);
  p.livingAreaSqFt=3000;assert.equal(metersPerPlanUnit(validateProperty(p)),1);
  p.units='plan-pixels';assert.equal(metersPerPlanUnit(validateProperty(p)),Math.sqrt(3000*.09290304/160));
  p.units='feet';assert.throws(()=>validateProperty(p),/header/);
});
test('metric manifest rejects invalid outlines and vertical overlap',()=>{
  const p=property();p.floors[1].outline=[[0,0],[8,8],[0,8],[8,0]];assert.throws(()=>validateProperty(p),/self-intersecting/);
  const q=property();q.floors[1].elevation=2.5;assert.throws(()=>validateProperty(q),/Overlapping/);
});
test('metric manifest rejects out-of-floor anchors and excessively tall openings',()=>{
  const p=property();p.rooms[0].position=[11,2];assert.throws(()=>validateProperty(p),/room position/);
  const q=property();q.viewpoint.position=[2,-1];assert.throws(()=>validateProperty(q),/viewpoint/);
  const r=property();r.walls[0].openings[0][3]=3;assert.throws(()=>validateProperty(r),/opening exceeds/);
});

const site={latitude:47.61,longitude:-122.33,timeZone:'America/Los_Angeles',northYawDeg:90};
test('solar site and metric geometry are independently validated',()=>{
 const p={...property(),site};assert.equal(metersPerPlanUnit(validateProperty(p)),1);assert.deepEqual(validateProperty(p).site,site);
 assert.throws(()=>validateProperty({...p,site:{...site,latitude:91}}),/Invalid solar site/);
 const q={...property(),site};q.rooms[0].position=[11,2];assert.throws(()=>validateProperty(q),/room position/);
});
test('optional solar site works with legacy pixel plans without changing area calibration',()=>{
 const p={...property(),units:'plan-pixels',site};const scale=metersPerPlanUnit(validateProperty(p));delete p.site;
 assert.equal(metersPerPlanUnit(validateProperty(p)),scale);
 assert.throws(()=>validateProperty({...p,site:null}),/Invalid solar site/);
});

test('metric floor and ceiling cutouts must be interior; legacy pixel plans unchanged',()=>{
 const p=property();p.floors[1].opening=[2,2,4,4];p.floors[0].ceilingOpening=[2,2,4,4];assert.equal(validateProperty(p),p);
 p.floors[1].opening=[0,2,4,4];assert.throws(()=>validateProperty(p),/metric opening/);
 p.floors[1].opening=null;p.floors[0].ceilingOpening=[2,2,11,4];assert.throws(()=>validateProperty(p),/metric opening/);
 p.units='plan-pixels';assert.equal(validateProperty(p),p);
});
