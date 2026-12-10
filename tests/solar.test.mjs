import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateSite,isSolarDate,civilToUtc,sunAt,sunsetHour} from '../src/engine/solar.ts';
const site=validateSite({latitude:47.61,longitude:-122.33,timeZone:'America/Los_Angeles',northYawDeg:0});
test('local dates and DST gaps/folds resolve deterministically',()=>{
 assert.equal(new Date(civilToUtc('2026-01-15',12,site.timeZone)).toISOString(),'2026-01-15T20:00:00.000Z');
 assert.equal(new Date(civilToUtc('2026-07-15',12,site.timeZone)).toISOString(),'2026-07-15T19:00:00.000Z');
 assert.equal(new Date(civilToUtc('2026-03-08',2.5,site.timeZone)).toISOString(),'2026-03-08T10:30:00.000Z');
 assert.equal(new Date(civilToUtc('2026-11-01',1.5,site.timeZone)).toISOString(),'2026-11-01T08:30:00.000Z');
 assert.equal(isSolarDate('2026-02-29'),false);assert.equal(isSolarDate('2028-02-29'),true);
 assert.throws(()=>validateSite({...site,latitude:91}));assert.throws(()=>validateSite({...site,timeZone:'bogus'}));
});
test('Seattle regional solar geometry: summer and winter heights and sunset',()=>{
 const summer=sunAt('2026-06-21',13,site),winter=sunAt('2026-12-21',12,site);
 assert.ok(summer.altitudeDeg>64&&summer.altitudeDeg<68);
 assert.ok(winter.altitudeDeg>17&&winter.altitudeDeg<21);
 assert.ok(Math.abs(summer.azimuthDeg-180)<8);
 assert.ok(sunAt('2026-06-21',8,site).direction[0]>0);
 assert.ok(sunAt('2026-06-21',20,site).direction[0]<0);
 assert.ok(sunAt('2026-12-21',22,site).altitudeDeg<0);
 assert.ok(sunsetHour('2026-06-21',site)>20.75);
 assert.ok(sunsetHour('2026-12-21',site)<16.5);
});
test('site orientation rotates normalized world direction without changing altitude',()=>{
 const a=sunAt('2026-06-21',13,site),b=sunAt('2026-06-21',13,{...site,northYawDeg:90});
 assert.ok(Math.abs(Math.hypot(...a.direction)-1)<1e-9);
 assert.ok(Math.abs(a.direction[0]-b.direction[2])<1e-9);
 assert.ok(Math.abs(a.direction[2]+b.direction[0])<1e-9);
 assert.equal(a.altitudeDeg,b.altitudeDeg);
});
test('polar summer has no descending horizon crossing',()=>{
 assert.equal(sunsetHour('2026-06-21',{latitude:89,longitude:0,timeZone:'UTC',northYawDeg:0}),null);
});
