import fs from 'node:fs/promises';
import path from 'node:path';
import {hash,approvedURL,fetchAsset,validateAsset} from './asset-utils.mjs';
import {optimizeGLB,verifySource} from './optimize-glb.mjs';
const dir='public/engine-assets',strict=process.argv.includes('--strict');await fs.mkdir(dir,{recursive:true});
const lock=JSON.parse(await fs.readFile('assets.lock.json','utf8'));
if(lock.schemaVersion!==1||!lock.assets||!Object.keys(lock.assets).length)throw Error('Invalid asset lock');
const specs=Object.entries(lock.assets).map(([key,entry])=>({key,...entry,kind:entry.source.split('.').at(-1)}));
for(const s of specs){if(!/^[A-Za-z0-9_]+$/.test(s.key)||!['jpg','hdr','glb'].includes(s.kind)||!Number.isSafeInteger(s.bytes)||s.bytes<=0||!/^[a-f0-9]{64}$/.test(s.sha256)||!s.license)throw Error('Invalid locked asset '+s.key);approvedURL(s.source)}
const rows={};let cursor=0;
// Always verify downloaded bytes against the checked-in lock. Do not trust an unpinned CDN fallback.
async function worker(){while(cursor<specs.length){const s=specs[cursor++];try{
 const source=await fetchAsset(s.source,s.kind);verifySource(source,s,hash);
 let result={bytes:source,compression:'none'};
 if(s.kind==='glb'){try{result=await optimizeGLB(source)}catch(e){result={bytes:source,compression:'original (conversion fallback)'};console.warn('MESHOPT_FALLBACK',s.key,String(e.message??e))}}
 const sha256=hash(result.bytes),name=s.key+'-'+sha256.slice(0,12)+'.'+s.kind;
 await fs.writeFile(path.join(dir,name),result.bytes);
 rows[s.key]={state:'bundled',url:'/engine-assets/'+name,sha256,bytes:result.bytes.length,source:s.source,sourceSha256:s.sha256,sourceBytes:s.bytes,compression:result.compression,license:s.license,sourcePage:s.sourcePage};
 console.log('ASSET_OK',s.key,s.bytes,'->',result.bytes.length,result.compression)
 }catch(e){rows[s.key]={state:'fallback',reason:String(e.message??e),license:s.license,sourcePage:s.sourcePage};console.warn('ASSET_FALLBACK',s.key,rows[s.key].reason)}}}
await Promise.all(Array.from({length:3},worker));
const ordered=Object.fromEntries(Object.keys(rows).sort().map(k=>[k,rows[k]]));
await fs.writeFile(path.join(dir,'catalog.json.tmp'),JSON.stringify({schemaVersion:1,assets:ordered},null,2));await fs.rename(path.join(dir,'catalog.json.tmp'),path.join(dir,'catalog.json'));
await fs.mkdir(dir+'/basis',{recursive:true});for(const file of ['basis_transcoder.js','basis_transcoder.wasm'])await fs.copyFile('node_modules/three/examples/jsm/libs/basis/'+file,dir+'/basis/'+file);
const count=Object.values(rows).filter(x=>x.state==='bundled').length;console.log('ASSET_SUMMARY',count,'/',specs.length,'bundled; bytes',Object.values(rows).reduce((a,x)=>a+(x.bytes??0),0));
if(strict&&count!==specs.length){console.error('Strict asset build failed; locked assets missing.');process.exitCode=1}
