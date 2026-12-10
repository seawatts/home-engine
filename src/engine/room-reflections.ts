import {
 Box3,CubeCamera,HalfFloatType,LinearMipmapLinearFilter,Mesh,MeshStandardMaterial,Object3D,PMREMGenerator,
 Scene,Vector3,WebGLCubeRenderTarget,WebGLRenderer,type Material,type WebGLRenderTarget
} from 'three';
import {nearestProbe,canCapture,PROBE_MOVE_TOLERANCE,type ProbeAnchor} from './reflection-policy.ts';

/** One cached, prefiltered room capture. No screen-space tracing or diffuse GI.
 * Material clones are local to selected meshes, so shared materials in other rooms are not modified.
 * Capture is rate-limited, movement-gated, and only enabled in Ultra walk mode.
 */
export class RoomReflections{
 private anchor:ProbeAnchor|null=null;
 private dirty=true;
 private failed=false;
 private disposed=false;
 private lastCapture=-Infinity;
 private stationarySince=0;
 private lastPosition=new Vector3(Infinity,Infinity,Infinity);
 private target:WebGLRenderTarget|null=null;
 private overrides:{mesh:Mesh;original:Material|Material[];clones:MeshStandardMaterial[]}[]=[];
 private generator:PMREMGenerator|null=null;
 private state='';
 private renderer:WebGLRenderer;
 private scene:Scene;
 private floors:Object3D[];
 private anchors:ProbeAnchor[];
 private sky:Object3D;
 private report:(status:string)=>void;
 constructor(renderer:WebGLRenderer,scene:Scene,floors:Object3D[],anchors:ProbeAnchor[],sky:Object3D,report:(status:string)=>void){
  this.renderer=renderer;this.scene=scene;this.floors=floors;this.anchors=anchors;this.sky=sky;this.report=report;
 }
 private status(s:string){if(this.state!==s){this.state=s;this.report(s)}}
 private restore(){
  for(const item of this.overrides){item.mesh.material=item.original;for(const clone of item.clones)clone.dispose()}
  this.overrides=[];
  this.target?.dispose();this.target=null;
 }
 invalidate(){this.dirty=true;this.restore();this.stationarySince=0}
 update(now:number,position:Vector3,floor:number|'all',enabled:boolean){
  if(this.disposed)return;
  if(!enabled||floor==='all'){if(this.anchor||this.target){this.restore();this.anchor=null;this.dirty=true}this.stationarySince=now;this.lastPosition.copy(position);this.status('Off · Ultra walkthrough only');return}
  if(this.failed){this.status('Unavailable · global HDR fallback');return}
  const anchor=nearestProbe(this.anchors,floor,position.x,position.z);
  if(!anchor){this.status('No room anchor · global HDR fallback');return}
  if(this.anchor?.id!==anchor.id){this.restore();this.anchor=anchor;this.dirty=true;this.stationarySince=now}
  if(!Number.isFinite(this.lastPosition.x)||position.distanceTo(this.lastPosition)>PROBE_MOVE_TOLERANCE){this.lastPosition.copy(position);this.stationarySince=now}
  if(!this.dirty)return;
  this.status('Waiting for stationary room capture');
  if(!canCapture(now,this.stationarySince,this.lastCapture,this.dirty))return;
  this.lastCapture=now;
  try{
   if(!this.renderer.extensions.has('EXT_color_buffer_float'))throw Error('Float render targets unsupported');
   this.capture(anchor);
   this.dirty=false;
   this.status('Local probe · '+anchor.id+' · '+this.overrides.length+' reflective meshes');
  }catch(e){this.restore();this.failed=true;this.status('Unavailable · global HDR fallback');console.warn('Room reflection capture fallback',e)}
 }
 private capture(anchor:ProbeAnchor){
  this.restore();
  const position=new Vector3(anchor.x,anchor.y,anchor.z),skyPosition=this.sky.position.clone();
  const cubeTarget=new WebGLCubeRenderTarget(128,{type:HalfFloatType,generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  const camera=new CubeCamera(.08,155,cubeTarget);camera.position.copy(position);
  const priorTarget=this.renderer.getRenderTarget(),priorShadow=this.renderer.shadowMap.needsUpdate;
  try{
   this.sky.position.copy(position);
   this.scene.updateMatrixWorld(true);
   // Use the scene's existing environment during capture, preventing recursive reflection feedback.
   camera.update(this.renderer,this.scene);
   this.generator??=new PMREMGenerator(this.renderer);
   this.target=this.generator.fromCubemap(cubeTarget.texture);
  }finally{
   this.sky.position.copy(skyPosition);
   this.renderer.setRenderTarget(priorTarget);
   this.renderer.shadowMap.needsUpdate=priorShadow;
   cubeTarget.dispose();
  }
  const floor=this.floors[anchor.floor];if(!floor||!this.target)return;
  const bounds=new Box3(),center=new Vector3(),size=new Vector3();
  floor.updateWorldMatrix(true,true);
  floor.traverse(obj=>{
   if(!(obj instanceof Mesh)||obj.userData.bakedLightmap)return;
   const source=Array.isArray(obj.material)?obj.material:[obj.material];
   if(!source.some(m=>m instanceof MeshStandardMaterial&&!m.envMap&&m.roughness<.6))return;
   bounds.setFromObject(obj);bounds.getCenter(center);bounds.getSize(size);
   // Avoid applying a single room cubemap to floors or other large, room-spanning surfaces.
   if(!Number.isFinite(size.lengthSq())||size.x>4||size.z>4||nearestProbe(this.anchors,anchor.floor,center.x,center.z)?.id!==anchor.id)return;
   const clones:MeshStandardMaterial[]=[];
   const replacements=source.map(m=>{
    if(!(m instanceof MeshStandardMaterial)||m.envMap||m.roughness>=.6)return m;
    const clone=m.clone();clone.envMap=this.target!.texture;clone.envMapIntensity=.65;clone.needsUpdate=true;clones.push(clone);return clone;
   });
   if(clones.length){
    this.overrides.push({mesh:obj,original:obj.material,clones});
    obj.material=Array.isArray(obj.material)?replacements:replacements[0];
   }
  });
 }
 dispose(){this.disposed=true;this.restore();this.generator?.dispose();this.generator=null}
}
