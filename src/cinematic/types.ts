export type ReelName = "film" | "tm" | "tc" | "rm" | "rc";
export type Vehicle = "m" | "c";
export type Mode = "scroll" | "go" | "bay" | "unspin" | "back";
export interface PackIndex {
  f: string[];
  s: number[];
  l: number[];
}
export interface ReferenceData {
  n: Record<ReelName, number>;
  pk: Record<string, PackIndex>;
  v: {
    tp: Record<ReelName, number[][]>;
    cover: number;
    fijos: Record<string, number[]>;
    cajas: Partial<Record<ReelName, number[] | number[][]>>;
    placas: Record<string, number[]>;
    ancho: Partial<Record<ReelName, number>>;
  };
}
export interface Profile {
  tall: boolean;
  mobile: boolean;
  lite: boolean;
  prefix: "f" | "g" | "m";
  stills: "sv" | "sm" | "s";
  width: number;
  height: number;
  near: number;
  bitmapBudget: number;
  blobBudget: number;
  concurrency: number;
}
export interface FrameBlob {
  frame: number;
  blob: Blob;
}
export interface PickedFrame {
  bitmap: ImageBitmap;
  frame: number;
  exact: boolean;
  quality: "high" | "low";
}
export const abortError = () =>
  new DOMException("Operation cancelled", "AbortError");
export const isAbort = (error: unknown) =>
  error instanceof Error && error.name === "AbortError";
