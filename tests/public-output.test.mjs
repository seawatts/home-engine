import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {verifyPublicOutput} from '../scripts/public-output.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'home-public-output-'));
  t.after(() => fs.rm(root, {recursive:true,force:true}));
  await fs.mkdir(path.join(root,'assets'));
  await fs.mkdir(path.join(root,'engine-assets'));
  for (const file of ['index.html','assets/index-Ab1C_dE2.js','assets/index-Ab1C_dE2.css']) {
    await fs.writeFile(path.join(root,file),'synthetic fixture');
  }
  return root;
}
test('current output layout and optional marker pass', async t => {
  const root=await fixture(t);
  await verifyPublicOutput(root);
  await fs.writeFile(path.join(root,'release.json'),JSON.stringify({commit:'a'.repeat(40)})+'\n');
  await verifyPublicOutput(root);
});
test('arbitrary root data and hidden files are rejected, not removed', async t => {
  const root=await fixture(t);
  for(const name of ['listing-photo.jpg','property.json','.env.local','notes.txt']) {
    const file=path.join(root,name);
    await fs.writeFile(file,'synthetic fixture');
    await assert.rejects(verifyPublicOutput(root), /Unexpected public output/);
    assert.equal(await fs.readFile(file,'utf8'),'synthetic fixture');
    await fs.unlink(file);
  }
});
test('unapproved root directories are rejected', async t => {
  const root=await fixture(t);
  await fs.mkdir(path.join(root,'property-captures'));
  await assert.rejects(verifyPublicOutput(root), /Unexpected public output/);
});
test('source maps, images, arbitrary scripts and subdirectories are rejected', async t => {
  const root=await fixture(t);
  for(const name of ['index-Ab1C_dE2.js.map','photo-Ab1C_dE2.jpg','raw.js','secret.json']) {
    const file=path.join(root,'assets',name);
    await fs.writeFile(file,'synthetic fixture');
    await assert.rejects(verifyPublicOutput(root), /Unexpected viewer bundle output/);
    await fs.unlink(file);
  }
  await fs.mkdir(path.join(root,'assets','nested'));
  await assert.rejects(verifyPublicOutput(root), /Unexpected viewer bundle output/);
});
test('symlinks fail even with approved names', async t => {
  const root=await fixture(t);
  await fs.unlink(path.join(root,'assets','index-Ab1C_dE2.js'));
  await fs.symlink('../index.html',path.join(root,'assets','index-Ab1C_dE2.js'));
  await assert.rejects(verifyPublicOutput(root), /Unexpected viewer bundle output/);
});
test('missing index or JS bundle fails', async t => {
  const root=await fixture(t);
  await fs.unlink(path.join(root,'assets','index-Ab1C_dE2.js'));
  await assert.rejects(verifyPublicOutput(root), /Missing viewer JS bundle/);
  await fs.unlink(path.join(root,'index.html'));
  await assert.rejects(verifyPublicOutput(root), /Missing public output/);
});
test('release marker rejects noncanonical or private metadata without deleting it', async t => {
  const root=await fixture(t);
  const file=path.join(root,'release.json');
  const commit='a'.repeat(40);
  for(const contents of [
    '{}', 'not JSON', JSON.stringify({commit:'abc'})+'\n',
    JSON.stringify({commit:commit.toUpperCase()})+'\n',
    JSON.stringify({commit,property:'synthetic private metadata'})+'\n',
    `{"commit":"${commit}","commit":"${commit}"}\n`,
    JSON.stringify({commit}), JSON.stringify({commit})+'\n\n',
  ]) {
    await fs.writeFile(file,contents);
    await assert.rejects(verifyPublicOutput(root), /Invalid public release marker/);
    assert.equal(await fs.readFile(file,'utf8'),contents);
  }
});
