import { RangeClient, readFrames, streamPreview } from "./protocol.ts";
import type { PackIndex } from "./types.ts";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const jobs = new Map<number, AbortController>();
let ranges = new RangeClient();
scope.onmessage = async ({ data }: MessageEvent) => {
  if (data.kind === "configure") {
    if (typeof createImageBitmap !== "function") {
      scope.postMessage({ unsupported: true });
      return;
    }
    ranges.clear();
    ranges = new RangeClient(data.budget);
    return;
  }
  if (data.kind === "cancel") {
    jobs.get(data.id)?.abort();
    return;
  }
  const controller = new AbortController();
  jobs.set(data.id, controller);
  try {
    if (data.kind === "preview") {
      await streamPreview(
        data.url,
        data.frames,
        (items) => scope.postMessage({ id: data.id, progress: items }),
        controller.signal,
      );
      scope.postMessage({ id: data.id, result: null });
    } else if (data.kind === "range") {
      const items = await readFrames(
        ranges,
        data.pack as PackIndex,
        data.from,
        data.to,
        data.base,
        controller.signal,
      );
      if (!controller.signal.aborted)
        scope.postMessage({
          id: data.id,
          result: items,
          rangeStats: ranges.stats,
        });
    } else if (data.kind === "decode") {
      const bitmap = await createImageBitmap(data.blob);
      if (controller.signal.aborted) bitmap.close();
      else scope.postMessage({ id: data.id, result: bitmap }, [bitmap]);
    }
  } catch (error) {
    if (!controller.signal.aborted)
      scope.postMessage({
        id: data.id,
        error: error instanceof Error ? error.message : String(error),
      });
  } finally {
    jobs.delete(data.id);
  }
};
