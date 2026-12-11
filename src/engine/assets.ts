import {Box3,Vector3,Mesh,Texture,type Material,type BufferGeometry,type Object3D,type WebGLRenderer} from 'three';
import {localAsset} from './catalog.ts';
import {AssetResidency,type AssetLease} from './asset-residency.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
export type Request={g:Object3D;id:string;w:number;h:number;d:number};
const names=new Set(['SheenWoodLeatherSofa','SheenChair','DiffuseTransmissionPlant']);

// Each packaged static GLB is decoded independently; clones of that source share its GPU resources.
function disposeSource(source:Object3D){
 const geometries=new Set<BufferGeometry>(),materials=new Set<Material>(),textures=new Set<Texture>();
 source.traverse(o=>{
  if(!(o instanceof Mesh))return;
  geometries.add(o.geometry);
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   materials.add(m);
   for(const value of Object.values(m))if(value instanceof Texture)textures.add(value);
  }
 });
 for(const texture of textures)texture.dispose();
 for(const material of materials)material.dispose();
 for(const geometry of geometries)geometry.dispose();
}
export class AssetManager{
 private loader=new GLTFLoader();
 private cache=new AssetResidency<Object3D>(async id=>{
  if(!names.has(id))throw Error('Unknown asset '+id);
  const url=await localAsset(id);if(!url)throw Error('Asset not packaged: '+id);
  return (await this.loader.loadAsync(url)).scene;
 },disposeSource);
 private instances=new Map<Object3D,{root:Object3D;fallback:Object3D[];lease:AssetLease<Object3D>}>();
 private ktx:KTX2Loader|null=null;
 private disposed=false;
 get residentSources(){return this.cache.size}
 constructor(r:WebGLRenderer){this.loader.setMeshoptDecoder(MeshoptDecoder);try{this.ktx=new KTX2Loader().setTranscoderPath('/engine-assets/basis/').detectSupport(r);this.loader.setKTX2Loader(this.ktx)}catch(e){console.warn('KTX2 unsupported',e)}}
 private fit(src:Object3D,q:Request){const root=src.clone(true);root.updateMatrixWorld(true);const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3());if(Math.min(size.x,size.y,size.z)<.001||!Number.isFinite(size.lengthSq()))throw Error('Invalid bounds');root.scale.multiplyScalar(Math.min(q.w/size.x,q.h/size.y,q.d/size.z));root.updateMatrixWorld(true);bounds.setFromObject(root);const center=bounds.getCenter(new Vector3());root.position.x-=center.x;root.position.y-=bounds.min.y;root.position.z-=center.z;root.traverse(o=>{if('isMesh' in o){o.castShadow=true;o.receiveShadow=true}});return root}
 private async install(q:Request){
  if(this.disposed) return false;
  if(this.instances.has(q.g))return true;
  const lease=await this.cache.acquire(q.id);
  try{
   if(this.disposed){lease.release();return false}
   if(this.instances.has(q.g)){lease.release();return true}
   const root=this.fit(lease.value,q),fallback=[...q.g.children];
   q.g.clear();q.g.add(root);
   this.instances.set(q.g,{root,fallback,lease});
   return true;
  }catch(e){lease.release();throw e}
 }
 /** Caller must first restore any temporary reflection material overrides. */
 unload(g:Object3D){
  const instance=this.instances.get(g);if(!instance)return false;
  g.remove(instance.root);for(const child of instance.fallback)g.add(child);
  this.instances.delete(g);instance.lease.release();return true;
 }
 async load(queue:Request[],progress:(l:number,f:number,t:number)=>void,changed:()=>void){
  let loaded=0,failed=0,cursor=0;
  const ids=[...new Set(queue.map(q=>q.id))];
  const worker=async()=>{while(cursor<ids.length){
   const id=ids[cursor++],batch=queue.filter(q=>q.id===id);
   for(const q of batch){
    let ok=false;try{ok=await this.install(q)}catch(e){console.warn('Asset fallback',id,e)}
    if(ok){loaded++;changed()}else failed++;
   }
   progress(loaded,failed,queue.length);
  }};
  await Promise.all(Array.from({length:Math.min(2,ids.length)},worker));
 }
 dispose(){this.disposed=true;for(const g of this.instances.keys())this.unload(g);this.ktx?.dispose()}
}
