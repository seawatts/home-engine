/** Offline diffuse irradiance approximation for small, discretized scene surfaces.
 * Linear RGB, world-space meters. No WebGL, network, or third-party dependencies. */
export type Vec3 = readonly [number,number,number];
export type Patch = { id:string; position:Vec3; normal:Vec3; area:number; albedo:Vec3; direct:Vec3; emission?:Vec3 };
export type Triangle = readonly [Vec3,Vec3,Vec3];
export type BakeOptions = { bounces?:number; maxPatches?:number; maxTriangles?:number; epsilon?:number };
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const finite=(v:Vec3)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const color=(v:Vec3,max=Infinity)=>finite(v)&&v.every(n=>n>=0&&n<=max);
const unit=(v:Vec3):Vec3=>{const len=Math.hypot(...v);if(!finite(v)||len<1e-9||!Number.isFinite(len))throw Error('Invalid patch normal');return mul(v,1/len)};
const zero:Vec3=[0,0,0];
/** Two-sided segment visibility; endpoints excluded to avoid source/receiver self-intersection. */
export function segmentOccluded(a:Vec3,b:Vec3,triangles:readonly Triangle[],epsilon=1e-5):boolean {
 const delta=sub(b,a),length=Math.hypot(...delta);
 if(length<=2*epsilon)return false;
 const d=mul(delta,1/length);
 for(const [v0,v1,v2] of triangles){
  const e1=sub(v1,v0),e2=sub(v2,v0),p=cross(d,e2),det=dot(e1,p);
  if(Math.abs(det)<1e-12)continue;
  const inv=1/det,t=sub(a,v0),u=dot(t,p)*inv;
  if(u<0||u>1)continue;
  const q=cross(t,e1),v=dot(d,q)*inv;
  if(v<0||u+v>1)continue;
  const distance=dot(e2,q)*inv;
  if(distance>epsilon&&distance<length-epsilon)return true;
 }
 return false;
}
/** Return direct and indirect irradiance separately so runtime does not double-count direct lights.
 * Symmetric pair visibility and conservative global form-factor normalization preserve reciprocity.
 * This is a patch-centroid approximation, not a UV lightmap or a path tracer. */
export function bakeDiffuse(patches:readonly Patch[],triangles:readonly Triangle[],options:BakeOptions={}) {
 const {bounces=3,maxPatches=256,maxTriangles=4096,epsilon=1e-5}=options;
 if(!Number.isInteger(bounces)||bounces<0||bounces>16||!Number.isInteger(maxPatches)||maxPatches<1||maxPatches>1024||!Number.isInteger(maxTriangles)||maxTriangles<0||maxTriangles>16384||!Number.isFinite(epsilon)||epsilon<=0)throw Error('Invalid bake options');
 if(patches.length>maxPatches||triangles.length>maxTriangles||patches.length*(patches.length-1)/2*triangles.length>20_000_000)throw Error('Bake work budget exceeded');
 const ids=new Set<string>();
 const normals=patches.map(p=>{if(!p.id||ids.has(p.id)||!finite(p.position)||!Number.isFinite(p.area)||p.area<=0||!color(p.albedo,1)||!color(p.direct)||!color(p.emission??zero))throw Error('Invalid bake patch: '+p.id);ids.add(p.id);return unit(p.normal)});
 for(const t of triangles)if(t.length!==3||!t.every(finite))throw Error('Invalid occluder');
 const n=patches.length,weights=new Float64Array(n*n),rows=new Float64Array(n);
 let visiblePairs=0;
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  const a=patches[i],b=patches[j],delta=sub(b.position,a.position),r=Math.hypot(...delta);
  if(r<=2*epsilon)continue;
  const d=mul(delta,1/r),ci=dot(normals[i],d),cj=-dot(normals[j],d);
  if(ci<=0||cj<=0||segmentOccluded(a.position,b.position,triangles,epsilon))continue;
  const f=ci*cj/(Math.PI*r*r),ij=f*b.area,ji=f*a.area;
  if(!Number.isFinite(ij)||!Number.isFinite(ji))throw Error('Nonfinite form factor');
  weights[i*n+j]=ij;weights[j*n+i]=ji;rows[i]+=ij;rows[j]+=ji;visiblePairs++;
 }
 const normalization=Math.max(1,...rows);
 for(let k=0;k<weights.length;k++)weights[k]/=normalization;
 const outgoing=new Float64Array(n*3),indirect=new Float64Array(n*3);
 for(let i=0;i<n;i++)for(let c=0;c<3;c++)outgoing[i*3+c]=(patches[i].emission??zero)[c]+patches[i].direct[c]*patches[i].albedo[c];
 let previous=outgoing;
 for(let bounce=0;bounce<bounces;bounce++){
  const next=new Float64Array(n*3);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
   const f=weights[i*n+j];if(f===0)continue;
   for(let c=0;c<3;c++)next[i*3+c]+=previous[j*3+c]*f;
  }
  for(let i=0;i<n;i++)for(let c=0;c<3;c++){const k=i*3+c;indirect[k]+=next[k];next[k]*=patches[i].albedo[c]}
  previous=next;
 }
 const results=patches.map((p,i)=>({id:p.id,direct:[...p.direct] as [number,number,number],indirect:Array.from(indirect.subarray(i*3,i*3+3)) as [number,number,number]}));
 if(results.some(p=>!p.indirect.every(Number.isFinite)))throw Error('Nonfinite irradiance');
 return {patches:results,visiblePairs,normalization,bounces};
}
