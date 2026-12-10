import {createHash} from 'node:crypto';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const allowed=new Set(['api.polyhaven.com','dl.polyhaven.org','raw.githubusercontent.com','cdn.jsdelivr.net']);
export function approvedURL(value){const u=new URL(value);if(u.protocol!=='https:'||!allowed.has(u.hostname)||u.username||u.password||u.port)throw Error('Unapproved asset origin');return u.href}
export function validateAsset(bytes,kind){
 if(kind==='jpg'){if(bytes.length<20||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error('Invalid JPEG envelope');return}
 if(kind==='hdr'){const start=bytes.subarray(0,64).toString('ascii');if(!start.startsWith('#?RADIANCE')&&!start.startsWith('#?RGBE'))throw Error('Invalid HDR header');return}
 if(kind!=='glb'||bytes.length<20||bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB header');
 const length=bytes.readUInt32LE(12);if(length>bytes.length-20||bytes.toString('ascii',16,20)!=='JSON')throw Error('Invalid GLB JSON chunk');
 const doc=JSON.parse(bytes.subarray(20,20+length).toString('utf8'));if(doc.asset?.version!=='2.0')throw Error('Invalid glTF version');
 if([...(doc.buffers??[]),...(doc.images??[])].some(x=>x.uri&&!x.uri.startsWith('data:')))throw Error('External dependency in GLB');
}
export async function fetchAsset(url,kind,fetcher=fetch){
 const res=await fetcher(approvedURL(url),{redirect:'error',signal:AbortSignal.timeout(20000)});if(!res.ok||!res.body)throw Error('HTTP '+res.status);
 const cap=kind==='glb'?30*1024**2:6*1024**2;if(Number(res.headers.get('content-length')??0)>cap)throw Error('Asset too large');
 const reader=res.body.getReader(),chunks=[];let length=0;try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>cap)throw Error('Asset too large');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 const bytes=Buffer.concat(chunks);validateAsset(bytes,kind);return bytes;
}
