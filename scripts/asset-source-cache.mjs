import fs from 'node:fs/promises';
import path from 'node:path';
import { approvedURL, fetchAsset, hash, validateAsset } from './asset-utils.mjs';

function verify(bytes, entry) {
  if (bytes.length !== entry.bytes || hash(bytes) !== entry.sha256) {
    throw Error('Locked asset bytes differ from reviewed source');
  }
  validateAsset(bytes, entry.kind);
}

/** Cache only original reviewed source bytes, not derived optimizer output. */
export async function readLockedAsset(entry, { cacheDir = '.asset-cache/v1', download = fetchAsset } = {}) {
  approvedURL(entry.source);
  if (!/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || !['jpg', 'hdr', 'glb'].includes(entry.kind)) {
    throw Error('Invalid locked asset');
  }
  const file = path.join(cacheDir, `${entry.sha256}.${entry.kind}`);
  let cached;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile()) throw Error('Unexpected cache entry type');
    if (stat.size === entry.bytes) cached = await fs.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (cached) {
    try { verify(cached, entry); return { bytes: cached, cacheHit: true }; }
    catch { /* A corrupt entry is never used; re-fetch and verify below. */ }
  }
  const bytes = await download(entry.source, entry.kind);
  verify(bytes, entry);
  await fs.mkdir(cacheDir, { recursive: true });
  const temporary = await fs.mkdtemp(path.join(cacheDir, '.incoming-'));
  try {
    const staged = path.join(temporary, 'source');
    await fs.writeFile(staged, bytes);
    await fs.rename(staged, file);
  } finally {
    await fs.rm(temporary, { recursive: true, force: true });
  }
  return { bytes, cacheHit: false };
}
