export type AssetLease<T> = { value: T; release: () => void };
type Entry<T> = { pending: Promise<T>; refs: number };

/** A reservation is counted before decode starts, so concurrent loads share one
 * source and it cannot be destroyed until the last clone/consumer releases it. */
export class AssetResidency<T> {
  private entries = new Map<string, Entry<T>>();
  private readonly load: (key: string) => Promise<T>;
  private readonly destroy: (value: T) => void;
  constructor(load: (key: string) => Promise<T>, destroy: (value: T) => void) { this.load = load; this.destroy = destroy; }
  get size() { return this.entries.size; }
  async acquire(key: string): Promise<AssetLease<T>> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { pending: Promise.resolve().then(() => this.load(key)), refs: 0 };
      this.entries.set(key, entry);
    }
    const current = entry;
    current.refs++;
    let value: T;
    try { value = await current.pending; }
    catch (error) {
      if (--current.refs === 0) this.entries.delete(key);
      throw error;
    }
    let released = false;
    return { value, release: () => {
      if (released) return;
      released = true;
      if (--current.refs === 0) {
        this.entries.delete(key);
        this.destroy(value);
      }
    }};
  }
}
