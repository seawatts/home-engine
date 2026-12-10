import {Box3,Vector3,type Object3D,type WebGLRenderer} from 'three';
import {localAsset} from './catalog.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
export type Request={g:Object3D;id:string;w:number;h:number;d:number};
const names=new Set(['SheenWoodLeatherSofa','SheenChair','DiffuseTransmissionPlant']);
export class AssetManager{
 private loader=new GLTFLoader();private cache=new Map<string,Promise<Object3D>>();private ktx:KTX2Loader|null=null;
 constructor(r:WebGLRenderer){this.loader.setMeshoptDecoder(MeshoptDecoder);try{this.ktx=new KTX2Loader().setTranscoderPath('/engine-assets/basis/').detectSupport(r);this.loader.setKTX2Loader(this.ktx)}catch(e){console.warn('KTX2 unsupported',e)}}
 private get(id:string){if(!names.has(id))return Promise.reject(Error('Unknown asset '+id));if(!this.cache.has(id)){const pending=localAsset(id).then(url=>{if(!url)throw Error('Asset not packaged: '+id);return this.loader.loadAsync(url)}).then(g=>g.scene);this.cache.set(id,pending);pending.catch(()=>this.cache.delete(id))}return this.cache.get(id)!}
 private fit(src:Object3D,q:Request){const root=src.clone(true);root.updateMatrixWorld(true);const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3());if(Math.min(size.x,size.y,size.z)<.001||!Number.isFinite(size.lengthSq()))throw Error('Invalid bounds');root.scale.multiplyScalar(Math.min(q.w/size.x,q.h/size.y,q.d/size.z));root.updateMatrixWorld(true);bounds.setFromObject(root);const center=bounds.getCenter(new Vector3());root.position.x-=center.x;root.position.y-=bounds.min.y;root.position.z-=center.z;root.traverse(o=>{if('isMesh' in o){o.castShadow=true;o.receiveShadow=true}});return root}
 async load(queue:Request[],progress:(l:number,f:number,t:number)=>void,changed:()=>void){let loaded=0,failed=0,cursor=0;const ids=[...new Set(queue.map(q=>q.id))];const worker=async()=>{while(cursor<ids.length){const id=ids[cursor++],batch=queue.filter(q=>q.id===id);try{const src=await this.get(id);for(const q of batch){try{const root=this.fit(src,q);q.g.clear();q.g.add(root);loaded++;changed()}catch(e){failed++;console.warn(e)}}}catch(e){failed+=batch.length;console.warn('Asset fallback',id,e)}progress(loaded,failed,queue.length)}};await Promise.all(Array.from({length:Math.min(2,ids.length)},worker))}
 dispose(){this.ktx?.dispose();this.cache.clear()}
}