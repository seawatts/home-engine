import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {hash} from '../scripts/asset-utils.mjs';

const script = fileURLToPath(new URL('../scripts/stage-static.mjs', import.meta.url));
const marker = JSON.stringify({commit:'a'.repeat(40)})+'\n';
const run = cwd => spawnSync(process.execPath,[script],{cwd,encoding:'utf8',timeout:10000});
async function fixture(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(),'home-stage-'));
  t.after(() => fs.rm(cwd,{recursive:true,force:true}));
  const write = async (name,bytes) => {
    const file = path.join(cwd,name);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,bytes);
  };
  const bytes = Buffer.concat([Buffer.from([255,216]),Buffer.alloc(20),Buffer.from([255,217])]);
  const sha256 = hash(bytes);
  const source = {source:'https://dl.polyhaven.org/fictional.jpg',sha256,bytes:bytes.length,license:'fixture',sourcePage:'https://polyhaven.com/fictional'};
  const asset = {state:'bundled',url:'/engine-assets/fixture-'+sha256.slice(0,12)+'.jpg',sha256,bytes:bytes.length,source:source.source,sourceSha256:sha256,sourceBytes:bytes.length,compression:'none',license:source.license,sourcePage:source.sourcePage};
  const catalog = {schemaVersion:1,assets:{fixture:asset}};
  await write('assets.lock.json',JSON.stringify({schemaVersion:1,assets:{fixture:source}}));
  await write('dist/engine-assets/catalog.json',JSON.stringify(catalog,null,2));
  await write('dist'+asset.url,bytes);
  await write('dist/index.html','<!doctype html><title>Fictional fixture</title>');
  await write('dist/assets/viewer-abcdefgh.js','// synthetic viewer');
  await write('dist/release.json',marker);
  for (const name of ['basis_transcoder.js','basis_transcoder.wasm']) {
    await write('dist/engine-assets/basis/'+name,'synthetic '+name);
    await write('node_modules/three/examples/jsm/libs/basis/'+name,'synthetic '+name);
  }
  await write('.vercel/output/previous.txt','previous artifact');
  return {cwd,write,asset,catalog,bytes};
}

test('staging composes all validators and packages only static output',async t => {
  const {cwd,asset,bytes} = await fixture(t);
  const result = run(cwd);
  assert.equal(result.status,0,result.stderr);
  const out = path.join(cwd,'.vercel/output');
  assert.deepEqual((await fs.readdir(out)).sort(),['config.json','static']);
  assert.deepEqual(await fs.readFile(path.join(out,'static'+asset.url)),bytes);
  assert.equal(await fs.readFile(path.join(out,'static/release.json'),'utf8'),marker);
  const config = JSON.parse(await fs.readFile(path.join(out,'config.json'),'utf8'));
  assert.equal(config.version,3);
  assert.equal(config.routes[1].headers['cache-control'],'public, max-age=31536000, immutable');
  assert.equal(config.routes.at(-1).handle,'filesystem');
});

for (const [name,mutate,reason] of [
  ['private root file', f => f.write('dist/private-plan.png','synthetic'), /Unexpected public output/],
  ['release metadata', f => f.write('dist/release.json',JSON.stringify({commit:'a'.repeat(40),extra:'synthetic'})), /Invalid public release marker/],
  ['catalog metadata', f => f.write('dist/engine-assets/catalog.json',JSON.stringify({...f.catalog,extra:'synthetic'},null,2)), /Unexpected public catalog metadata/],
  ['stale asset', f => f.write('dist/engine-assets/old-bbbbbbbbbbbb.jpg','synthetic'), /Stale generated asset output/],
  ['changed transcoder', f => f.write('dist/engine-assets/basis/basis_transcoder.js','Synthetic basis_transcoder.js'), /Basis transcoder differs/],
  ['changed locked texture', f => f.write('dist'+f.asset.url,Buffer.from(f.bytes).fill(1,4,5)), /output identity mismatch/],
]) {
  test('staging refuses '+name+' without replacing previous artifact',async t => {
    const f = await fixture(t);
    await mutate(f);
    const result = run(f.cwd);
    assert.equal(result.status,1,result.stderr);
    assert.match(result.stderr,reason);
    const out = path.join(f.cwd,'.vercel/output');
    assert.deepEqual(await fs.readdir(out),['previous.txt']);
    assert.equal(await fs.readFile(path.join(out,'previous.txt'),'utf8'),'previous artifact');
  });
}
