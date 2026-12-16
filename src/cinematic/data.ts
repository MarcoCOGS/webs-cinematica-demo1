import index from "./sequence-index.json" with { type: "json" };
import type { Profile, ReferenceData } from "./types.ts";

export const DATA = index as ReferenceData;
export const MEDIA_VERSION = "2f62de9ec9";
export const mediaUrl = (file: string) =>
  `${import.meta.env.BASE_URL}media/blackline/${MEDIA_VERSION}/${file}`;
export const COLORS = [
  ["Midnight blue", "#16306e"],
  ["Satin black", "#1b1c20"],
  ["Racing green", "#0d3b2a"],
  ["Candy red", "#a3101e"],
] as const;

export function detectProfile(): Profile {
  const memory =
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const mobile = Math.min(screen.width, screen.height) < 700 || memory <= 3;
  const tall = innerWidth < innerHeight;
  const saveData = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection?.saveData;
  const big =
    !mobile &&
    !coarse &&
    memory >= 8 &&
    !saveData &&
    Math.max(innerWidth, (innerHeight * 16) / 9) *
      Math.min(devicePixelRatio, 2) >
      2050;
  const lite = mobile || tall || coarse;
  return {
    tall,
    mobile,
    lite,
    prefix: mobile ? "m" : big ? "g" : "f",
    stills: tall ? "sv" : mobile ? "sm" : "s",
    width: tall || mobile ? 1280 : big ? 2560 : 1920,
    height: tall || mobile ? 720 : big ? 1440 : 1080,
    near: lite ? 6 : big ? 8 : 12,
    bitmapBudget: (lite ? 64 : 160) * 1024 ** 2,
    blobBudget: (lite ? 24 : 64) * 1024 ** 2,
    concurrency: lite ? 2 : 4,
  };
}
