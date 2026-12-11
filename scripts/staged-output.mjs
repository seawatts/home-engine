import fs from 'node:fs/promises';
import path from 'node:path';

async function directoryExists(dir) {
  try {
    if (!(await fs.lstat(dir)).isDirectory()) throw Error('Not a real staging directory: '+dir);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// Prepare the complete replacement before moving the old artifact. The guarded
// release watcher serializes releases; this helper is not a concurrent writer.
export async function replaceStagedOutput(root, prepare) {
  const parent = path.join(root, '.vercel');
  if (!await directoryExists(parent)) await fs.mkdir(parent);
  // A crash can leave the only prior artifact in a scratch directory.
  // Never silently proceed or delete it; require operator inspection first.
  if ((await fs.readdir(parent)).some(name => name.startsWith('.stage-'))) {
    throw Error('Unresolved staging transaction; inspect .vercel/.stage-* before retrying');
  }
  const output = path.join(parent, 'output');
  const hadOutput = await directoryExists(output);
  const scratch = await fs.mkdtemp(path.join(parent, '.stage-'));
  const next = path.join(scratch, 'next');
  const previous = path.join(scratch, 'previous');
  let preserve = false;
  try {
    await fs.mkdir(next);
    await prepare(next);
    if (hadOutput) await fs.rename(output, previous);
    try {
      await fs.rename(next, output);
    } catch (error) {
      if (hadOutput) {
        try { await fs.rename(previous, output); }
        catch (restoreError) {
          preserve = true;
          throw new AggregateError([error, restoreError], 'Staging rollback failed; previous artifact retained at '+previous);
        }
      }
      throw error;
    }
  } finally {
    if (!preserve) await fs.rm(scratch, {recursive:true,force:true});
  }
}
