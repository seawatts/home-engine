import {bakeDiffuse,segmentOccluded,type Patch,type Triangle,type Vec3} from './diffuse-bake.ts';
export type Point2=readonly [number,number];
export type BakeFloor={id:string;outline:Point2[];elevation:number;height:number;offsetZ:number;opening:number[]|null;ceilingOpening:number[]|null};
export type BakeWall={floor:number;start:Point2;end:Point2;openings:readonly (readonly [number,number,number,number,string])[];exterior:boolean};
export type BakeProperty={id:string;floors:BakeFloor[];walls:BakeWall[];origin:Point2;units:'plan-pixels'|'meters'};
export type SurfaceMap={width:number;height:number;bounds:[number,number,number,number];rgb:number[]};
export type FloorMap={id:string;floor:SurfaceMap;ceiling:SurfaceMap;patches:number;visiblePairs:number};
export type LightmapSet={schemaVersion:1;propertyId:string;floors:FloorMap[]};
export function insidePolygon(p:Point2,ring:readonly Point2[]):boolean{
 let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
 const [x,z]=ring[i],[a,b]=ring[j];if((z>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-z)/(b-z)+x)inside=!inside;
 }return inside;
}
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sky:Vec3[]=[[0,1,0]];
for(const y of [.25,.65])for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4,r=Math.sqrt(1-y*y);sky.push([Math.cos(a)*r,y,Math.sin(a)*r]);}
const inHole=(x:number,z:number,h:number[]|null)=>!!h&&x>h[0]&&x<h[2]&&z>h[1]&&z<h[3];
const q=(a:Vec3,b:Vec3,c:Vec3,d:Vec3):Triangle[]=>[[a,b,c],[a,c,d]];
type SkySlab={y:number;outline:readonly Point2[];hole:number[]|null};
/** Exact horizontal slab intersection for sky visibility, independent of the bake grid.
 * Endpoints are excluded in world meters, as in segmentOccluded. */
export function slabOccludesSky(a:Vec3,b:Vec3,slab:SkySlab,epsilon=.0001):boolean{
 const dy=b[1]-a[1],length=Math.hypot(b[0]-a[0],dy,b[2]-a[2]);
 if(Math.abs(dy)<1e-12||length<=2*epsilon)return false;
 const t=(slab.y-a[1])/dy,distance=t*length;
 if(distance<=epsilon||distance>=length-epsilon)return false;
 const x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t;
 return insidePolygon([x,z],slab.outline)&&!inHole(x,z,slab.hole);
}
export function bakePropertyLightmaps(property:BakeProperty,scale:number,resolution=6):LightmapSet{
 if(!Number.isFinite(scale)||scale<=0||!Number.isInteger(resolution)||resolution<2||resolution>8||property.floors.length>12)throw Error('Invalid lightmap bake budget');
 // Gather every floor's world-space geometry before casting sky rays.
 const geometry=property.floors.map((f,fi)=>{
 const X=(x:number)=>(x-property.origin[0])*scale,Z=(z:number)=>(z-property.origin[1]+f.offsetZ)*scale;
 const minX=Math.min(...f.outline.map(p=>p[0])),maxX=Math.max(...f.outline.map(p=>p[0])),minZ=Math.min(...f.outline.map(p=>p[1])),maxZ=Math.max(...f.outline.map(p=>p[1]));
 const dx=(maxX-minX)/resolution,dz=(maxZ-minZ)/resolution;
 if(!(dx>0&&dz>0&&f.height>0))throw Error('Degenerate lightmap bounds');
 const patches:Patch[]=[],triangles:Triangle[]=[],wallTriangles:Triangle[]=[],slabs:SkySlab[]=[];
 const bounds:[number,number,number,number]=[X(minX),Z(minZ),X(maxX),Z(maxZ)];
 const gridIds:{floor:(string|null)[];ceiling:(string|null)[]}={floor:[],ceiling:[]};
 for(const kind of ['floor','ceiling'] as const){const floor=kind==='floor',y=f.elevation+(floor?0:f.height),normal:Vec3=floor?[0,1,0]:[0,-1,0],hole=floor?f.opening:f.ceilingOpening;
  slabs.push({y,outline:f.outline.map(([x,z]):Point2=>[X(x),Z(z)]),hole:hole?[X(hole[0]),Z(hole[1]),X(hole[2]),Z(hole[3])]:null});
 for(let z=0;z<resolution;z++)for(let x=0;x<resolution;x++){
 const a=minX+x*dx,b=minZ+z*dz,c=a+dx,d=b+dz,mx=(a+c)/2,mz=(b+d)/2;
 if(!insidePolygon([mx,mz],f.outline)||inHole(mx,mz,hole)){gridIds[kind].push(null);continue}
 const id=kind+'-'+z+'-'+x;gridIds[kind].push(id);
 patches.push({id,position:[X(mx),y,Z(mz)],normal,area:dx*dz*scale*scale,albedo:floor?[.46,.29,.16]:[.78,.76,.72],direct:[0,0,0]});
 triangles.push(...q([X(a),y,Z(b)],[X(c),y,Z(b)],[X(c),y,Z(d)],[X(a),y,Z(d)]));
 }}
 let segment=0;
 for(const wall of property.walls.filter(w=>w.floor===fi)){
 const [a,b]=wall.start,[c,d]=wall.end,l=Math.hypot(c-a,d-b);if(l<1e-6)continue;
 const n:Vec3=[-(d-b)/l,0,(c-a)/l],p=(t:number,h:number):Vec3=>[X(a+(c-a)*t),f.elevation+h,Z(b+(d-b)*t)];
 const piece=(s:number,e:number,lo:number,hi:number)=>{
 if(e-s<1e-6||hi-lo<1e-6)return;
 const pos=p((s+e)/2,(lo+hi)/2),area=l*scale*(e-s)*(hi-lo),mx=a+(c-a)*(s+e)/2,mz=b+(d-b)*(s+e)/2;
 const inward=insidePolygon([mx+n[0]*.01/scale,mz+n[2]*.01/scale],f.outline);
 const face=q(p(s,lo),p(e,lo),p(e,hi),p(s,hi));triangles.push(...face);wallTriangles.push(...face);
 for(const sign of wall.exterior?[inward?1:-1]:[1,-1]){
 const normal:Vec3=[n[0]*sign,0,n[2]*sign];
 patches.push({id:'wall-'+segment++,position:[pos[0]+normal[0]*.001,pos[1],pos[2]+normal[2]*.001],normal,area,albedo:[.74,.71,.65],direct:[0,0,0]});
 }};
 let last=0;for(const [s,e,lo,hi] of [...wall.openings].sort((a,b)=>a[0]-b[0])){piece(last,s,0,f.height);piece(s,e,0,Math.min(f.height,lo));piece(s,e,Math.min(f.height,hi),f.height);last=e}piece(last,1,0,f.height);
 }
 return {id:f.id,patches,triangles,wallTriangles,slabs,bounds,gridIds};
 });
 // Structural occlusion spans floors, including offset floors and modeled shaft openings.
 // Keep the diffuse transfer solver per-floor to preserve its bounded pair-work budget.
 const skyOccluders=geometry.flatMap(f=>f.wallTriangles),skySlabs=geometry.flatMap(f=>f.slabs);
 const totalPatches=geometry.reduce((sum,f)=>sum+f.patches.length,0);
 const skyWork=skyOccluders.length+skySlabs.reduce((sum,s)=>sum+1+s.outline.length,0);
 if(skyWork>16384||totalPatches*sky.length*skyWork>30_000_000)throw Error('Sky visibility work budget exceeded');
 const floors=geometry.map(({id,patches,triangles,bounds,gridIds}):FloorMap=>{
 // Only interior-facing sky illumination is baked; the moving sun stays a runtime light.
 for(const p of patches){let visible=0,weight=0;for(const d of sky){const w=Math.max(0,dot(p.normal,d));if(!w)continue;weight+=w;const end:Vec3=[p.position[0]+d[0]*100,p.position[1]+d[1]*100,p.position[2]+d[2]*100];if(!segmentOccluded(p.position,end,skyOccluders,.0001)&&!skySlabs.some(s=>slabOccludesSky(p.position,end,s)))visible+=w;}const amount=weight?visible/weight:0;p.direct=[amount*.86,amount*.92,amount];}
 const result=bakeDiffuse(patches,triangles,{bounces:3,maxPatches:512,maxTriangles:4096});
 const colors=new Map(result.patches.map(p=>[p.id,p.indirect]));
 const surface=(kind:'floor'|'ceiling'):SurfaceMap=>{
 const ids=gridIds[kind],rgb:number[]=[];for(let i=0;i<ids.length;i++){
 let id=ids[i];if(!id){let best=Infinity;for(let j=0;j<ids.length;j++){if(!ids[j])continue;const dist=(i%resolution-j%resolution)**2+(Math.floor(i/resolution)-Math.floor(j/resolution))**2;if(dist<best){best=dist;id=ids[j]}}}
 const c=id?colors.get(id):undefined;rgb.push(...(c??[0,0,0]).map(v=>Math.round(Math.max(0,Math.min(1,v))*255)));
 }return {width:resolution,height:resolution,bounds,rgb};};
 return {id,floor:surface('floor'),ceiling:surface('ceiling'),patches:patches.length,visiblePairs:result.visiblePairs};
 });return {schemaVersion:1,propertyId:property.id,floors};
}
