import type { FrameBlob, PackIndex } from "./types.ts";
import { abortError } from "./types.ts";
import { ByteCache } from "./cache.ts";

/** Streaming parser for the source's sparse preview format. */
export class PreviewParser {
  private buffer = new Uint8Array(0);
  private entries: Array<{ frame: number; bytes: number }> | null = null;
  private cursor = 0;
  private frameCount: number;
  constructor(frameCount: number) {
    this.frameCount = frameCount;
  }
  push(chunk: Uint8Array): FrameBlob[] {
    const joined = new Uint8Array(this.buffer.length + chunk.length);
    joined.set(this.buffer);
    joined.set(chunk, this.buffer.length);
    this.buffer = joined;
    if (!this.entries) {
      if (this.buffer.length < 4) return [];
      const view = new DataView(
        this.buffer.buffer,
        this.buffer.byteOffset,
        this.buffer.byteLength,
      );
      const count = view.getUint32(0, true);
      if (count < 1 || count > this.frameCount)
        throw Error("Invalid preview frame count");
      if (this.buffer.length < 4 + count * 8) return [];
      const seen = new Set<number>();
      this.entries = [];
      for (let i = 0; i < count; i++) {
        const frame = view.getUint32(4 + i * 8, true),
          bytes = view.getUint32(8 + i * 8, true);
        if (
          frame >= this.frameCount ||
          seen.has(frame) ||
          bytes < 12 ||
          bytes > 32 * 1024 ** 2
        )
          throw Error("Invalid preview index");
        seen.add(frame);
        this.entries.push({ frame, bytes });
      }
      this.buffer = this.buffer.slice(4 + count * 8);
    }
    const output: FrameBlob[] = [];
    let consumed = 0;
    while (this.cursor < this.entries.length) {
      const entry = this.entries[this.cursor];
      if (this.buffer.length - consumed < entry.bytes) break;
      output.push({
        frame: entry.frame,
        blob: new Blob([this.buffer.slice(consumed, consumed + entry.bytes)], {
          type: "image/webp",
        }),
      });
      consumed += entry.bytes;
      this.cursor++;
    }
    if (consumed) this.buffer = this.buffer.slice(consumed);
    return output;
  }
  finish() {
    if (
      !this.entries ||
      this.cursor !== this.entries.length ||
      this.buffer.length
    )
      throw Error("Truncated or trailing preview data");
  }
}

export async function streamPreview(
  url: string,
  frames: number,
  onFrames: (items: FrameBlob[]) => void,
  signal: AbortSignal,
) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body)
    throw Error(`Preview failed: ${response.status}`);
  const reader = response.body.getReader(),
    parser = new PreviewParser(frames);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const items = parser.push(value);
      if (items.length) onFrames(items);
    }
    parser.finish();
  } finally {
    reader.releaseLock();
  }
}

export interface RangeSpec {
  url: string;
  start: number;
  end: number;
  total: number;
}
export function rangesFor(
  pack: PackIndex,
  from: number,
  to: number,
): Array<RangeSpec & { first: number; last: number; offsets: number[] }> {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to > pack.l.length ||
    from >= to
  )
    throw Error("Invalid frame range");
  const output = [];
  for (let part = 0; part < pack.f.length; part++) {
    const partStart = pack.s[part],
      partEnd = pack.s[part + 1] ?? pack.l.length;
    const first = Math.max(from, partStart),
      last = Math.min(to, partEnd);
    if (first >= last) continue;
    let offset = 0;
    const offsets: number[] = [];
    for (let i = partStart; i < partEnd; i++) {
      offsets.push(offset);
      offset += pack.l[i];
    }
    output.push({
      url: pack.f[part],
      start: offsets[first - partStart],
      end: offsets[last - partStart - 1] + pack.l[last - 1] - 1,
      total: offset,
      first,
      last,
      offsets: offsets.slice(first - partStart, last - partStart),
    });
  }
  return output;
}

/** One first probe per file prevents repeated full-file downloads on servers without Range. */
export class RangeClient {
  private fullFiles: ByteCache<ArrayBuffer>;
  private capable = new Set<string>();
  private probing = new Map<string, Promise<ArrayBuffer>>();
  private fetcher: typeof fetch;
  constructor(budget = 64 * 1024 ** 2, fetcher: typeof fetch = fetch) {
    this.fullFiles = new ByteCache(budget);
    // Browser fetch requires the Window/Worker global as its receiver. Keeping it
    // as an unbound method makes every high-resolution request throw in Chromium.
    this.fetcher = fetcher.bind(globalThis);
  }
  get stats() {
    return {
      bytes: this.fullFiles.bytes,
      budget: this.fullFiles.limit,
      files: this.fullFiles.size,
    };
  }
  async read(spec: RangeSpec, signal: AbortSignal): Promise<ArrayBuffer> {
    if (signal.aborted) throw abortError();
    const cached = this.fullFiles.get(spec.url);
    if (cached) return cached.slice(spec.start, spec.end + 1);
    const probe = this.probing.get(spec.url);
    if (probe) {
      await probe;
      if (signal.aborted) throw abortError();
      const full = this.fullFiles.get(spec.url);
      if (full) return full.slice(spec.start, spec.end + 1);
    }
    const request = this.download(spec, signal);
    if (!this.capable.has(spec.url)) this.probing.set(spec.url, request);
    try {
      return await request;
    } finally {
      if (this.probing.get(spec.url) === request) this.probing.delete(spec.url);
    }
  }
  private async download(spec: RangeSpec, signal: AbortSignal) {
    const response = await this.fetcher(spec.url, {
      headers: { Range: `bytes=${spec.start}-${spec.end}` },
      signal,
    });
    if (!response.ok) throw Error(`Frame download failed: ${response.status}`);
    const buffer = await response.arrayBuffer();
    if (response.status === 206) {
      const header = response.headers.get("content-range");
      const match = header?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/);
      if (
        !match ||
        Number(match[1]) !== spec.start ||
        Number(match[2]) !== spec.end ||
        (match[3] !== "*" && Number(match[3]) !== spec.total) ||
        buffer.byteLength !== spec.end - spec.start + 1
      )
        throw Error("Invalid partial response");
      this.capable.add(spec.url);
      return buffer;
    }
    if (response.status !== 200 || buffer.byteLength !== spec.total)
      throw Error("Invalid full-file response");
    if (!this.fullFiles.set(spec.url, buffer, buffer.byteLength))
      throw Error("Full-file fallback exceeds memory budget");
    return buffer.slice(spec.start, spec.end + 1);
  }
  clear() {
    this.fullFiles.clear();
    this.probing.clear();
    this.capable.clear();
  }
}

export async function readFrames(
  client: RangeClient,
  pack: PackIndex,
  from: number,
  to: number,
  base: string,
  signal: AbortSignal,
): Promise<FrameBlob[]> {
  const output: FrameBlob[] = [];
  for (const part of rangesFor(pack, from, to)) {
    const buffer = await client.read(
      { ...part, url: new URL(part.url, base).href },
      signal,
    );
    for (let i = part.first; i < part.last; i++) {
      const offset = part.offsets[i - part.first] - part.start;
      output.push({
        frame: i,
        blob: new Blob([buffer.slice(offset, offset + pack.l[i])], {
          type: "image/webp",
        }),
      });
    }
  }
  return output;
}
