import { RangeClient, readFrames, streamPreview } from "./protocol.ts";
import type { FrameBlob, PackIndex } from "./types.ts";
import { abortError } from "./types.ts";

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  progress?: (items: FrameBlob[]) => void;
  timer: ReturnType<typeof setTimeout>;
}
class WorkerUnavailable extends Error {}

export class Transport {
  private worker: Worker | null = null;
  private jobs = new Map<number, Pending>();
  private nextId = 0;
  private life = new AbortController();
  private ranges: RangeClient;
  private stopped = false;
  private workerRangeBytes = 0;
  private fallbackBudget: number;
  private concurrency: number;
  private active = 0;
  private queue: Array<{
    run: () => void;
    reject: (error: Error) => void;
    priority: number;
  }> = [];
  constructor(concurrency: number, budget: number, forceMain = false) {
    this.concurrency = concurrency;
    this.fallbackBudget = Math.max(budget, 32 * 1024 ** 2);
    this.ranges = new RangeClient(this.fallbackBudget);
    if (!forceMain)
      try {
        this.worker = new Worker(
          new URL("./decode.worker.ts", import.meta.url),
          { type: "module", name: "blackline-media" },
        );
        this.worker.onmessage = ({ data }: MessageEvent) => {
          if (data.unsupported) {
            this.disableWorker();
            return;
          }
          if (data.rangeStats) this.workerRangeBytes = data.rangeStats.bytes;
          const pending = this.jobs.get(data.id);
          if (!pending) {
            if (data.result instanceof ImageBitmap) data.result.close();
            return;
          }
          if (data.progress) {
            pending.progress?.(data.progress);
            return;
          }
          this.jobs.delete(data.id);
          clearTimeout(pending.timer);
          data.error
            ? pending.reject(new Error(data.error))
            : pending.resolve(data.result);
        };
        this.worker.onerror = (event) => {
          event.preventDefault();
          this.disableWorker();
        };
        this.worker.onmessageerror = () => this.disableWorker();
        this.worker.postMessage({
          kind: "configure",
          budget: this.fallbackBudget,
        });
      } catch {
        this.worker = null;
      }
  }
  get usingWorker() {
    return this.worker !== null;
  }
  get stats() {
    return {
      fallbackBytes: this.worker
        ? this.workerRangeBytes
        : this.ranges.stats.bytes,
      fallbackBudget: this.fallbackBudget,
    };
  }
  get signal() {
    return this.life.signal;
  }
  private disableWorker() {
    this.worker?.terminate();
    this.worker = null;
    for (const pending of this.jobs.values()) {
      clearTimeout(pending.timer);
      pending.reject(new WorkerUnavailable());
    }
    this.jobs.clear();
  }
  private request<T>(
    message: Record<string, unknown>,
    progress?: (items: FrameBlob[]) => void,
  ): Promise<T> {
    if (this.stopped) return Promise.reject(abortError());
    if (!this.worker) return Promise.reject(new WorkerUnavailable());
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.disableWorker();
      }, 15000);
      this.jobs.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        progress,
        timer,
      });
      this.worker!.postMessage({ ...message, id });
    });
  }
  private task<T>(operation: () => Promise<T>, priority: number): Promise<T> {
    if (this.stopped) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      this.queue.push({
        priority,
        reject,
        run: () => {
          this.active++;
          operation()
            .then(resolve, reject)
            .finally(() => {
              this.active--;
              this.pump();
            });
        },
      });
      this.queue.sort((a, b) => b.priority - a.priority);
      this.pump();
    });
  }
  private pump() {
    while (!this.stopped && this.active < this.concurrency && this.queue.length)
      this.queue.shift()!.run();
  }
  async preview(
    url: string,
    frames: number,
    progress: (items: FrameBlob[]) => void,
  ) {
    try {
      return await this.request<void>(
        { kind: "preview", url, frames },
        progress,
      );
    } catch (error) {
      if (!(error instanceof WorkerUnavailable)) throw error;
      return streamPreview(url, frames, progress, this.signal);
    }
  }
  frames(
    pack: PackIndex,
    from: number,
    to: number,
    base: string,
    priority = 0,
  ) {
    return this.task(async () => {
      try {
        return await this.request<FrameBlob[]>({
          kind: "range",
          pack,
          from,
          to,
          base,
        });
      } catch (error) {
        if (!(error instanceof WorkerUnavailable)) throw error;
        return readFrames(this.ranges, pack, from, to, base, this.signal);
      }
    }, priority);
  }
  decode(blob: Blob, priority = 10) {
    return this.task(async () => {
      try {
        return await this.request<ImageBitmap>({ kind: "decode", blob });
      } catch (error) {
        if (!(error instanceof WorkerUnavailable)) throw error;
        const bitmap = await createImageBitmap(blob);
        if (this.stopped) {
          bitmap.close();
          throw abortError();
        }
        return bitmap;
      }
    }, priority);
  }
  destroy() {
    if (this.stopped) return;
    this.stopped = true;
    this.life.abort();
    this.worker?.terminate();
    this.worker = null;
    for (const pending of this.jobs.values()) {
      clearTimeout(pending.timer);
      pending.reject(abortError());
    }
    this.jobs.clear();
    this.ranges.clear();
    for (const job of this.queue) job.reject(abortError());
    this.queue.length = 0;
  }
}
