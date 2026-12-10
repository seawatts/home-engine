import fs from 'node:fs/promises';
import path from 'node:path';
import {hash,approvedURL,fetchAsset,validateAsset} from './asset-utils.mjs';
const dir='public/engine-assets',strict=process.argv.includes('--strict');await fs.mkdir(dir,{recursive:true});
const root='https://dl.polyhaven.org/file/ph-assets/',licensePH='CC0-1.0 (Poly Haven)';
const texture=(key,asset,map,res='2k')=>({key,asset,map,res,kind:'jpg',license:licensePH,sourcePage:'https://polyhaven.com/a/'+asset});
const specs=[
 texture('floor','wood_floor','diff'),texture('floorNormal','wood_floor','nor_gl'),texture('floorRoughness','wood_floor','rough'),
 texture('plasterNormal','painted_plaster_wall','nor_gl'),texture('plasterRoughness','painted_plaster_wall','rough'),
 {key:'hdr',asset:'kloppenheim_05_puresky',res:'1k',kind:'hdr',license:licensePH,sourcePage:'https://polyhaven.com/a/kloppenheim_05_puresky'},
 ...[
 ['SheenChair','Wayfair LLC / Eric Chadwick, CC0-1.0'],
 ['SheenWoodLeatherSofa','Darmstadt Graphics Group / Eric Chadwick, CC BY 4.0; original Fran Calvente, CC0'],
 ['DiffuseTransmissionPlant','Darmstadt Graphics Group / Eric Chadwick, CC BY 4.0; original Rico Cilliers, CC0']
 ].map(([key,license])=>({key,kind:'glb',license,sourcePage:'https://github.khronos.org/glTF-Assets/'}))
];
const cache=new Map(),rows={};let prior={};try{const p=JSON.parse(await fs.readFile(dir+'/catalog.json','utf8'));if(p.schemaVersion===1)prior=p.assets??{}}catch{}
async function meta(asset){if(!cache.has(asset))cache.set(asset,(async()=>{try{const r=await fetch('https://api.polyhaven.com/files/'+asset,{signal:AbortSignal.timeout(8000),redirect:'error'});return r.ok?await r.json():null}catch{return null}})());return cache.get(asset)}
async function candidates(s){
 if(s.kind==='glb'){const base='Models/'+s.key+'/glTF-Binary/'+s.key+'.glb';return ['https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/'+base,'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/'+base]}
 const m=await meta(s.asset);if(s.kind==='hdr')return [...new Set([m?.hdr?.[s.res]?.hdr?.url,root+'HDRIs/hdr/'+s.res+'/'+s.asset+'_'+s.res+'.hdr'].filter(Boolean))];
 return [...new Set([m?.[s.map]?.[s.res]?.jpg?.url,root+'Textures/jpg/'+s.res+'/'+s.asset+'/'+s.asset+'_'+s.map+'_'+s.res+'.jpg',m?.[s.map]?.['1k']?.jpg?.url].filter(Boolean))];
}
async function reuse(s){const p=prior[s.key];if(p?.state!=='bundled'||!p.url?.startsWith('/engine-assets/')||!/^[a-zA-Z0-9_]+-[0-9a-f]{12}\.(jpg|hdr|glb)$/.test(path.basename(p.url)))return null;try{const b=await fs.readFile(path.join(dir,path.basename(p.url)));validateAsset(b,s.kind);if(hash(b)!==p.sha256||b.length!==p.bytes)return null;approvedURL(p.source);return {...p,license:s.license,sourcePage:s.sourcePage}}catch{return null}}
let cursor=0;
async function worker(){while(cursor<specs.length){const s=specs[cursor++];const old=await reuse(s);if(old){rows[s.key]=old;console.log('ASSET_CACHE',s.key,old.bytes);continue}
 let last='No available URL';for(const source of await candidates(s)){try{const b=await fetchAsset(source,s.kind),sha256=hash(b),name=s.key+'-'+sha256.slice(0,12)+'.'+s.kind;await fs.writeFile(path.join(dir,name),b);rows[s.key]={state:'bundled',url:'/engine-assets/'+name,sha256,bytes:b.length,source,license:s.license,sourcePage:s.sourcePage};console.log('ASSET_OK',s.key,b.length,sha256.slice(0,12));break}catch(e){last=String(e.message??e)}}if(!rows[s.key]){rows[s.key]={state:'fallback',reason:last,license:s.license,sourcePage:s.sourcePage};console.warn('ASSET_FALLBACK',s.key,last)}}}
await Promise.all(Array.from({length:3},worker));const ordered=Object.fromEntries(Object.keys(rows).sort().map(k=>[k,rows[k]]));
await fs.writeFile(path.join(dir,'catalog.json.tmp'),JSON.stringify({schemaVersion:1,assets:ordered},null,2));await fs.rename(path.join(dir,'catalog.json.tmp'),path.join(dir,'catalog.json'));
await fs.mkdir(dir+'/basis',{recursive:true});for(const file of ['basis_transcoder.js','basis_transcoder.wasm'])await fs.copyFile('node_modules/three/examples/jsm/libs/basis/'+file,dir+'/basis/'+file);
const count=Object.values(rows).filter(x=>x.state==='bundled').length;console.log('ASSET_SUMMARY',count,'/',specs.length,'bundled; bytes',Object.values(rows).reduce((a,x)=>a+(x.bytes??0),0));
if(strict&&count!==specs.length){console.error('Strict asset build failed; missing assets remain.');process.exitCode=1}
