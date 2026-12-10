import { CanvasTexture, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, Box3, Vector3 } from 'three';

/** A deliberately cheap approximation of local indirect occlusion, not a GI bake.
 * One instanced draw per visible floor. World-space bounds are measured after placement.
 * The floor decals are rebuilt when a real glTF replaces its procedural stand-in.
 */
type ContactEntity = { id: string; kind: string; args: unknown[] };
const supported = new Set(['sofa','chair','table','bed','plant','lamp','fireplace']);
export function createContactShadows(groups: Group[], registry: Map<string,Object3D>, specs: ContactEntity[], elevations: number[]) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d'); if (!ctx) throw Error('Contact texture unavailable');
  const gradient = ctx.createRadialGradient(64,64,8,64,64,64);
  gradient.addColorStop(0,'rgba(28,22,17,0.52)'); gradient.addColorStop(.43,'rgba(28,22,17,0.28)'); gradient.addColorStop(1,'rgba(28,22,17,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0,0,128,128);
  const texture = new CanvasTexture(canvas);
  const geo = new PlaneGeometry(1,1); geo.rotateX(-Math.PI/2);
  const mat = new MeshBasicMaterial({color:new Color('#ffffff'),map:texture,transparent:true,depthWrite:false,opacity:.7,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,toneMapped:false});
  const dummy = new Object3D(), bounds = new Box3(), center = new Vector3(), size = new Vector3();
  const meshes:InstancedMesh[] = [];
  function rebuild(){
    for(const mesh of meshes){mesh.removeFromParent();mesh.dispose()}
    meshes.length=0;let count=0;
    for(let floor=0;floor<groups.length;floor++){
      const group=groups[floor], entries=specs.filter(e=>supported.has(e.kind)&&e.args[0]===floor&&registry.has(e.id));
      if(!entries.length)continue;
      group.updateWorldMatrix(true,true);
      const mesh=new InstancedMesh(geo,mat,entries.length);mesh.name='contact-shadows';mesh.renderOrder=2;mesh.frustumCulled=false;
      let i=0;
      for(const e of entries){const obj=registry.get(e.id)!;bounds.setFromObject(obj);bounds.getSize(size);bounds.getCenter(center);
        if(!Number.isFinite(size.lengthSq())||size.x<.05||size.z<.05||size.x>5||size.z>5||bounds.min.y>elevations[floor]+.20)continue;
        dummy.position.copy(group.worldToLocal(new Vector3(center.x,elevations[floor]+.012,center.z)));
        dummy.rotation.set(0,0,0);dummy.scale.set(size.x+.44,1,size.z+.44);dummy.updateMatrix();mesh.setMatrixAt(i++,dummy.matrix)
      }
      mesh.count=i;mesh.instanceMatrix.needsUpdate=true;group.add(mesh);meshes.push(mesh);count+=i
    }
    return count
  }
  return {rebuild,setStrength(value:number){mat.opacity=Math.max(0,Math.min(1,value))},dispose(){for(const mesh of meshes){mesh.removeFromParent();mesh.dispose()}geo.dispose();mat.dispose();texture.dispose()}};
}
