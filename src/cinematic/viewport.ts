import { DATA } from "./data.ts";
import { interpolate, TOTAL } from "./timeline.ts";
import type { Profile, ReelName } from "./types.ts";

const LAND = {
  film: [
    [0, 1.3, 0.65],
    [192, 1.3, 0.65],
    [236, 1, 0.5],
    [408, 1, 0.5],
  ],
};
export class Viewport {
  width = 0;
  height = 0;
  boundedWidth = 0;
  inset = 0;
  pixelsPerUnit = 8;
  scale = 1;
  x = 0;
  y = 0;
  readonly profile: Profile;
  private stage: HTMLElement;
  private portrait: Record<string, number[][]> = {};
  constructor(profile: Profile, stage: HTMLElement) {
    this.profile = profile;
    this.stage = stage;
    stage.style.width = `${profile.width}px`;
    stage.style.height = `${profile.height}px`;
    this.measure();
  }
  measure() {
    const root = document.documentElement;
    const width = root.clientWidth,
      height = Math.max(
        document.getElementById("probe")!.offsetHeight,
        innerHeight,
      );
    if (this.width === width && Math.abs(height - this.height) < 140)
      return false;
    this.width = width;
    this.height = height;
    this.boundedWidth = Math.min(width, Math.round(height * 2.1));
    this.inset = (width - this.boundedWidth) / 2;
    this.pixelsPerUnit = Math.max(6, Math.round(height * 0.009));
    root.classList.toggle("tall", this.profile.tall);
    root.classList.toggle("wide", this.inset > 0);
    root.style.setProperty("--bx", `${this.inset}px`);
    document.getElementById("track")!.style.height =
      `${this.pixelsPerUnit * TOTAL + height}px`;
    if (this.profile.tall) {
      const cover = Math.min(DATA.v.cover, ((width / height) * 9) / 16);
      this.portrait = Object.fromEntries(
        Object.entries(DATA.v.tp).map(([name, keys]) => [
          name,
          keys.map((key) => [key[0], key[1] || cover, key[2]]),
        ]),
      );
    }
    return true;
  }
  place(name: ReelName, frame: number) {
    const { width: fw, height: fh, tall } = this.profile;
    let scale = Math.max(this.boundedWidth / fw, this.height / fh),
      anchor = 0.5;
    if (tall) {
      const [, cropWidth, center] = interpolate(this.portrait[name], frame);
      scale = this.width / (fw * cropWidth);
      this.x = Math.min(
        0,
        Math.max(this.width - fw * scale, this.width / 2 - center * fw * scale),
      );
      this.y = (this.height - fh * scale) * 0.3;
    } else {
      if (name === "film") {
        const key = interpolate(LAND.film, frame);
        scale *= key[1];
        anchor = key[2];
      }
      const width = fw * scale,
        height = fh * scale;
      this.x = this.inset + this.boundedWidth * anchor - width / 2;
      this.x =
        width <= this.boundedWidth
          ? this.inset + (this.boundedWidth - width) / 2
          : Math.min(
              this.inset,
              Math.max(this.inset + this.boundedWidth - width, this.x),
            );
      this.y =
        height >= this.height
          ? (this.height - height) / 2
          : Math.max(
              56,
              this.height *
                (name === "film"
                  ? 0.42
                  : 0.42 +
                    0.06 * Math.min(1, name[0] === "r" ? 1 : frame / 72)) -
                height / 2,
            );
    }
    this.scale = scale;
    this.stage.style.transform = `translate3d(${this.x}px,${this.y}px,0) scale(${scale})`;
  }
  positionHotspots(element: HTMLElement) {
    element.style.transform = `translate3d(${this.x}px,${this.y}px,0)`;
    element.style.width = `${this.profile.width * this.scale}px`;
    element.style.height = `${this.profile.height * this.scale}px`;
  }
  boxed(element: HTMLElement, kind: string) {
    if (!this.profile.tall) {
      element.style.left = "";
      element.style.width = "";
      return;
    }
    const box = DATA.v.fijos[kind];
    element.style.left = `${box[0] * 100}%`;
    element.style.width = `${(box[1] - box[0]) * 100}%`;
  }
}
