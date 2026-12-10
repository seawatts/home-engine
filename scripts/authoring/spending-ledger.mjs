import { mkdir, open, readFile, rename, rmdir, unlink, lstat, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, relative, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultCacheRoot } from './image-cache.mjs';

const checkout = fileURLToPath(new URL('../../', import.meta.url));
const sha = /^[a-f0-9]{64}$/;
const amount = n => Number.isSafeInteger(n) && n >= 0;
const inside = (parent, child) => { const p = relative(parent, child); return p === '' || (!isAbsolute(p) && p !== '..' && !p.startsWith('..' + sep)); };

// Reserve a whole batch before any future paid request. An ambiguous or abandoned
// reservation stays charged against the local cap until explicitly reconciled.
// No provider requests are performed here.
export function reserveBatch(previous, batch, capMicros) {
  if (!amount(capMicros) || capMicros === 0 || !Array.isArray(previous) ||
      !Array.isArray(batch) || !batch.length) throw new Error('Explicit positive budget and jobs required');
  const seen = new Set();
  let total = 0;
  for (const job of [...previous, ...batch]) {
    if (!job || typeof job.key !== 'string' || !sha.test(job.key) ||
        !amount(job.reserveMicros) || job.reserveMicros === 0) throw new Error('Invalid reservation');
    if (seen.has(job.key)) throw new Error('Job already reserved; reconcile before proceeding');
    seen.add(job.key);
    total += job.reserveMicros;
    if (!amount(total) || total > capMicros) throw new Error('Spending cap exceeded');
  }
  return [...previous, ...batch].map(({ key, reserveMicros }) => ({ key, reserveMicros }));
}

// Single dedicated local ledger. No automatic lock recovery, retries, release or
// reset; a crash or unknown provider result must not allow another purchase.
export async function persistReservation(batch, capMicros, { root = defaultCacheRoot, checkoutRoot = checkout } = {}) {
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077)) throw new Error('Expected private ledger directory');
  const dir = await realpath(root);
  if (inside(await realpath(checkoutRoot), dir) || inside(resolve(checkoutRoot), resolve(root))) throw new Error('Ledger must be outside checkout');
  const lock = join(dir, 'spending.lock');
  await mkdir(lock, { mode: 0o700 }); // EEXIST fails closed; do not remove someone else's lock.
  const path = join(dir, 'spending-v1.json');
  const temp = join(dir, '.ledger-' + randomUUID());
  try {
    let previous = [];
    try {
      const info = await lstat(path);
      if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o077) || info.size > 1024 * 1024) throw new Error('Unsafe ledger');
      const data = JSON.parse(await readFile(path, 'utf8'));
      if (data?.version !== 1 || !Array.isArray(data.reservations)) throw new Error('Invalid ledger');
      previous = data.reservations;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const reservations = reserveBatch(previous, batch, capMicros);
    const payload = JSON.stringify({ version: 1, reservations });
    if (Buffer.byteLength(payload) > 1024 * 1024) throw new Error('Ledger too large');
    const handle = await open(temp, 'wx', 0o600);
    try { await handle.writeFile(payload); await handle.sync(); }
    finally { await handle.close(); }
    await rename(temp, path);
    const directory = await open(dir, 'r');
    try { await directory.sync(); } finally { await directory.close(); }
    return { reservedMicros: reservations.reduce((sum, job) => sum + job.reserveMicros, 0), count: reservations.length };
  } finally {
    try { await unlink(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await rmdir(lock);
  }
}
