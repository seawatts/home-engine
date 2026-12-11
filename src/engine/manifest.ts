import {validateSite,type Site} from './solar.ts';
import {validateMetricRing,containsMetricPoint,containsMetricOpening,metricPlanScale} from './metric-plan.ts';
export type Point=[number,number];
export type Opening=[number,number,number,number,'w'|'f'|'a'|'d'];
export type Floor={id:string;name:string;elevation:number;height:number;offsetZ:number;outline:Point[];opening:number[]|null;ceilingOpening:number[]|null};
export type Property={schemaVersion:1;id:string;name:string;location:string;livingAreaSqFt:number;units:'plan-pixels'|'meters';origin:Point;floors:Floor[];garage:Point[];balcony:Point[];walls:{floor:number;start:Point;end:Point;openings:Opening[];exterior:boolean}[];rooms:{id:string;floor:number;name:string;position:Point;yaw:number}[];entities:{id:string;kind:string;args:unknown[]}[];stairs:{low:number;high:number;x0:number;x1:number;z:number;width:number}[];viewpoint:{floor:number;position:Point;yaw:number;photo:string|null};notes:string;site?:Site};
export const polygonArea=(p:Point[]):number=>Math.abs(p.reduce((a,v,i)=>a+v[0]*p[(i+1)%p.length][1]-v[1]*p[(i+1)%p.length][0],0))/2;
export function metersPerPlanUnit(p:Property){if(p.units==='meters')return metricPlanScale();const a=p.floors.reduce((s,f)=>s+polygonArea(f.outline),0)-polygonArea(p.garage);if(!(a>0&&p.livingAreaSqFt>0))throw Error('Invalid area');return Math.sqrt(p.livingAreaSqFt*.09290304/a)}
const kinds=new Set('obj sofa chair table fireplace plant lamp light cabinets bed group soft requestModel'.split(' '));
export function validateProperty(raw:unknown):Property {
 if(!raw||typeof raw!=='object')throw Error('Expected property');const p=raw as Property;
 const n=(x:unknown)=>typeof x==='number'&&Number.isFinite(x);const point=(x:unknown)=>Array.isArray(x)&&x.length===2&&x.every(n);const ring=(x:unknown)=>Array.isArray(x)&&x.length>=3&&x.every(point);const optionalRing=(x:unknown)=>Array.isArray(x)&&(x.length===0||ring(x));
 if(p.schemaVersion!==1||(p.units!=='plan-pixels'&&p.units!=='meters')||typeof p.id!=='string'||!point(p.origin)||!n(p.livingAreaSqFt)||p.livingAreaSqFt<=0||!Array.isArray(p.floors)||!p.floors.length||!optionalRing(p.garage)||!optionalRing(p.balcony))throw Error('Invalid manifest header');
 const floor=(x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<p.floors.length;
 p.floors.forEach((f,i)=>{if(!ring(f.outline)||!n(f.elevation)||!n(f.offsetZ)||!n(f.height)||f.height<1.5||(i>0&&f.elevation<=p.floors[i-1].elevation))throw Error('Invalid floor');for(const h of [f.opening,f.ceilingOpening])if(h!==null&&(!Array.isArray(h)||h.length!==4||!h.every(n)||h[2]<=h[0]||h[3]<=h[1]))throw Error('Invalid opening')});
 if(!Array.isArray(p.walls)||!Array.isArray(p.rooms)||!Array.isArray(p.entities)||!Array.isArray(p.stairs))throw Error('Missing collections');
 for(const w of p.walls){if(!floor(w.floor)||!point(w.start)||!point(w.end)||Math.hypot(w.start[0]-w.end[0],w.start[1]-w.end[1])===0||!Array.isArray(w.openings))throw Error('Invalid wall');let end=0;for(const o of [...w.openings].sort((a,b)=>a[0]-b[0])){if(o.length!==5||!o.slice(0,4).every(n)||o[0]<end||o[0]<0||o[1]>1||o[0]>=o[1]||o[2]<0||o[2]>=o[3]||!['w','f','a','d'].includes(o[4]))throw Error('Invalid wall opening');end=o[1]}}
 const ids=new Set<string>();for(const r of p.rooms){if(ids.has(r.id)||!floor(r.floor)||!point(r.position)||!n(r.yaw))throw Error('Invalid room');ids.add(r.id)}
 for(const e of p.entities){if(ids.has(e.id)||typeof e.id!=='string'||!kinds.has(e.kind)||!Array.isArray(e.args))throw Error('Invalid entity');for(const a of e.args){if(a&&typeof a==='object'&&'ref' in a&&!ids.has(String(a.ref)))throw Error('Invalid entity reference');if(typeof a==='number'&&!n(a))throw Error('Nonfinite arg')}ids.add(e.id)}
 for(const s of p.stairs)if(!floor(s.low)||!floor(s.high)||s.high!==s.low+1||![s.x0,s.x1,s.z,s.width].every(n)||s.x1<=s.x0||s.width<=0)throw Error('Invalid stairs');
 if(!p.viewpoint||!floor(p.viewpoint.floor)||!point(p.viewpoint.position)||!n(p.viewpoint.yaw)||(p.viewpoint.photo!==null&&(typeof p.viewpoint.photo!=='string'||!p.viewpoint.photo.startsWith('/'))))throw Error('Invalid viewpoint');if(p.units==='meters'){
  p.floors.forEach((f,i)=>{validateMetricRing(f.outline,`Floor ${i}`);for(const hole of [f.opening,f.ceilingOpening])if(hole!==null&&!containsMetricOpening(f.outline,hole))throw Error(`Floor ${i}: metric opening must lie strictly inside outline`);if(i>0&&f.elevation<p.floors[i-1].elevation+p.floors[i-1].height-.001)throw Error('Overlapping metric floors')});
  for(const [label,outline] of [['Garage',p.garage],['Balcony',p.balcony]] as const)if(outline.length)validateMetricRing(outline,label);
  for(const w of p.walls)for(const o of w.openings)if(o[3]>p.floors[w.floor].height+.001)throw Error('Metric wall opening exceeds floor height');
  for(const r of p.rooms)if(!containsMetricPoint(p.floors[r.floor].outline,r.position))throw Error('Metric room position outside floor');
  if(!containsMetricPoint(p.floors[p.viewpoint.floor].outline,p.viewpoint.position))throw Error('Metric viewpoint outside floor');
 }if(p.site!==undefined)validateSite(p.site);metersPerPlanUnit(p);return p
}