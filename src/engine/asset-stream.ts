export type StreamJob = { key: string; floor: number };
export type JobState = 'queued' | 'loading' | 'ready' | 'failed';
export type StreamStatus = { total: number; queued: number; loading: number; ready: number; failed: number; visible: number[] };

/**
 * Bounded scheduler for floor-scoped assets. Only visible floor jobs may start.
 * In-flight jobs finish on floor changes; completed resources remain cached.
 * A failed job stays failed (the procedural stand-in remains) until a new session.
 */
export class FloorAssetStream<T extends StreamJob> {
  private readonly jobs: { job: T; state: JobState }[];
  private visible = new Set<number>();
  private active = 0;
  private disposed = false;
  private readonly load: (job: T) => Promise<boolean>;
  private readonly report: (status: StreamStatus) => void;
  private readonly limit: number;
  constructor(
    jobs: readonly T[],
    load: (job: T) => Promise<boolean>,
    report: (status: StreamStatus) => void,
    limit = 2,
  ) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Invalid streaming concurrency');
    this.load = load;
    this.report = report;
    this.limit = limit;
    const keys = new Set<string>();
    this.jobs = jobs.map(job => {
      if (!job.key || keys.has(job.key) || !Number.isSafeInteger(job.floor) || job.floor < 0) throw Error('Invalid stream job');
      keys.add(job.key);
      return { job, state: 'queued' };
    });
  }
  get status(): StreamStatus {
    const s: StreamStatus = {total: this.jobs.length, queued: 0, loading: 0, ready: 0, failed: 0, visible: [...this.visible]};
    for (const e of this.jobs) s[e.state]++;
    return s;
  }
  setVisible(floors: readonly number[]) {
    if (this.disposed) return;
    const next = new Set(floors);
    if ([...next].some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Invalid visible floor');
    if (next.size === this.visible.size && [...next].every(n => this.visible.has(n))) return;
    this.visible = next;
    this.pump();
  }
  private pump() {
    if (this.disposed) return;
    while (this.active < this.limit) {
      const next = this.jobs.find(e => e.state === 'queued' && this.visible.has(e.job.floor));
      if (!next) break;
      next.state = 'loading';
      this.active++;
      void Promise.resolve().then(() => this.load(next.job)).then(ok => {
        next.state = ok ? 'ready' : 'failed';
      }, () => {
        next.state = 'failed';
      }).finally(() => {
        this.active--;
        this.pump();
      });
    }
    this.report(this.status);
  }
  dispose() {
    this.disposed = true;
    this.visible.clear();
  }
}
