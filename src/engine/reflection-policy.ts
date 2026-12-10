export type ProbeAnchor = { id:string; floor:number; x:number; z:number; y:number };
export const PROBE_SETTLE_MS=750;
export const PROBE_COOLDOWN_MS=2500;
export const PROBE_MOVE_TOLERANCE=.08;
export function nearestProbe(anchors:readonly ProbeAnchor[],floor:number,x:number,z:number):ProbeAnchor|null{
 let best:ProbeAnchor|null=null,dist=Infinity;
 for(const anchor of anchors){if(anchor.floor!==floor)continue;const d=(anchor.x-x)**2+(anchor.z-z)**2;if(d<dist){best=anchor;dist=d}}
 return best
}
export function canCapture(now:number,stationarySince:number,lastCapture:number,dirty:boolean){
 return dirty&&now-stationarySince>=PROBE_SETTLE_MS&&now-lastCapture>=PROBE_COOLDOWN_MS
}
