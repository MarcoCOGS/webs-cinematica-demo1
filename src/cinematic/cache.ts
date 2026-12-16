interface Entry<T> {
  value: T;
  bytes: number;
}

/** Byte-bounded LRU. Every eviction releases its owned resource exactly once. */
export class ByteCache<T> {
  private entries = new Map<string, Entry<T>>();
  bytes = 0;
  readonly limit: number;
  private dispose: (value: T) => void;

  constructor(limit: number, dispose: (value: T) => void = () => {}) {
    this.limit = limit;
    this.dispose = dispose;
  }
  get size() {
    return this.entries.size;
  }
  get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }
  has(key: string) {
    return this.entries.has(key);
  }
  set(key: string, value: T, bytes: number) {
    this.delete(key);
    if (bytes > this.limit) {
      this.dispose(value);
      return false;
    }
    this.entries.set(key, { value, bytes });
    this.bytes += bytes;
    while (this.bytes > this.limit)
      this.delete(this.entries.keys().next().value!);
    return true;
  }
  delete(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.bytes -= entry.bytes;
    this.dispose(entry.value);
  }
  keys() {
    return this.entries.keys();
  }
  clear() {
    for (const key of this.entries.keys()) this.delete(key);
  }
}
