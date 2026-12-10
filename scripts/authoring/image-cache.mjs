import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, open, realpath, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyCachedImage, imageJob } from './image-plan.mjs';

export const defaultCacheRoot = join(homedir(), '.cache', 'home-engine', 'images-v1');
const checkout = fileURLToPath(new URL('../../', import.meta.url));
const maxBytes = 16 * 1024 * 1024;
const maxRecordBytes = Math.ceil(maxBytes / 3) * 4 + 4096;
const shaPattern = /^[a-f0-9]{64}$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function outside(candidate, repo) {
  const rel = relative(repo, candidate);
  return rel === '..' || rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) || isAbsolute(rel);
}

function keyFor(key) {
  if (typeof key !== 'string' || !shaPattern.test(key)) throw new Error('Invalid image cache key');
  return key;
}

// Signature screening only. Full image decoding belongs in the generation/reconstruction gate.
function imageFormat(bytes) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217) return 'jpeg';
  if (bytes.length >= 16 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new Error('Unsupported cached image format');
}

function encode(key, bytes, { requestId, costMicros }) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > maxBytes) throw new Error('Invalid image size');
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9._:-]{1,200}$/.test(requestId)) throw new Error('Invalid provider request ID');
  if (!Number.isSafeInteger(costMicros) || costMicros < 0) throw new Error('Missing or invalid actual usage cost');
  const data = Buffer.from(bytes);
  return { version: 1, key: keyFor(key), sha256: digest(data), bytes: data.length, format: imageFormat(data), requestId, costMicros, imageBase64: data.toString('base64') };
}

function decode(raw, key) {
  const record = JSON.parse(raw);
  if (!record || record.version !== 1 || record.key !== key || !Number.isSafeInteger(record.bytes)
      || record.bytes <= 0 || record.bytes > maxBytes || typeof record.imageBase64 !== 'string') throw new Error('Invalid cached image record');
  const bytes = Buffer.from(record.imageBase64, 'base64');
  if (bytes.length !== record.bytes || bytes.toString('base64') !== record.imageBase64 || !verifyCachedImage(bytes, record.sha256)) {
    throw new Error('Cached image integrity failure');
  }
  const verified = encode(key, bytes, record);
  if (verified.format !== record.format) throw new Error('Cached image format mismatch');
  return { bytes, sha256: verified.sha256, format: verified.format, requestId: verified.requestId, costMicros: verified.costMicros };
}

// The operator creates the directory with mode 0700. Reads never create files.
// Reject roots in the checkout, even through a symlinked ancestor.
export async function openImageCache(root = defaultCacheRoot, { checkoutRoot = checkout } = {}) {
  const repo = await realpath(checkoutRoot);
  const target = resolve(root);
  if (!outside(target, repo) || !outside(target, resolve(checkoutRoot))) throw new Error('Image cache must be outside the checkout');
  let stat;
  try { stat = await lstat(target); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) throw new Error('Image cache must be a private directory (0700)');
  const canonical = await realpath(target);
  if (!outside(canonical, repo)) throw new Error('Image cache must be outside the checkout');

  async function read(key) {
    const path = join(canonical, keyFor(key) + '.json');
    let handle;
    try { handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    try {
      const info = await handle.stat();
      if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size <= 0 || info.size > maxRecordBytes) throw new Error('Invalid private cache file');
      // Bound the read even if the file changes after stat.
      const buffer = Buffer.alloc(info.size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== info.size) throw new Error('Cache file changed during read');
      return decode(buffer.subarray(0, offset).toString('utf8'), key);
    } finally { await handle.close(); }
  }

  async function store(key, bytes, metadata) {
    const record = encode(key, bytes, metadata);
    const path = join(canonical, key + '.json');
    const existing = await read(key);
    if (existing) {
      if (existing.sha256 !== record.sha256 || existing.requestId !== record.requestId || existing.costMicros !== record.costMicros) throw new Error('Conflicting immutable cache record');
      return existing;
    }
    const temporary = join(canonical, '.tmp-' + randomUUID());
    const handle = await open(temporary, 'wx', 0o600);
    try {
      try { await handle.writeFile(JSON.stringify(record)); await handle.sync(); }
      finally { await handle.close(); }
      // Atomic publish, never overwrite a winning writer or a corrupt record.
      try { await link(temporary, path); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      const saved = await read(key);
      if (!saved || saved.sha256 !== record.sha256 || saved.requestId !== record.requestId || saved.costMicros !== record.costMicros) throw new Error('Conflicting immutable cache record');
      return saved;
    } finally { await unlink(temporary); }
  }

  return { read, store };
}

export async function verifiedCacheKeys(cache, jobs) {
  if (!Array.isArray(jobs) || jobs.length === 0 || jobs.length > 100) throw new Error('Expected 1–100 image jobs');
  const keys = [...new Set(jobs.map(job => imageJob(job).key))];
  if (!cache) return [];
  const hits = [];
  for (const key of keys) if (await cache.read(key)) hits.push(key);
  return hits;
}
