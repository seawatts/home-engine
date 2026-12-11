import fs from 'node:fs/promises';
import path from 'node:path';

// The two runtime transcoder files bypass the generated asset catalog.
// Require exact bytes from the installed Three.js dependency before staging.
export async function verifyBasisOutput(outputDir, installedDir) {
  for (const name of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    const output = path.join(outputDir, name);
    const installed = path.join(installedDir, name);
    const [outputStat, installedStat] = await Promise.all([fs.lstat(output), fs.lstat(installed)]);
    if (!outputStat.isFile() || !installedStat.isFile() || outputStat.size === 0 || outputStat.size !== installedStat.size) {
      throw Error('Invalid Basis transcoder output: ' + name);
    }
    const [actual, expected] = await Promise.all([fs.readFile(output), fs.readFile(installed)]);
    if (!actual.equals(expected)) throw Error('Basis transcoder differs from installed dependency: ' + name);
  }
}
