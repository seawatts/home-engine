import fs from 'node:fs/promises';
import path from 'node:path';
import {verifyBuiltAsset} from './built-asset.mjs';
import {verifyAssetOutput} from './asset-output.mjs';
import {verifyPublicOutput} from './public-output.mjs';
import {verifyBasisOutput} from './basis-output.mjs';
import {parsePublicCatalog} from './public-catalog.mjs';

const root=process.cwd();
const dist=path.join(root,'dist');
const output=path.join(root,'.vercel','output');
await verifyPublicOutput(dist);
const lock=JSON.parse(await fs.readFile(path.join(root,'assets.lock.json'),'utf8'));
const catalog=parsePublicCatalog(await fs.readFile(path.join(dist,'engine-assets','catalog.json'),'utf8'));
if(lock.schemaVersion!==1||catalog.schemaVersion!==1||!lock.assets||!catalog.assets)throw Error('Invalid asset catalog');
if(Object.keys(catalog.assets).length!==Object.keys(lock.assets).length)throw Error('Unexpected catalog entries');
await verifyAssetOutput(path.join(dist,'engine-assets'),catalog.assets);
await verifyBasisOutput(path.join(dist,'engine-assets','basis'),path.join(root,'node_modules','three','examples','jsm','libs','basis'));
for(const [id,source] of Object.entries(lock.assets)){
 const a=catalog.assets[id];
 if(a?.state!=='bundled'||a.sourceSha256!==source.sha256||!/^\/engine-assets\/[A-Za-z0-9_]+-[0-9a-f]{12}\.(jpg|hdr|glb)$/.test(a.url??''))throw Error('Missing or unverified asset: '+id);
 const bytes=await fs.readFile(path.join(dist,a.url.slice(1)));
 verifyBuiltAsset(id,source,a,bytes);
}
await fs.access(path.join(dist,'index.html'));
async function checkFiles(dir){for(const item of await fs.readdir(dir,{withFileTypes:true})){if(item.isSymbolicLink()||/^(private|\.env(?:\..*)?)$/i.test(item.name))throw Error('Private file or symlink in public output: '+item.name);if(item.isDirectory())await checkFiles(path.join(dir,item.name));else if(!item.isFile())throw Error('Unexpected build output: '+item.name)}}
await checkFiles(dist);
const config={version:3,routes:[{src:'^/engine-assets/catalog\\.json$',headers:{'cache-control':'public, max-age=0, must-revalidate'},continue:true},{src:'^/engine-assets/[A-Za-z0-9_]+-[0-9a-f]{12}\\.(jpg|hdr|glb)$',headers:{'cache-control':'public, max-age=31536000, immutable'},continue:true},{handle:'filesystem'}]};
await fs.rm(output,{recursive:true,force:true});
await fs.mkdir(output,{recursive:true});
await fs.cp(dist,path.join(output,'static'),{recursive:true});
await fs.writeFile(path.join(output,'config.json'),JSON.stringify(config,null,2)+'\n');
console.log('Verified static output staged at .vercel/output. No cloud build or functions.');
