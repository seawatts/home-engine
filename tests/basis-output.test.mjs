import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {verifyBasisOutput} from '../scripts/basis-output.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'basis-output-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const output = path.join(root, 'output'), installed = path.join(root, 'installed');
  for (const dir of [output, installed]) {
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'basis_transcoder.js'), 'fixture');
    await fs.writeFile(path.join(dir, 'basis_transcoder.wasm'), Buffer.from([0,97,115,109]));
  }
  return {output, installed};
}

test('exact installed transcoder bytes pass', async t => {
  const {output, installed} = await fixture(t);
  await verifyBasisOutput(output, installed);
});
test('same-length modified JavaScript is rejected', async t => {
  const {output, installed} = await fixture(t);
  await fs.writeFile(path.join(output, 'basis_transcoder.js'), 'changed');
  await assert.rejects(verifyBasisOutput(output, installed), /differs/);
});
test('changed WASM length is rejected', async t => {
  const {output, installed} = await fixture(t);
  await fs.appendFile(path.join(output, 'basis_transcoder.wasm'), Buffer.from([1]));
  await assert.rejects(verifyBasisOutput(output, installed), /Invalid Basis/);
});
test('missing installed dependency is rejected', async t => {
  const {output, installed} = await fixture(t);
  await fs.unlink(path.join(installed, 'basis_transcoder.js'));
  await assert.rejects(verifyBasisOutput(output, installed), {code:'ENOENT'});
});
test('empty matching files are rejected', async t => {
  const {output, installed} = await fixture(t);
  for (const dir of [output, installed]) await fs.writeFile(path.join(dir, 'basis_transcoder.js'), '');
  await assert.rejects(verifyBasisOutput(output, installed), /Invalid Basis/);
});
test('symlink is rejected even when target bytes match', async t => {
  const {output, installed} = await fixture(t);
  const file = path.join(output, 'basis_transcoder.js');
  await fs.unlink(file);
  await fs.symlink(path.join(installed, 'basis_transcoder.js'), file);
  await assert.rejects(verifyBasisOutput(output, installed), /Invalid Basis/);
});
