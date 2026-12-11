import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bakePropertyLightmaps,insidePolygon,slabOccludesSky} from '../src/engine/lightmap-bake.ts';
const floor={id:'main',outline:[[0,0],[4,0],[4,4],[0,4]],elevation:0,height:3,offsetZ:0,opening:null,ceilingOpening:null};
const wall=(start,end,openings=[])=>({floor:0,start,end,openings,exterior:true});
const room={id:'synthetic',units:'meters',origin:[0,0],floors:[floor],walls:[wall([0,0],[4,0]),wall([4,0],[4,4]),wall([4,4],[0,4]),wall([0,4],[0,0])]};
const energy=m=>m.rgb.reduce((a,b)=>a+b,0);
test('sealed room has no bounced skylight; opening produces floor and ceiling indirect light',()=>{
 const sealed=bakePropertyLightmaps(room,1,4);assert.equal(energy(sealed.floors[0].floor),0);assert.equal(energy(sealed.floors[0].ceiling),0);
 const p=structuredClone(room);p.walls[0].openings=[[.15,.85,.5,2.8,'w']];const b=bakePropertyLightmaps(p,1,4);
 assert.ok(energy(b.floors[0].floor)>0);assert.ok(energy(b.floors[0].ceiling)>0);assert.deepEqual(b,bakePropertyLightmaps(p,1,4));
});
test('texture grid has correct bounds, packing and coordinate calibration',()=>{
 const p=structuredClone(room);p.origin=[1,2];p.floors[0].offsetZ=2;const m=bakePropertyLightmaps(p,2,4).floors[0].floor;
 assert.deepEqual(m.bounds,[-2,0,6,8]);assert.equal(m.rgb.length,4*4*3);assert.ok(m.rgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255));
});
test('invalid bake budget and degenerate polygons fail safely',()=>{
 assert.throws(()=>bakePropertyLightmaps(room,0,4));assert.throws(()=>bakePropertyLightmaps(room,1,20));assert.throws(()=>bakePropertyLightmaps({...room,floors:[{...floor,outline:[[0,0],[0,1],[0,2]]}]},1));assert.equal(insidePolygon([1,1],floor.outline),true);assert.equal(insidePolygon([5,1],floor.outline),false);
});

test('upper structural slabs block lower-floor sky, but displaced or open slabs do not',()=>{
 const lower=structuredClone(room);
 lower.floors[0].ceilingOpening=[-1,-1,5,5];
 const exposed=bakePropertyLightmaps(lower,1,4).floors[0];
 const baseline=energy(exposed.floor)+energy(exposed.ceiling);
 assert.ok(baseline>0,'open-top lower room must receive indirect sky light');
 const upper={id:'upper',outline:[[-30,-30],[34,-30],[34,34],[-30,34]],elevation:3,height:3,offsetZ:0,opening:null,ceilingOpening:null};
 const covered=bakePropertyLightmaps({...lower,floors:[lower.floors[0],upper]},1,4).floors[0];
 assert.ok(energy(covered.floor)+energy(covered.ceiling)<baseline,'overhead slab must attenuate indirect sky');
 const displaced=bakePropertyLightmaps({...lower,floors:[lower.floors[0],{...upper,offsetZ:200}]},1,4).floors[0];
 assert.deepEqual(displaced,exposed);
 const hole=[-31,-31,35,35];
 const open=bakePropertyLightmaps({...lower,floors:[lower.floors[0],{...upper,opening:hole,ceilingOpening:hole}]},1,4).floors[0];
 assert.deepEqual(open,exposed);
});

test('exact slab sky visibility preserves narrow shafts and concave edges independently of grid resolution',()=>{
 const slab={y:3,outline:[[0,0],[4,0],[4,2],[2,2],[2,4],[0,4]],hole:[.9,.9,1.1,1.1]};
 const ray=(x,z)=>slabOccludesSky([x,0,z],[x,100,z],slab);
 assert.equal(ray(1,1),false,'small shaft is open');
 assert.equal(ray(1.2,1),true,'solid slab next to shaft');
 assert.equal(ray(3,3),false,'concave notch is open');
 assert.equal(ray(1,3),true,'solid concave arm');
 assert.equal(slabOccludesSky([1,0,0],[1,6,2],slab),false,'oblique ray intersects shaft');
 assert.equal(slabOccludesSky([1,3,2],[1,100,2],slab),false,'origin on slab is excluded');
 assert.equal(slabOccludesSky([1,0,2],[1,3,2],slab),false,'endpoint on slab is excluded');
 assert.equal(slabOccludesSky([0,2,0],[4,2,4],slab),false,'parallel ray does not intersect');
});
