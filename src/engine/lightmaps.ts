import {DataTexture,RGBAFormat,UnsignedByteType,LinearFilter,NoColorSpace,Float32BufferAttribute,MeshStandardMaterial,type Mesh,type BufferGeometry} from 'three';
import type {LightmapSet,SurfaceMap} from './lightmap-bake.ts';
export type BakeTarget={floorId:string;floor:number;kind:'floor'|'ceiling';mesh:Mesh<BufferGeometry,MeshStandardMaterial>;offsetZ:number};
type Entry={floor:number;material:MeshStandardMaterial;source:MeshStandardMaterial;texture:DataTexture};
function textureFor(map:SurfaceMap){
 const {width,height,rgb}=map;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>8||height>8||!Array.isArray(rgb)||rgb.length!==width*height*3||!rgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw Error('Malformed lightmap pixels');
 const data=new Uint8Array(width*height*4);
 for(let i=0;i<width*height;i++){data[i*4]=rgb[i*3];data[i*4+1]=rgb[i*3+1];data[i*4+2]=rgb[i*3+2];data[i*4+3]=255;}
 const tex=new DataTexture(data,width,height,RGBAFormat,UnsignedByteType);
 tex.colorSpace=NoColorSpace;tex.channel=1;tex.flipY=false;tex.minFilter=LinearFilter;tex.magFilter=LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;return tex;
}
/** The geometry has UV0 for repeating material maps. UV1 maps world X/Z to the floor-local baked grid. */
export function bindLightmaps(set:LightmapSet,targets:readonly BakeTarget[],propertyId:string){
 if(set.schemaVersion!==1||set.propertyId!==propertyId||!Array.isArray(set.floors))throw Error('Lightmap property mismatch');
 const entries:Entry[]=[];
 try{for(const target of targets){
 const floor=set.floors.find(f=>f.id===target.floorId);if(!floor)throw Error('Missing lightmap floor');
 const map=floor[target.kind],b=map.bounds;
 if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=b[0]||b[3]<=b[1])throw Error('Invalid lightmap bounds');
 const pos=target.mesh.geometry.attributes.position,uv=new Float32Array(pos.count*2);
 for(let i=0;i<pos.count;i++){uv[i*2]=(pos.getX(i)-b[0])/(b[2]-b[0]);uv[i*2+1]=(-pos.getY(i)+target.offsetZ-b[1])/(b[3]-b[1]);}
 const texture=textureFor(map),source=target.mesh.material,material=source.clone();
 target.mesh.geometry.setAttribute('uv1',new Float32BufferAttribute(uv,2));
 material.lightMap=texture;material.lightMapIntensity=0;material.needsUpdate=true;
 target.mesh.material=material;target.mesh.userData.bakedLightmap=true;entries.push({floor:target.floor,material,source,texture});
 }}catch(e){for(const [i,item] of entries.entries()){targets[i].mesh.material=item.source;delete targets[i].mesh.userData.bakedLightmap;item.material.dispose();item.texture.dispose()}throw e;}
 return {
 count:entries.length,
 // The original map/normal/roughness slots can change as scanned textures arrive.
 sync(){for(const {source,material} of entries){material.map=source.map;material.normalMap=source.normalMap;material.normalScale.copy(source.normalScale);material.roughnessMap=source.roughnessMap;material.needsUpdate=true}},
 apply(daylight:number,originalPaint:readonly boolean[]){let active=0;for(const item of entries){const strength=originalPaint[item.floor]?Math.max(0,Math.min(1,daylight)):0;item.material.lightMapIntensity=strength;if(strength>0)active++}return active;}
 };
}
