import { ByteCache } from "./cache.ts";
import { DATA, mediaUrl } from "./data.ts";
import { Transport } from "./transport.ts";
import { clamp, circularDistance, wrap } from "./timeline.ts";
import { isAbort } from "./types.ts";
import type { FrameBlob, PickedFrame, Profile, ReelName } from "./types.ts";

export class FrameStore {
  readonly profile: Profile;
  readonly transport: Transport;
  private bitmaps: ByteCache<ImageBitmap>;
  private blobs: ByteCache<Blob>;
  private previews: ByteCache<Blob>;
  private previewFrames = new Map<ReelName, Set<number>>();
  private loaded = new Set<ReelName>();
  private loading = new Set<ReelName>();
  private ranges = new Set<string>();
  private decoding = new Set<string>();
  private failures = new Map<string, number>();
  private stopped = false;
  private onChange: () => void;
  private onError: (error: unknown) => void;
  private active: ReelName = "film";
  private anchor = 0;
  private direction = 1;
  private revision = 0;
  private highReceived = new Set<string>();

  constructor(
    profile: Profile,
    onChange: () => void,
    onError: (error: unknown) => void,
    forceMain = false,
  ) {
    this.profile = profile;
    this.onChange = onChange;
    this.onError = onError;
    this.transport = new Transport(
      profile.concurrency,
      profile.blobBudget,
      forceMain,
    );
    this.bitmaps = new ByteCache(profile.bitmapBudget, (bitmap) =>
      bitmap.close(),
    );
    const previewBudget = Math.min(profile.blobBudget / 2, 16 * 1024 ** 2);
    this.previews = new ByteCache(previewBudget);
    this.blobs = new ByteCache(profile.blobBudget - previewBudget);
  }
  get version() {
    return this.revision;
  }
  get current() {
    return this.active;
  }
  get stats() {
    return {
      worker: this.transport.usingWorker,
      bitmapBytes: this.bitmaps.bytes,
      bitmapBudget: this.profile.bitmapBudget,
      bitmaps: this.bitmaps.size,
      compressedBytes: this.blobs.bytes + this.previews.bytes,
      compressedBudget: this.profile.blobBudget,
      pendingRanges: this.ranges.size,
      pendingDecodes: this.decoding.size,
      highFramesReceived: this.highReceived.size,
      loadedPreviews: [...this.loaded],
      fallbackCache: this.transport.stats,
      highFramesBySequence: Object.fromEntries(
        (Object.keys(DATA.n) as ReelName[]).map((name) => [
          name,
          [...this.highReceived].filter((key) => key.startsWith(`${name}:`))
            .length,
        ]),
      ),
    };
  }
  retry() {
    this.failures.clear();
  }
  private normalize(name: ReelName, frame: number) {
    return name[0] === "r"
      ? wrap(frame, DATA.n[name])
      : clamp(frame, 0, DATA.n[name] - 1);
  }
  private distance(name: ReelName, a: number, b: number) {
    return name[0] === "r"
      ? circularDistance(a, b, DATA.n[name])
      : Math.abs(a - b);
  }
  private key(name: ReelName, frame: number, quality: "high" | "low") {
    return `${name}:${quality}:${frame}`;
  }
  box(name: ReelName, frame: number): number[] {
    const boxes = this.profile.tall ? DATA.v.cajas[name] : undefined;
    if (!boxes) return [0, 1];
    return typeof boxes[0] === "number"
      ? (boxes as number[])
      : (boxes as number[][])[frame];
  }
  dimensions(name: ReelName, frame: number): [number, number] {
    if (!this.profile.tall || !DATA.v.cajas[name])
      return [this.profile.width, this.profile.height];
    return frame >= (DATA.v.ancho[name] ?? Infinity)
      ? [1472, 848]
      : [1024, 1280];
  }
  private pack(name: ReelName) {
    const cut = this.profile.tall && DATA.v.cajas[name];
    const prefix = cut ? "p" : this.profile.tall ? "m" : this.profile.prefix;
    return {
      index: DATA.pk[prefix + name],
      preview: `b/${cut ? "lp_" : "l_"}${name}.bin`,
    };
  }
  private noteError(key: string, error: unknown) {
    if (this.stopped || isAbort(error)) return;
    const attempts = (this.failures.get(key) || 0) + 1;
    this.failures.set(key, attempts);
    this.onError(error);
  }
  private loadPreview(name: ReelName) {
    if (
      this.loaded.has(name) ||
      this.loading.has(name) ||
      (this.failures.get(`preview:${name}`) || 0) >= 2
    )
      return;
    this.loading.add(name);
    const frames = this.previewFrames.get(name) || new Set<number>();
    this.previewFrames.set(name, frames);
    this.transport
      .preview(
        mediaUrl(this.pack(name).preview),
        DATA.n[name],
        (items: FrameBlob[]) => {
          if (this.stopped) return;
          for (const { frame, blob } of items) {
            frames.add(frame);
            this.previews.set(this.key(name, frame, "low"), blob, blob.size);
          }
          if (this.active === name)
            this.fill(name, this.anchor, this.direction);
        },
      )
      .then(() => {
        if (!this.stopped) this.loaded.add(name);
      })
      .catch((error) => this.noteError(`preview:${name}`, error))
      .finally(() => {
        this.loading.delete(name);
        if (!this.stopped) this.onChange();
      });
  }
  prepare(name: ReelName, frame = 0) {
    this.loadPreview(name);
    this.loadRange(name, this.normalize(name, Math.round(frame)), 3);
  }
  request(name: ReelName, position: number, direction = 1, reduced = false) {
    if (this.stopped) return;
    this.active = name;
    this.anchor = this.normalize(name, Math.round(position));
    this.direction = direction || 1;
    this.loadPreview(name);
    const near = reduced ? 0 : this.profile.near;
    this.loadRange(name, this.anchor, 10);
    for (let d = 4; d <= near; d += 4) {
      this.loadRange(
        name,
        this.normalize(name, this.anchor + d * this.direction),
        1,
      );
      if (d <= 4)
        this.loadRange(
          name,
          this.normalize(name, this.anchor - d * this.direction),
          0,
        );
    }
    this.fill(name, this.anchor, this.direction, reduced);
  }
  private loadRange(name: ReelName, frame: number, priority: number) {
    const from = Math.floor(frame / 4) * 4,
      to = Math.min(DATA.n[name], from + 4);
    const id = `${name}:${from}`;
    if (this.ranges.has(id) || (this.failures.get(id) || 0) >= 2) return;
    let needed = false;
    for (let i = from; i < to; i++)
      if (
        !this.blobs.has(this.key(name, i, "high")) &&
        !this.bitmaps.has(this.key(name, i, "high"))
      )
        needed = true;
    if (!needed) return;
    this.ranges.add(id);
    const base = new URL(mediaUrl(""), location.href).href;
    this.transport
      .frames(this.pack(name).index, from, to, base, priority)
      .then((items) => {
        if (this.stopped) return;
        for (const { frame: index, blob } of items) {
          this.highReceived.add(`${name}:${index}`);
          this.blobs.set(this.key(name, index, "high"), blob, blob.size);
        }
        if (this.active === name) this.fill(name, this.anchor, this.direction);
      })
      .catch((error) => this.noteError(id, error))
      .finally(() => {
        this.ranges.delete(id);
        if (!this.stopped) this.onChange();
      });
  }
  private decode(
    name: ReelName,
    frame: number,
    quality: "high" | "low",
    priority: number,
  ) {
    const key = this.key(name, frame, quality);
    if (
      this.bitmaps.has(key) ||
      this.decoding.has(key) ||
      this.decoding.size >= (this.profile.lite ? 3 : 5) ||
      (this.failures.get(key) || 0) >= 2
    )
      return;
    const blob = (quality === "high" ? this.blobs : this.previews).get(key);
    if (!blob) return;
    this.decoding.add(key);
    this.transport
      .decode(blob, priority)
      .then((bitmap) => {
        if (
          this.stopped ||
          name !== this.active ||
          (quality === "high" &&
            this.distance(name, frame, this.anchor) > this.profile.near + 4)
        ) {
          bitmap.close();
          return;
        }
        this.bitmaps.set(key, bitmap, bitmap.width * bitmap.height * 4);
        this.revision++;
        this.onChange();
      })
      .catch((error) => this.noteError(key, error))
      .finally(() => {
        this.decoding.delete(key);
        if (!this.stopped) this.onChange();
      });
  }
  private fill(
    name: ReelName,
    frame: number,
    direction: number,
    reduced = false,
  ) {
    this.decode(name, frame, "high", 30);
    const lowFrames = [...(this.previewFrames.get(name) || [])].sort(
      (a, b) => this.distance(name, a, frame) - this.distance(name, b, frame),
    );
    for (const low of lowFrames.slice(0, this.profile.lite ? 2 : 3))
      this.decode(name, low, "low", 20);
    // The working set must fit the bitmap cache, including large-screen frames.
    // Otherwise an idle scene can keep decoding frames evicted by its own prefetch.
    const [width, height] = this.dimensions(name, frame);
    const capacity = Math.max(
      1,
      Math.floor(
        (this.profile.bitmapBudget - 8 * 1024 ** 2) / (width * height * 4),
      ),
    );
    const behind = Math.min(3, Math.floor((capacity - 1) / 3));
    const ahead = reduced
      ? 0
      : Math.min(this.profile.near, capacity - behind - 1);
    for (let d = 1; d <= ahead; d++) {
      this.decode(
        name,
        this.normalize(name, frame + d * direction),
        "high",
        10,
      );
      if (d <= behind)
        this.decode(
          name,
          this.normalize(name, frame - d * direction),
          "high",
          5,
        );
    }
  }
  pick(name: ReelName, position: number): PickedFrame | null {
    const frame = this.normalize(name, Math.round(position));
    for (const delta of [0, -1, 1, -2, 2]) {
      const candidate = this.normalize(name, frame + delta),
        bitmap = this.bitmaps.get(this.key(name, candidate, "high"));
      if (bitmap)
        return {
          bitmap,
          frame: candidate,
          exact: delta === 0,
          quality: "high",
        };
    }
    const candidates = [...(this.previewFrames.get(name) || [])].sort(
      (a, b) => this.distance(name, a, frame) - this.distance(name, b, frame),
    );
    for (const candidate of candidates) {
      const bitmap = this.bitmaps.get(this.key(name, candidate, "low"));
      if (bitmap)
        return { bitmap, frame: candidate, exact: false, quality: "low" };
    }
    return null;
  }
  destroy() {
    if (this.stopped) return;
    this.stopped = true;
    this.transport.destroy();
    this.bitmaps.clear();
    this.blobs.clear();
    this.previews.clear();
    this.previewFrames.clear();
    this.ranges.clear();
    this.decoding.clear();
  }
}
