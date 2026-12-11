/** Horizontal geometry in metres; elevations and opening heights are already metres. */
export type PlanPoint = readonly [number, number];
const EPS = 1e-8;
const cross = (a: PlanPoint,b: PlanPoint,c: PlanPoint) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const near = (a: PlanPoint,b: PlanPoint) => Math.hypot(a[0]-b[0],a[1]-b[1]) <= EPS;
const onSegment = (p: PlanPoint,a: PlanPoint,b: PlanPoint) => Math.abs(cross(a,b,p)) <= EPS && p[0]>=Math.min(a[0],b[0])-EPS && p[0]<=Math.max(a[0],b[0])+EPS && p[1]>=Math.min(a[1],b[1])-EPS && p[1]<=Math.max(a[1],b[1])+EPS;
function intersects(a: PlanPoint,b: PlanPoint,c: PlanPoint,d: PlanPoint) {
  const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
  return (x>EPS&&y< -EPS||x< -EPS&&y>EPS)&&(z>EPS&&w< -EPS||z< -EPS&&w>EPS) || onSegment(c,a,b)||onSegment(d,a,b)||onSegment(a,c,d)||onSegment(b,c,d);
}
/** Implicitly closed simple ring; adjacent collinear forward segments are allowed. */
export function validateMetricRing(ring: readonly PlanPoint[], label: string): number {
  if(ring.length<3||ring.length>2048||ring.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||Math.abs(v)>100000)))throw Error(`${label}: invalid metric ring`);
  let twice=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],c=ring[(i+2)%ring.length];
    if(near(a,b)||onSegment(c,a,b)||onSegment(a,b,c))throw Error(`${label}: overlapping or zero-length edge`);
    twice+=(a[0]-ring[0][0])*(b[1]-ring[0][1])-(b[0]-ring[0][0])*(a[1]-ring[0][1]);
    for(let j=i+2;j<ring.length;j++){
      if(i===0&&j===ring.length-1)continue;
      if(intersects(a,b,ring[j],ring[(j+1)%ring.length]))throw Error(`${label}: self-intersecting ring`);
    }
  }
  const area=Math.abs(twice)/2;
  if(area<=EPS)throw Error(`${label}: zero area`);
  return area;
}
export function containsMetricPoint(ring: readonly PlanPoint[], p: PlanPoint): boolean {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];
    if(onSegment(p,a,b))return true;
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
/** Measured coordinates must not be rescaled to match a marketing floor-area figure. */
export function metricPlanScale(): 1 { return 1; }

/** Three.js Shape holes must lie strictly inside the simple floor polygon. */
export function containsMetricOpening(ring: readonly PlanPoint[], opening: readonly number[]): boolean {
  const [x0,z0,x1,z1]=opening;
  if(opening.length!==4||!opening.every(Number.isFinite)||x1-x0<=2*EPS||z1-z0<=2*EPS)return false;
  const corners: PlanPoint[]=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  if(!corners.every(p=>containsMetricPoint(ring,p)))return false;
  // Checking corners alone misses exterior notches in concave floor plans.
  // Touching the outer boundary is also invalid for an interior triangulation hole.
  for(let i=0;i<ring.length;i++)for(let j=0;j<4;j++){
    if(intersects(ring[i],ring[(i+1)%ring.length],corners[j],corners[(j+1)%4]))return false;
  }
  return true;
}
