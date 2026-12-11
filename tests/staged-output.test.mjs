import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {replaceStagedOutput} from '../scripts/staged-output.mjs';

async function fixture(t, existing = true) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'home-stage-swap-'));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const parent = path.join(root,'.vercel');
  const output = path.join(parent,'output');
  if (existing) {
    await fs.mkdir(output,{recursive:true});
    await fs.writeFile(path.join(output,'old.txt'),'old artifact');
  }
  return {root,parent,output};
}
const writeNext = dir => fs.writeFile(path.join(dir,'new.txt'),'new artifact');

test('first staging creates a complete output',async t => {
  const {root,parent,output} = await fixture(t,false);
  await replaceStagedOutput(root,writeNext);
  assert.deepEqual(await fs.readdir(parent),['output']);
  assert.equal(await fs.readFile(path.join(output,'new.txt'),'utf8'),'new artifact');
});
test('replacement preserves prior artifact until preparation succeeds',async t => {
  const {root,parent,output} = await fixture(t);
  await replaceStagedOutput(root,async dir => {
    assert.equal(await fs.readFile(path.join(output,'old.txt'),'utf8'),'old artifact');
    await writeNext(dir);
  });
  assert.deepEqual(await fs.readdir(output),['new.txt']);
  assert.deepEqual(await fs.readdir(parent),['output']);
});
test('partial copy or config failure leaves the previous artifact intact',async t => {
  const {root,parent,output} = await fixture(t);
  await assert.rejects(replaceStagedOutput(root,async dir => {
    await writeNext(dir);
    throw Error('simulated write failure');
  }),/simulated write failure/);
  assert.equal(await fs.readFile(path.join(output,'old.txt'),'utf8'),'old artifact');
  assert.deepEqual(await fs.readdir(parent),['output']);
});
test('failed final rename restores the previous artifact',async t => {
  const {root,parent,output} = await fixture(t);
  await assert.rejects(replaceStagedOutput(root,dir => fs.rmdir(dir)),{code:'ENOENT'});
  assert.equal(await fs.readFile(path.join(output,'old.txt'),'utf8'),'old artifact');
  assert.deepEqual(await fs.readdir(parent),['output']);
});
for (const name of ['.vercel','.vercel/output']) {
  test('rejects symlink at '+name,async t => {
    const {root} = await fixture(t,false);
    const target = path.join(root,'outside');
    await fs.mkdir(target);
    await fs.writeFile(path.join(target,'keep.txt'),'keep');
    await fs.mkdir(path.dirname(path.join(root,name)),{recursive:true});
    await fs.symlink(target,path.join(root,name),'dir');
    await assert.rejects(replaceStagedOutput(root,writeNext),/Not a real staging directory/);
    assert.deepEqual(await fs.readdir(target),['keep.txt']);
  });
}

for (const existing of [false,true]) {
  test('interrupted staging fails closed with output '+(existing?'present':'absent'),async t => {
    const {root,parent,output} = await fixture(t,existing);
    const previous = path.join(parent,'.stage-interrupted','previous');
    await fs.mkdir(previous,{recursive:true});
    await fs.writeFile(path.join(previous,'recover.txt'),'recoverable artifact');
    let prepared = false;
    await assert.rejects(replaceStagedOutput(root,async dir => {
      prepared = true;
      await writeNext(dir);
    }),/Unresolved staging transaction/);
    assert.equal(prepared,false);
    assert.equal(await fs.readFile(path.join(previous,'recover.txt'),'utf8'),'recoverable artifact');
    if (existing) assert.equal(await fs.readFile(path.join(output,'old.txt'),'utf8'),'old artifact');
    else await assert.rejects(fs.lstat(output),{code:'ENOENT'});
  });
}
