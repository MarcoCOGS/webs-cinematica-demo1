import { test } from "node:test";
import assert from "node:assert/strict";
import { ByteCache } from "../../src/cinematic/cache.ts";
import {
  PreviewParser,
  RangeClient,
  rangesFor,
  readFrames,
} from "../../src/cinematic/protocol.ts";

test("bitmap ownership is released on byte eviction and repeated teardown is safe", () => {
  const released: string[] = [];
  const cache = new ByteCache<string>(10, (item) => released.push(item));
  cache.set("a", "a", 6);
  cache.set("b", "b", 4);
  cache.get("a");
  cache.set("c", "c", 4);
  assert.deepEqual(released, ["b"]);
  assert.equal(cache.bytes, 10);
  cache.clear();
  cache.clear();
  assert.deepEqual(released, ["b", "a", "c"]);
  assert.equal(cache.bytes, 0);
});

function preview() {
  const buffer = new ArrayBuffer(4 + 16 + 24),
    view = new DataView(buffer);
  view.setUint32(0, 2, true);
  view.setUint32(4, 0, true);
  view.setUint32(8, 12, true);
  view.setUint32(12, 8, true);
  view.setUint32(16, 12, true);
  return new Uint8Array(buffer);
}
test("streaming preview survives split headers and sparse frame IDs", () => {
  const parser = new PreviewParser(9),
    data = preview();
  const received = [];
  for (let i = 0; i < data.length; i += 3)
    received.push(...parser.push(data.slice(i, i + 3)));
  parser.finish();
  assert.deepEqual(
    received.map((item) => item.frame),
    [0, 8],
  );
  assert.deepEqual(
    received.map((item) => item.blob.size),
    [12, 12],
  );
});
test("truncated and malicious preview indexes fail instead of hanging", () => {
  const truncated = new PreviewParser(9);
  truncated.push(preview().slice(0, -1));
  assert.throws(() => truncated.finish(), /Truncated/);
  const duplicate = preview();
  new DataView(duplicate.buffer).setUint32(12, 0, true);
  assert.throws(
    () => new PreviewParser(9).push(duplicate),
    /Invalid preview index/,
  );
});
test("ranges reset offsets at file boundaries", () => {
  const parts = rangesFor(
    { f: ["a.bin", "b.bin"], s: [0, 2], l: [12, 15, 18, 21] },
    1,
    4,
  );
  assert.deepEqual(
    parts.map(({ start, end, total }) => ({ start, end, total })),
    [
      { start: 12, end: 26, total: 27 },
      { start: 0, end: 38, total: 39 },
    ],
  );
});
test("a server returning 200 is downloaded once for concurrent intervals", async () => {
  let requests = 0;
  const bytes = new Uint8Array(40).map((_, i) => i);
  const client = new RangeClient(100, (async () => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return new Response(bytes);
  }) as typeof fetch);
  const controller = new AbortController();
  const make = (start: number, end: number) =>
    client.read(
      { url: "https://example.test/reel.bin", start, end, total: 40 },
      controller.signal,
    );
  const [first, second] = await Promise.all([make(0, 9), make(10, 19)]);
  assert.equal(requests, 1);
  assert.deepEqual([...new Uint8Array(first)], [...bytes.slice(0, 10)]);
  assert.deepEqual([...new Uint8Array(second)], [...bytes.slice(10, 20)]);
});
test("range downloads preserve the browser fetch receiver", async () => {
  const client = new RangeClient(100, async function (
    this: unknown,
    _url: RequestInfo | URL,
    options?: RequestInit,
  ) {
    assert.equal(
      this,
      globalThis,
      "Window/Worker fetch must receive its own global",
    );
    assert.equal(new Headers(options?.headers).get("range"), "bytes=0-3");
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: { "content-range": "bytes 0-3/4" },
    });
  } as typeof fetch);
  const result = await client.read(
    { url: "https://example.test/frame.bin", start: 0, end: 3, total: 4 },
    new AbortController().signal,
  );
  assert.deepEqual([...new Uint8Array(result)], [1, 2, 3, 4]);
});
test("invalid 206 bodies fail and an aborted request never produces frames", async () => {
  const client = new RangeClient(
    100,
    (async () =>
      new Response(new Uint8Array(5), {
        status: 206,
        headers: { "content-range": "bytes 0-9/20" },
      })) as typeof fetch,
  );
  const controller = new AbortController();
  await assert.rejects(
    client.read(
      { url: "https://example.test/a", start: 0, end: 9, total: 20 },
      controller.signal,
    ),
    /Invalid partial/,
  );
  controller.abort();
  await assert.rejects(
    readFrames(
      client,
      { f: ["a"], s: [0], l: [10, 10] },
      0,
      1,
      "https://example.test/",
      controller.signal,
    ),
    { name: "AbortError" },
  );
});
