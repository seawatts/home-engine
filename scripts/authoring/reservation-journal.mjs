import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const checkout = fileURLToPath(new URL('../../', import.meta.url));
const positive = n => Number.isSafeInteger(n) && n > 0;
const hash = /^[a-f0-9]{64}$/;
const maxBytes = 32768;
const outside = (path, repo) => {
  const rel = relative(repo, path);
  return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel);
};

function batchRecord({ budgetMicros, jobs } = {}) {
  if (!positive(budgetMicros) || !Array.isArray(jobs) || !jobs.length || jobs.length > 100) throw Error('Invalid authorized batch');
  const seen = new Set(), planned = [];
  let total = 0;
  for (const job of jobs) {
    if (typeof job?.key !== 'string' || !hash.test(job.key) || seen.has(job.key)) throw Error('Invalid or duplicate job key');
    seen.add(job.key);
    if (job.status === 'cached' && job.reserveMicros === 0) continue;
    if (job.status !== 'planned' || !positive(job.reserveMicros)) throw Error('Invalid job reservation');
    total += job.reserveMicros;
    if (!positive(total) || total > budgetMicros) throw Error('Batch exceeds authorized budget');
    planned.push({ key: job.key, status: 'planned', reserveMicros: job.reserveMicros });
  }
  if (!planned.length) throw Error('No uncached reservations');
  return { version: 1, budgetMicros, jobs: planned.sort((a, b) => a.key.localeCompare(b.key)) };
}

// One private, operator-created directory per authorized batch. No network,
// refunds, settlement, automatic recovery or authorization to spend. A claim
// is consumed even if the process crashes before sending the request.
export async function openReservationJournal(root, { checkoutRoot = checkout } = {}) {
  const repo = await realpath(checkoutRoot), target = resolve(root);
  if (!outside(target, repo) || !outside(target, resolve(checkoutRoot))) throw Error('Journal must be outside checkout');
  const info = await lstat(target), canonical = await realpath(target);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0 || !outside(canonical, repo)) throw Error('Expected private journal directory outside checkout');

  async function create(name, record) {
    const handle = await open(join(canonical, name), 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(record)); await handle.sync(); }
    finally { await handle.close(); }
    const dir = await open(canonical, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { await dir.sync(); } finally { await dir.close(); }
  }

  async function readBatch() {
    const handle = await open(join(canonical, 'batch.json'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size <= 0 || stat.size > maxBytes) throw Error('Invalid batch journal');
      const buffer = Buffer.alloc(stat.size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== stat.size) throw Error('Batch journal changed during read');
      const raw = buffer.subarray(0, offset).toString('utf8');
      const record = batchRecord(JSON.parse(raw));
      if (JSON.stringify(record) !== raw) throw Error('Invalid batch journal');
      return record;
    } finally { await handle.close(); }
  }

  return {
    async reserveBatch(plan) {
      const record = batchRecord(plan);
      await create('batch.json', record);
    },
    async claimJob(key) {
      if (typeof key !== 'string' || !hash.test(key)) throw Error('Invalid job key');
      const record = await readBatch();
      const job = record.jobs.find(job => job.key === key);
      if (!job) throw Error('Job has no durable reservation');
      await create(key + '.claim.json', { version: 1, key, reserveMicros: job.reserveMicros });
      return { key, reserveMicros: job.reserveMicros };
    },
  };
}
