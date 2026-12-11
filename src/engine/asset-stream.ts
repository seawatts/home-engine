export type StreamPoint = { x: number; z: number };
export type StreamJob = { key: string; floor: number; position?: StreamPoint };
export type JobState = 'queued' | 'loading' | 'ready' | 'failed';
export type StreamStatus = { total: number; queued: number; loading: number; ready: number; failed: number; visible: number[]; deferred: number; focused: boolean; evicted: number; quality: StreamQuality };
export type StreamQuality = 'performance' | 'balanced' | 'ultra';
// World-space meters. Wider retention bands avoid repeated decoding near boundaries.
const ranges = { performance: { load: 4, retain: 6 }, balanced: { load: 6, retain: 9 }, ultra: { load: 8, retain: 12 } } as const;
const movementThreshold = .5;
const distance = (a: StreamPoint, b: StreamPoint) => Math.hypot(a.x-b.x,a.z-b.z);
const validPoint = (p: StreamPoint) => Number.isFinite(p.x) && Number.isFinite(p.z);

/** Overview eagerly loads visible floors; walking prioritizes nearby furniture.
 * In-flight work finishes on view changes; optional eviction restores fallbacks
 * beyond a wider walking radius to avoid thrashing at the load boundary.
 * Unlocated jobs remain eligible, and failures retain procedural stand-ins.
 */
export class FloorAssetStream<T extends StreamJob> {
  private readonly jobs: { job: T; state: JobState }[];
  private visible = new Set<number>();
  private focus: StreamPoint | null = null;
  private quality: StreamQuality = 'balanced';
  private active = 0;
  private disposed = false;
  private readonly load: (job: T) => Promise<boolean>;
  private readonly report: (status: StreamStatus) => void;
  private readonly limit: number;
  private readonly evict?: (job: T) => boolean;
  private evicted = 0;
  constructor(
    jobs: readonly T[],
    load: (job: T) => Promise<boolean>,
    report: (status: StreamStatus) => void,
    limit = 2,
    evict?: (job: T) => boolean,
  ) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw Error('Invalid streaming concurrency');
    this.load = load;
    this.report = report;
    this.limit = limit;
    this.evict = evict;
    const keys = new Set<string>();
    this.jobs = jobs.map(job => {
      if (!job.key || keys.has(job.key) || !Number.isSafeInteger(job.floor) || job.floor < 0 || (job.position !== undefined && !validPoint(job.position))) throw Error('Invalid stream job');
      keys.add(job.key);
      return { job, state: 'queued' };
    });
  }
  private priority(job: T): number {
    if (!this.visible.has(job.floor)) return Infinity;
    if (!this.focus || !job.position) return 0;
    const d = distance(this.focus, job.position);
    return d <= ranges[this.quality].load ? d : Infinity;
  }
  get status(): StreamStatus {
    const s: StreamStatus = {total: this.jobs.length, queued: 0, loading: 0, ready: 0, failed: 0, visible: [...this.visible], deferred: 0, focused: this.focus !== null, evicted: this.evicted, quality: this.quality};
    for (const e of this.jobs) {
      s[e.state]++;
      if (e.state === 'queued' && this.visible.has(e.job.floor) && this.priority(e.job) === Infinity) s.deferred++;
    }
    return s;
  }
  setVisible(floors: readonly number[]) { this.setView(floors, null); }
  /** Atomically update floor visibility and optional world-space walking focus. */
  setView(floors: readonly number[], focus: StreamPoint | null, quality: StreamQuality = this.quality) {
    if (this.disposed) return;
    if (!Object.hasOwn(ranges, quality)) throw Error('Invalid streaming quality');
    const next = new Set(floors);
    if ([...next].some(n => !Number.isSafeInteger(n) || n < 0) || (focus !== null && !validPoint(focus))) throw Error('Invalid stream view');
    const sameFloors = next.size === this.visible.size && [...next].every(n => this.visible.has(n));
    const sameFocus = focus === null ? this.focus === null : this.focus !== null && distance(focus,this.focus) < movementThreshold;
    if (sameFloors && sameFocus && quality === this.quality) return;
    this.quality = quality;
    this.visible = next;
    this.focus = focus === null ? null : {x:focus.x,z:focus.z};
    this.pump();
  }
  private evictDistant() {
    if (!this.evict || !this.focus) return;
    for (const entry of this.jobs) {
      if (entry.state !== 'ready') continue;
      const job = entry.job;
      if (this.visible.has(job.floor) && (!job.position || distance(this.focus,job.position) <= ranges[this.quality].retain)) continue;
      if (this.evict(job)) { entry.state = 'queued'; this.evicted++; }
    }
  }
  private pump() {
    if (this.disposed) return;
    this.evictDistant();
    while (this.active < this.limit) {
      let next: (typeof this.jobs)[number] | undefined;
      let best = Infinity;
      for (const entry of this.jobs) {
        if (entry.state !== 'queued') continue;
        const score = this.priority(entry.job);
        if (score < best) { best = score; next = entry; }
      }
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
    this.focus = null;
  }
}
