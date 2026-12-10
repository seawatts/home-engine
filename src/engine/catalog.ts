export type CatalogEntry={state:'bundled'|'fallback';url?:string;sha256?:string;bytes?:number;source?:string;license:string;sourcePage?:string;reason?:string};
export type Catalog=Record<string,CatalogEntry>;
let pending:Promise<Catalog>|null=null;
export function getCatalog():Promise<Catalog>{if(!pending)pending=fetch('/engine-assets/catalog.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json()}).then(x=>{if(x.schemaVersion!==1||!x.assets||typeof x.assets!=='object')throw Error('Invalid catalog');return x.assets as Catalog}).catch(()=>({}));return pending}
export async function localAsset(key:string){const entry=(await getCatalog())[key];if(entry?.state!=='bundled'||typeof entry.url!=='string'||!/^\/engine-assets\/[a-zA-Z0-9_]+-[0-9a-f]{12}\.(jpg|hdr|glb)$/.test(entry.url))return null;return entry.url}
