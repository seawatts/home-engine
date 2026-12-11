import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePublicCatalog} from '../scripts/public-catalog.mjs';
const asset={state:'bundled',url:'/engine-assets/fixture-aaaaaaaaaaaa.jpg',sha256:'a'.repeat(64),bytes:24,source:'https://dl.polyhaven.org/fixture.jpg',sourceSha256:'a'.repeat(64),sourceBytes:24,compression:'none',license:'fixture license',sourcePage:'https://polyhaven.com/fixture'};
const fixture={schemaVersion:1,assets:{fixture:asset}};
const serialize=value=>JSON.stringify(value,null,2);
const raw=serialize(fixture);
test('exact prepare-assets catalog shape is accepted',()=>{
 assert.deepEqual(parsePublicCatalog(raw),fixture);
 assert.deepEqual(parsePublicCatalog(serialize({schemaVersion:1,assets:{alpha:asset,zeta:asset}})).assets,{alpha:asset,zeta:asset});
});
test('extra root and per-asset metadata are rejected',()=>{
 assert.throws(()=>parsePublicCatalog(serialize({...fixture,private:'synthetic'})),/Unexpected public catalog/);
 assert.throws(()=>parsePublicCatalog(serialize({...fixture,assets:{fixture:{...asset,private:'synthetic'}}})),/Unexpected public catalog/);
});
test('duplicate keys and noncanonical serialization are rejected',()=>{
 for(const invalid of [raw.replace('"schemaVersion": 1','"schemaVersion": 1, "schemaVersion": 1'),raw.replace('"state": "bundled"','"state": "synthetic", "state": "bundled"'),raw+'\n',JSON.stringify(fixture),raw.replace('fixture license','fixture\\u0020license')]) assert.throws(()=>parsePublicCatalog(invalid),/Unexpected public catalog/);
});
test('missing, nested, invalid numeric and fallback fields fail closed',()=>{
 for(const bad of [{...asset,license:undefined},{...asset,license:{private:'synthetic'}},{...asset,bytes:-1},{...asset,sourceBytes:1.5},{...asset,state:'fallback'}]) assert.throws(()=>parsePublicCatalog(serialize({...fixture,assets:{fixture:bad}})),/Invalid catalog asset/);
 for(const assets of [[],{},null]) assert.throws(()=>parsePublicCatalog(serialize({schemaVersion:1,assets})),/Invalid asset catalog/);
});
