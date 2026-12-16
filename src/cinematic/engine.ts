import { COLORS, DATA, detectProfile, mediaUrl } from "./data.ts";
import { FrameStore } from "./frames.ts";
import { Viewport } from "./viewport.ts";
import {
  at,
  clamp,
  CUES,
  END,
  GO,
  shortestAngle,
  STATIC_FRAMES,
  staticStep,
  TOTAL,
  uOf,
  wrap,
} from "./timeline.ts";
import type { Mode, Profile, ReelName, Vehicle } from "./types.ts";

const element = <T extends HTMLElement = HTMLElement>(id: string) => {
  const node = document.getElementById(id);
  if (!node) throw Error(`Missing interface element: ${id}`);
  return node as T;
};
const interactive = (node: HTMLElement, enabled: boolean) => {
  if (node.inert === enabled) node.inert = !enabled;
  const hidden = String(!enabled);
  if (node.getAttribute("aria-hidden") !== hidden)
    node.setAttribute("aria-hidden", hidden);
};
interface Drag {
  x: number;
  x0: number;
  y0: number;
  time: number;
  moved: number;
  id: number;
}
interface Wipe {
  start: number;
  color: number;
  generation: number;
}
interface ScrollAnimation {
  start: number;
  from: number;
  to: number;
  duration: number;
}

export class CinematicEngine {
  private root = document.documentElement;
  private events = new AbortController();
  private store: FrameStore;
  private profile: Profile;
  private viewport: Viewport;
  private view = element("view");
  private stage = element("stage");
  private canvas = element<HTMLCanvasElement>("film");
  private context: CanvasRenderingContext2D;
  private video = element<HTMLVideoElement>("lp-hero");
  private navigation = element("nav");
  private main = element("main");
  private hotspots = element("hots");
  private dialog = element("configurator");
  private bay = element("bay");
  private out = element<HTMLButtonElement>("out");
  private bar = element("bar");
  private shadeLeft = element("shadeL");
  private shadeBottom = element("shadeB");
  private initial = element<HTMLImageElement>("st-start");
  private hero = element<HTMLImageElement>("st-hero");
  private vehicles = element<HTMLImageElement>("st-veh");
  private base = element<HTMLImageElement>("st-base");
  private colorA = element<HTMLImageElement>("st-a");
  private colorB = element<HTMLImageElement>("st-b");
  private cues = CUES.map(([id, start, end]) => ({
    node: element(id),
    start,
    end,
  }));
  private plates = new Map<
    string,
    { node: HTMLImageElement; opacity: number }
  >();
  private layerTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
  private coarseQuery = matchMedia("(pointer: coarse)");
  private reduced = this.reducedQuery.matches;
  private mode: Mode = "scroll";
  private active: ReelName = "film";
  private vehicle: Vehicle | null = null;
  private position = 0;
  private progress = 0;
  private spin = 0;
  private drag: Drag | null = null;
  private homing = false;
  private color = 0;
  private wantedColor = 0;
  private wipe: Wipe | null = null;
  private wipeGeneration = 0;
  private scrollAnimation: ScrollAnimation | null = null;
  private raf = 0;
  private lastTime = 0;
  private renderedKey = "";
  private renderedBitmap: ImageBitmap | null = null;
  private lastFrame = -1;
  private lastDirection = 1;
  private disposed = false;
  private generation = 0;
  private ready = false;
  private staticMode = false;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private motionPaused = false;
  private videoPlaying = false;
  private playPending = false;
  private videoToken = 0;
  private savedFocus: HTMLElement | null = null;
  private firstError: string | null = null;
  private forceMain = false;

  constructor(options: { forceMain?: boolean } = {}) {
    if (typeof createImageBitmap !== "function")
      throw Error("Image bitmap decoding is unavailable");
    const context = this.canvas.getContext("2d", { alpha: false });
    if (!context) throw Error("Canvas is unavailable");
    this.context = context;
    this.forceMain = options.forceMain ?? false;
    this.root.classList.remove("static-mode", "lock");
    delete this.root.dataset.sceneReady;
    this.navigation.style.opacity = "";
    this.navigation.style.pointerEvents = "";
    interactive(this.navigation, true);
    interactive(this.main, true);
    interactive(this.dialog, false);
    this.bay.classList.remove("on");
    this.out.classList.remove("on");
    this.bar.style.opacity = "0";
    element("asset-status").hidden = true;
    this.profile = detectProfile();
    this.viewport = new Viewport(this.profile, this.stage);
    this.store = this.createStore();
    this.root.classList.toggle("reduced-motion", this.reduced);
    this.initializeMedia();
    this.bindEvents();
    this.setMode("scroll");
    this.viewport.place("film", 0);
    this.updateCues(0);
    this.schedule();
    this.after(() => {
      if (!this.renderedKey) this.showStaticView();
    }, 8000);
    history.scrollRestoration = "manual";
    scrollTo(0, 0);
  }
  private createStore() {
    return new FrameStore(
      this.profile,
      () => this.schedule(),
      (error) => this.mediaError(error),
      this.forceMain,
    );
  }
  private after(callback: () => void, duration: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.disposed) callback();
    }, duration);
    this.timers.add(timer);
    return timer;
  }
  private listen(
    target: EventTarget,
    name: string,
    callback: (event: any) => void,
    passive = false,
  ) {
    target.addEventListener(name, callback as EventListener, {
      signal: this.events.signal,
      passive,
    });
  }
  private mediaError(error: unknown) {
    if (this.disposed) return;
    this.firstError ??= error instanceof Error ? error.message : String(error);
  }
  private image(node: HTMLImageElement, file: string) {
    const src = mediaUrl(file);
    if (node.getAttribute("src") === src) return;
    node.src = src;
    const generation = this.generation;
    node
      .decode()
      .then(() => {
        if (!this.disposed && generation === this.generation) this.schedule();
      })
      .catch((error) => this.mediaError(error));
  }
  private isReady(image: HTMLImageElement) {
    return image.complete && image.naturalWidth > 0;
  }
  private layer(node: HTMLElement, on: boolean) {
    const existing = node.classList.contains("on");
    if (existing === on && (!on || !node.classList.contains("gone"))) return;
    const timer = this.layerTimers.get(node);
    if (timer) clearTimeout(timer);
    this.layerTimers.delete(node);
    if (on) {
      node.classList.remove("gone");
      node.classList.add("on");
    } else {
      node.classList.remove("on");
      this.layerTimers.set(
        node,
        setTimeout(
          () => {
            this.layerTimers.delete(node);
            if (!this.disposed && !node.classList.contains("on"))
              node.classList.add("gone");
          },
          this.reduced ? 0 : 400,
        ),
      );
    }
  }
  private initializeMedia() {
    this.canvas.width = this.profile.width;
    this.canvas.height = this.profile.height;
    this.renderedKey = "";
    this.renderedBitmap = null;
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.videoPlaying = this.playPending = false;
    this.videoToken++;
    for (const node of [
      this.hero,
      this.vehicles,
      this.base,
      this.colorA,
      this.colorB,
      this.video,
    ])
      this.layer(node, false);
    this.plates.clear();
    for (const [name, [top, bottom]] of Object.entries(DATA.v.placas)) {
      const node = element<HTMLImageElement>(`pl-${name}`);
      node.style.top = `${-top * 100}%`;
      node.style.height = `${(1 + top + bottom) * 100}%`;
      node.style.display = "none";
      node.style.opacity = "0";
      this.plates.set(name, { node, opacity: 0 });
    }
    if (this.profile.tall) {
      this.loadPlate("start0");
      this.loadPlate("start1");
    }
    this.viewport.boxed(this.initial, "start");
    this.image(this.initial, `${this.profile.stills}/start.webp`);
    this.layer(this.initial, true);
  }
  private loadPlate(name: string) {
    const plate = this.plates.get(name);
    if (plate) this.image(plate.node, `sv/pl_${name}.webp`);
  }
  private showPlates(values: Record<string, number>) {
    for (const [name, plate] of this.plates) {
      const opacity = this.profile.tall ? values[name] || 0 : 0;
      if (opacity === plate.opacity) continue;
      plate.opacity = opacity;
      plate.node.style.opacity = String(opacity);
      plate.node.style.display = opacity ? "" : "none";
    }
  }
  private sceneReady() {
    if (this.ready) return;
    this.ready = true;
    element("veil").classList.add("off");
    this.root.dataset.sceneReady = "true";
    performance.mark("blackline:firstSceneReady");
  }
  private updateCues(unit: number, hidden = false) {
    let left = 0;
    const currentStatic = staticStep(unit);
    this.cues.forEach((cue, index) => {
      const fadeIn = Math.min(1, (unit - cue.start) / 7),
        fadeOut = Math.min(1, (cue.end - unit) / 7);
      const opacity = hidden
        ? 0
        : this.reduced
          ? Number(index === currentStatic)
          : Math.max(0, Math.min(fadeIn, fadeOut));
      const y = this.reduced
        ? 0
        : (fadeIn < fadeOut ? 26 : -18) * (1 - opacity);
      const mid = !this.profile.tall && cue.node.dataset.pos === "mid";
      cue.node.style.opacity = String(opacity);
      cue.node.style.transform = `translate3d(0,${mid ? `calc(-50% + ${y}px)` : `${y}px`},0)`;
      cue.node.classList.toggle("live", opacity > 0.6);
      interactive(cue.node, opacity > 0.6);
      if (mid && cue.node.id !== "c-light") left = Math.max(left, opacity);
    });
    this.shadeLeft.style.opacity = String(left);
    this.shadeBottom.style.opacity = this.profile.tall ? "1" : "0";
  }
  private hotspotsVisible(on: boolean) {
    interactive(this.hotspots, on);
    element("hmoto").classList.toggle("on", on);
    element("hcoche").classList.toggle("on", on);
  }
  private setMode(mode: Mode) {
    this.mode = mode;
    this.root.dataset.mode = mode;
  }
  private showDialog(on: boolean) {
    interactive(this.dialog, on);
    this.navigation.inert = on;
    this.main.inert = on;
    this.navigation.style.opacity = on ? "0" : "1";
    this.navigation.style.pointerEvents = on ? "none" : "";
    this.root.classList.toggle("lock", on);
  }
  private activateBay() {
    this.setMode("bay");
    this.active = `r${this.vehicle}` as ReelName;
    this.position = 0;
    this.bay.classList.add("on");
    this.out.classList.add("on");
    element("tip").textContent = "Drag to turn it round";
    element("tip").style.opacity = "1";
    this.store.request(this.active, 0, 1, this.reduced);
    this.after(() => this.out.focus({ preventScroll: true }), 0);
  }
  enter(vehicle: Vehicle) {
    if (this.disposed || this.staticMode || this.mode !== "scroll") return;
    this.savedFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : element(vehicle === "m" ? "hmoto" : "hcoche");
    this.vehicle = vehicle;
    this.cancelScroll();
    this.clearColor();
    this.showDialog(true);
    this.hotspotsVisible(false);
    this.setMode("go");
    this.active = `t${vehicle}` as ReelName;
    this.position = 0;
    this.spin = 0;
    this.updateCues(this.progress, true);
    this.ambient(false);
    element("bay-h").textContent =
      vehicle === "m"
        ? "Pick a wrap for the bike."
        : "Pick a wrap for the car.";
    this.paintColors();
    this.image(
      this.base,
      `${this.profile.stills}/${vehicle === "m" ? "moto" : "coche"}_0.webp`,
    );
    for (const node of [this.base, this.colorA, this.colorB])
      this.viewport.boxed(node, vehicle === "m" ? "moto" : "coche");
    if (this.profile.tall) this.loadPlate(vehicle === "m" ? "moto" : "coche");
    this.store.prepare(`r${vehicle}` as ReelName);
    if (this.reduced) this.activateBay();
    this.renderedKey = "";
    this.schedule();
  }
  leave() {
    if (this.mode === "scroll" || this.disposed) return;
    this.releaseDrag();
    this.clearColor();
    this.spin = 0;
    this.bay.classList.remove("on");
    this.out.classList.remove("on");
    this.layer(this.base, false);
    if (this.reduced || this.mode === "go" || this.mode === "back")
      this.finishReturn();
    else this.setMode("unspin");
    this.schedule();
  }
  private finishReturn() {
    this.setMode("scroll");
    this.active = "film";
    this.position = at(this.progress).frame;
    this.showDialog(false);
    this.renderedKey = "";
    this.updateCues(this.progress);
    const focus = this.savedFocus;
    this.savedFocus = null;
    this.after(() => {
      this.hotspotsVisible(
        at(this.progress).hold === END &&
          at(this.progress).progress > 0.06 &&
          at(this.progress).progress < 0.56,
      );
      if (focus && !focus.closest("[inert]"))
        focus.focus({ preventScroll: true });
    }, 0);
  }
  private paintColors() {
    const group = element("sw");
    if (!group.children.length) {
      for (const [index, [name, value]] of COLORS.entries()) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.color = String(index);
        const swatch = document.createElement("i");
        swatch.style.setProperty("--c", value);
        swatch.setAttribute("aria-hidden", "true");
        button.append(swatch, document.createTextNode(name));
        group.append(button);
      }
    }
    for (const button of group.querySelectorAll<HTMLButtonElement>("button"))
      button.setAttribute(
        "aria-pressed",
        String(Number(button.dataset.color) === this.wantedColor),
      );
  }
  private clearColor() {
    this.wipeGeneration++;
    this.wipe = null;
    this.color = this.wantedColor = 0;
    this.homing = false;
    this.layer(this.colorA, false);
    this.layer(this.colorB, false);
    this.colorB.style.clipPath = "";
    this.bar.style.opacity = "0";
  }
  private selectColor(color: number) {
    if (this.mode !== "bay" || color === this.wantedColor) return;
    this.wantedColor = color;
    this.paintColors();
    this.spin = 0;
    const angle = wrap(this.position, DATA.n[this.active]);
    if (!this.reduced && angle > 0.5 && angle < DATA.n[this.active] - 0.5)
      this.homing = true;
    else {
      this.position = 0;
      void this.startWipe();
    }
    this.schedule();
  }
  private async startWipe() {
    const color = this.wantedColor,
      generation = ++this.wipeGeneration;
    this.wipe = null;
    this.layer(this.colorB, false);
    this.colorB.style.clipPath = "";
    if (color === this.color) return;
    const src = mediaUrl(
      `${this.profile.stills}/${this.vehicle === "m" ? "moto" : "coche"}_${color}.webp`,
    );
    this.colorB.src = src;
    try {
      await this.colorB.decode();
    } catch (error) {
      this.mediaError(error);
      return;
    }
    if (
      this.disposed ||
      this.mode !== "bay" ||
      generation !== this.wipeGeneration
    )
      return;
    this.colorB.style.clipPath = "inset(0 100% 0 0)";
    this.colorB.style.zIndex = "2";
    this.colorA.style.zIndex = "1";
    this.layer(this.colorB, true);
    this.wipe = { start: performance.now(), color, generation };
    this.schedule();
  }
  private updateWipe(now: number) {
    const wipe = this.wipe;
    if (!wipe) return;
    const t = this.reduced ? 1 : Math.min(1, (now - wipe.start) / 700),
      eased = 1 - (1 - t) ** 3;
    this.colorB.style.clipPath = `inset(0 ${(1 - eased) * 100}% 0 0)`;
    this.bar.style.transform = `translateX(${eased * 2000}%)`;
    this.bar.style.left = "0";
    this.bar.style.opacity = String(t < 0.85 ? 1 : (1 - t) / 0.15);
    if (t === 1) {
      this.colorB.style.clipPath = "";
      this.layer(this.colorA, false);
      [this.colorA, this.colorB] = [this.colorB, this.colorA];
      this.color = wipe.color;
      this.wipe = null;
      this.bar.style.opacity = "0";
    }
  }
  private showTip(message: string) {
    if (this.tipTimer) clearTimeout(this.tipTimer);
    const tip = element("tip");
    tip.textContent = message;
    tip.style.opacity = "1";
    this.tipTimer = this.after(() => {
      tip.style.opacity = "0";
      this.tipTimer = null;
    }, 3200);
  }
  private releaseDrag() {
    if (this.drag && this.view.hasPointerCapture(this.drag.id))
      this.view.releasePointerCapture(this.drag.id);
    this.drag = null;
    this.view.classList.remove("drag");
  }
  private rotate(direction: number) {
    if (this.mode !== "bay") return;
    if (this.color || this.wantedColor) {
      this.clearColor();
      this.paintColors();
      this.showTip(
        "Turning shows the original blue. Pick a colour to see it wrapped.",
      );
    }
    this.homing = false;
    this.spin = 0;
    this.position += (direction * DATA.n[this.active]) / 12;
    this.schedule();
  }
  private bindEvents() {
    this.listen(window, "scroll", () => this.schedule(), true);
    this.listen(window, "online", () => {
      this.store.retry();
      this.schedule();
    });
    this.listen(
      window,
      "resize",
      () => {
        if (this.resizeTimer) clearTimeout(this.resizeTimer);
        this.resizeTimer = this.after(() => this.resize(), 100);
      },
      true,
    );
    if (window.visualViewport)
      this.listen(visualViewport!, "resize", () => this.schedule(), true);
    this.listen(document, "visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.lastTime = 0;
        this.video.pause();
        this.videoPlaying = false;
        this.videoToken++;
        this.playPending = false;
      } else this.schedule();
    });
    this.listen(this.reducedQuery, "change", () => {
      this.reduced = this.reducedQuery.matches;
      this.root.classList.toggle("reduced-motion", this.reduced);
      this.cancelScroll();
      this.spin = 0;
      if (this.mode !== "scroll" && this.mode !== "bay") this.leave();
      if (this.reduced) this.ambient(false);
      this.renderedKey = "";
      this.schedule();
    });
    for (const name of ["wheel", "touchstart"])
      this.listen(window, name, () => this.cancelScroll(), true);
    this.listen(document, "keydown", (event: KeyboardEvent) => {
      if (event.key !== "Tab") this.cancelScroll();
      if (this.mode === "scroll") return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.leave();
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        this.rotate(event.key === "ArrowLeft" ? -1 : 1);
      }
      if (event.key === "Tab") {
        const buttons = [
          ...this.dialog.querySelectorAll<HTMLButtonElement>("button"),
        ].filter((button) => !button.disabled && !button.closest("[inert]"));
        const first = buttons[0],
          last = buttons.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    });
    this.listen(element("hmoto"), "click", () => this.enter("m"));
    this.listen(element("hcoche"), "click", () => this.enter("c"));
    for (const [id, vehicle] of [
      ["hmoto", "m"],
      ["hcoche", "c"],
    ] as const) {
      const prepare = () => {
        if (!this.staticMode) this.store.prepare(`t${vehicle}`);
      };
      this.listen(element(id), "pointerenter", prepare, true);
      this.listen(element(id), "focus", prepare);
    }
    this.listen(this.out, "click", () => this.leave());
    this.listen(element("turn-left"), "click", () => this.rotate(-1));
    this.listen(element("turn-right"), "click", () => this.rotate(1));
    this.listen(element("sw"), "click", (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        "button[data-color]",
      );
      if (button) this.selectColor(Number(button.dataset.color));
    });
    this.listen(this.view, "pointerdown", (event: PointerEvent) => {
      if (this.mode !== "bay" || event.button !== 0) return;
      this.drag = {
        x: event.clientX,
        x0: event.clientX,
        y0: event.clientY,
        time: performance.now(),
        moved: 0,
        id: event.pointerId,
      };
      this.spin = 0;
      this.homing = false;
      this.view.setPointerCapture(event.pointerId);
      this.view.classList.add("drag");
    });
    this.listen(this.view, "pointermove", (event: PointerEvent) => {
      const drag = this.drag;
      if (!drag) return;
      const now = performance.now(),
        dx = event.clientX - drag.x,
        factor =
          DATA.n[this.active] / (Math.max(this.viewport.width, 520) * 1.25);
      this.position -= dx * factor;
      this.spin = ((-dx * factor) / Math.max(8, now - drag.time)) * 16.7;
      drag.x = event.clientX;
      drag.time = now;
      drag.moved += Math.abs(dx);
      if (drag.moved > 6) {
        if (this.color || this.wantedColor) {
          this.clearColor();
          this.paintColors();
          this.showTip(
            "Turning shows the original blue. Pick a colour to see it wrapped.",
          );
        } else if (!this.tipTimer) element("tip").style.opacity = "0";
      }
      this.schedule();
    });
    this.listen(this.view, "pointerup", (event: PointerEvent) => {
      const drag = this.drag;
      if (!drag) return;
      this.releaseDrag();
      if (this.reduced) this.spin = 0;
      if (
        drag.moved < 6 &&
        Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 8
      ) {
        this.spin = 0;
        const x =
          (event.clientX - this.viewport.x) /
          (this.profile.width * this.viewport.scale);
        const y =
          (event.clientY - this.viewport.y) /
          (this.profile.height * this.viewport.scale);
        const bounds =
          this.vehicle === "m"
            ? [0.16, 0.84, 0.14, 0.95]
            : [0.04, 0.96, 0.2, 0.93];
        if (x < bounds[0] || x > bounds[1] || y < bounds[2] || y > bounds[3])
          this.leave();
      }
      this.schedule();
    });
    this.listen(this.view, "pointercancel", () => {
      this.releaseDrag();
      this.spin = 0;
      this.schedule();
    });
    this.listen(this.view, "lostpointercapture", () => {
      if (this.drag) {
        this.drag = null;
        this.view.classList.remove("drag");
        this.spin = 0;
      }
    });
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      "[data-go]",
    ))
      this.listen(link, "click", (event: MouseEvent) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        const target = GO[link.dataset.go!];
        if (this.staticMode) {
          const ids: Record<string, string> = {
            top: "c-hero",
            wash: "c-wash",
            coat: "c-coat",
            wrap: "c-wrap",
            book: "c-end",
          };
          element(ids[link.dataset.go!]).scrollIntoView();
          return;
        }
        this.go(
          target,
          Math.min(
            3200,
            700 + Math.abs(target * this.viewport.pixelsPerUnit - scrollY) / 3,
          ),
        );
      });
    this.listen(element("cleanit"), "click", () =>
      this.staticMode
        ? element("c-wash").scrollIntoView()
        : this.go(uOf(120, 0.6), 4600),
    );
    this.listen(element("book"), "submit", (event: SubmitEvent) => {
      event.preventDefault();
      const message = element("demo");
      message.textContent =
        "Nothing was sent. Blackline is a design showcase by Ascenta Studio.";
      message.classList.add("sent");
    });
    element<HTMLButtonElement>("book-submit").disabled = false;
    this.listen(
      document.querySelector(".skip-link")!,
      "click",
      (event: MouseEvent) => {
        event.preventDefault();
        this.main.focus({ preventScroll: true });
      },
    );
    this.listen(this.video, "canplay", () => this.schedule());
    this.listen(this.canvas, "contextlost", (event: Event) => {
      event.preventDefault();
      this.renderedKey = "";
    });
    this.listen(this.canvas, "contextrestored", () => {
      this.renderedKey = "";
      this.renderedBitmap = null;
      this.schedule();
    });
    this.listen(element("motion-toggle"), "click", () => {
      this.motionPaused = !this.motionPaused;
      const button = element<HTMLButtonElement>("motion-toggle");
      button.setAttribute("aria-pressed", String(this.motionPaused));
      button.setAttribute(
        "aria-label",
        this.motionPaused
          ? "Resume ambient animation"
          : "Pause ambient animation",
      );
      button.textContent = this.motionPaused ? "▷" : "Ⅱ";
      this.schedule();
    });
  }
  private cancelScroll() {
    this.scrollAnimation = null;
  }
  go(unit: number, duration = 0) {
    if (this.mode !== "scroll" || this.disposed) return;
    const to = clamp(unit, 0, TOTAL) * this.viewport.pixelsPerUnit;
    if (this.reduced || !duration) {
      this.cancelScroll();
      scrollTo(0, to);
      this.schedule();
      return;
    }
    this.scrollAnimation = {
      start: performance.now(),
      from: scrollY,
      to,
      duration,
    };
    this.schedule();
  }
  private ambient(on: boolean) {
    on = on && !this.reduced && !this.motionPaused && !document.hidden;
    element("motion-toggle").hidden =
      !(this.mode === "scroll" && at(this.progress).hold === END) ||
      this.reduced;
    if (!on) {
      this.videoToken++;
      this.playPending = false;
      this.videoPlaying = false;
      this.video.pause();
      this.layer(this.video, false);
      this.layer(this.vehicles, false);
      return;
    }
    if (this.videoPlaying || this.playPending || this.video.readyState < 2)
      return;
    const token = ++this.videoToken;
    this.playPending = true;
    this.video.currentTime = 0;
    this.video
      .play()
      .then(() => {
        if (this.disposed || token !== this.videoToken) return;
        this.playPending = false;
        this.videoPlaying = true;
        this.layer(this.video, true);
        this.layer(this.vehicles, true);
      })
      .catch(() => {
        if (token === this.videoToken) this.playPending = false;
      });
  }
  private prepareEnd(frame: number) {
    if (frame > 140 && this.profile.tall) {
      this.image(this.hero, "sv/hero.webp");
      this.loadPlate("hero");
    }
    if (frame > 330) {
      this.store.prepare("tm");
      this.store.prepare("tc");
      this.image(this.vehicles, `${this.profile.stills}/hero_veh.webp`);
      if (!this.reduced && !this.video.getAttribute("src")) {
        this.video.src = mediaUrl("m/hero_humo.mp4");
        this.video.preload = "auto";
      }
    }
  }
  private updateMotion(now: number, step: number): number {
    let direction = this.lastDirection;
    if (this.mode === "scroll") {
      if (this.scrollAnimation) {
        const animation = this.scrollAnimation,
          t = Math.min(1, (now - animation.start) / animation.duration);
        const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        scrollTo(0, animation.from + (animation.to - animation.from) * ease);
        if (t === 1) this.scrollAnimation = null;
      }
      const target = clamp(scrollY / this.viewport.pixelsPerUnit, 0, TOTAL),
        delta = target - this.progress;
      direction = delta >= 0 ? 1 : -1;
      this.progress =
        this.reduced || Math.abs(delta) < 0.02
          ? target
          : this.progress +
            delta * (1 - (1 - (this.coarseQuery.matches ? 0.5 : 0.22)) ** step);
      const state = at(this.progress);
      this.position = this.reduced
        ? STATIC_FRAMES[staticStep(this.progress)]
        : state.frame;
      this.updateCues(this.progress);
      this.hotspotsVisible(
        state.hold === END && state.progress > 0.06 && state.progress < 0.56,
      );
      this.prepareEnd(this.position);
      if (this.profile.tall) {
        this.layer(this.hero, state.hold === END && this.isReady(this.hero));
        this.showPlates(
          this.position < 200
            ? { start0: 1, start1: clamp((this.position - 15) / 75, 0, 1) }
            : { hero: 1 },
        );
      }
    } else if (this.mode === "go" || this.mode === "back") {
      direction = this.mode === "go" ? 1 : -1;
      this.position += direction * step * 0.62;
      if (this.mode === "go" && this.position >= DATA.n[this.active] - 1)
        this.activateBay();
      else if (this.mode === "back" && this.position <= 0) this.finishReturn();
    } else if (this.mode === "unspin" || this.homing) {
      const angle = shortestAngle(this.position, DATA.n[this.active]);
      const speed = this.homing ? Math.max(2.4, Math.abs(angle) * 0.16) : 2.2;
      const movement =
        Math.sign(-angle) * Math.min(Math.abs(angle), step * speed);
      this.position = angle + movement;
      direction = Math.sign(movement) || 1;
      if (Math.abs(this.position) < 0.5) {
        if (this.mode === "unspin") {
          this.active = `t${this.vehicle}` as ReelName;
          this.position = DATA.n[this.active] - 1;
          this.setMode("back");
        } else {
          this.position = 0;
          this.homing = false;
          void this.startWipe();
        }
      }
    } else if (!this.drag && Math.abs(this.spin) > 0.01 && !this.reduced) {
      this.position += this.spin * step;
      this.spin *= 0.94 ** step;
      direction = Math.sign(this.spin) || 1;
    } else if (this.drag) direction = Math.sign(this.spin) || 1;
    return direction;
  }
  private updateLayers(frame: number) {
    if (this.profile.tall && this.mode !== "scroll") {
      const side = this.vehicle === "m" ? "moto" : "coche";
      const t =
        this.mode === "go" || this.mode === "back"
          ? clamp(this.position / (DATA.n[this.active] - 1), 0, 1)
          : 1;
      this.showPlates({ hero: 1, [side]: t });
      this.layer(this.hero, false);
    }
    const rest =
      this.mode === "bay" &&
      frame === 0 &&
      !this.homing &&
      Math.abs(this.spin) < 0.01 &&
      !(this.drag && this.drag.moved > 6);
    this.layer(this.base, rest && this.isReady(this.base));
    if (this.color && !rest && this.mode === "bay") {
      this.clearColor();
      this.paintColors();
    }
    this.layer(this.colorA, rest && this.color > 0);
    this.layer(
      this.initial,
      this.mode === "scroll" &&
        (this.progress < 0.5 || !this.renderedKey) &&
        this.isReady(this.initial),
    );
  }
  private render(frame: number) {
    const picked = this.store.pick(this.active, frame);
    if (!picked) return;
    const key = `${this.active}:${frame}:${picked.frame}:${picked.quality}`;
    if (key === this.renderedKey && picked.bitmap === this.renderedBitmap)
      return;
    const [width, height] = this.store.dimensions(this.active, picked.frame);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.profile.tall) {
      const box = this.store.box(this.active, picked.frame);
      this.canvas.style.left = `${box[0] * 100}%`;
      this.canvas.style.width = `${(box[1] - box[0]) * 100}%`;
    } else {
      this.canvas.style.left = "";
      this.canvas.style.width = "";
    }
    this.context.drawImage(picked.bitmap, 0, 0, width, height);
    this.renderedKey = key;
    this.renderedBitmap = picked.bitmap;
    this.sceneReady();
  }
  private tick = (now: number) => {
    this.raf = 0;
    if (this.disposed || this.staticMode || document.hidden) return;
    const delta = Math.min(50, now - this.lastTime || 16.7),
      step = delta / 16.7;
    this.lastTime = now;
    const direction = this.updateMotion(now, step);
    const frame =
      this.active[0] === "r"
        ? wrap(Math.round(this.position), DATA.n[this.active])
        : clamp(Math.round(this.position), 0, DATA.n[this.active] - 1);
    this.lastFrame = frame;
    this.lastDirection = direction;
    this.store.request(this.active, frame, direction, this.reduced);
    this.render(frame);
    this.viewport.place(
      this.active,
      this.active[0] === "r" ? 0 : this.position,
    );
    this.viewport.positionHotspots(this.hotspots);
    this.updateLayers(frame);
    this.updateWipe(now);
    this.ambient(
      this.mode === "scroll" &&
        at(this.progress).hold === END &&
        at(clamp(scrollY / this.viewport.pixelsPerUnit, 0, TOTAL)).hold ===
          END &&
        this.renderedKey.startsWith("film:408:408:high"),
    );
    if (this.isReady(this.initial)) this.sceneReady();
    const scrolling =
      this.mode === "scroll" &&
      Math.abs(
        this.progress - clamp(scrollY / this.viewport.pixelsPerUnit, 0, TOTAL),
      ) >= 0.02;
    const moving =
      (this.mode !== "scroll" && this.mode !== "bay") ||
      this.homing ||
      (!this.drag && Math.abs(this.spin) > 0.01 && !this.reduced);
    if (scrolling || moving || this.scrollAnimation || this.wipe)
      this.schedule();
    else this.lastTime = 0;
  };
  private schedule() {
    if (!this.raf && !this.disposed && !this.staticMode && !document.hidden)
      this.raf = requestAnimationFrame(this.tick);
  }
  private resize() {
    if (this.disposed || this.staticMode) return;
    const next = detectProfile(),
      unit = this.progress;
    if (
      next.tall !== this.profile.tall ||
      next.prefix !== this.profile.prefix
    ) {
      const previous = {
        mode: this.mode,
        vehicle: this.vehicle,
        position: this.position,
        color: this.color,
        focus: this.savedFocus,
      };
      this.releaseDrag();
      this.clearColor();
      this.generation++;
      this.store.destroy();
      this.profile = next;
      this.viewport = new Viewport(next, this.stage);
      this.store = this.createStore();
      this.initializeMedia();
      this.progress = unit;
      scrollTo(0, unit * this.viewport.pixelsPerUnit);
      if (previous.mode !== "scroll" && previous.vehicle) {
        this.setMode("scroll");
        this.enter(previous.vehicle);
        this.activateBay();
        this.position = previous.mode === "bay" ? previous.position : 0;
        if (previous.color) this.selectColor(previous.color);
        this.savedFocus = previous.focus;
      } else {
        this.active = "film";
        this.setMode("scroll");
      }
    } else if (this.viewport.measure())
      scrollTo(0, unit * this.viewport.pixelsPerUnit);
    this.renderedKey = "";
    this.schedule();
  }
  showStaticView() {
    if (this.disposed || this.staticMode) return;
    this.staticMode = true;
    this.root.classList.add("static-mode");
    this.root.classList.remove("lock");
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.video.pause();
    this.store.destroy();
    interactive(this.main, true);
    interactive(this.navigation, true);
    this.navigation.style.opacity = "1";
    this.navigation.style.pointerEvents = "";
    for (const cue of this.cues) interactive(cue.node, true);
    const status = element("asset-status");
    status.hidden = false;
    status.textContent =
      "The visual experience is unavailable. You can still explore the services below.";
    element("veil").classList.add("off");
    scrollTo(0, 0);
  }
  get stats() {
    return {
      mode: this.mode,
      sequence: this.active,
      frame: this.lastFrame,
      rendered: this.renderedKey,
      progress: this.progress,
      vehicle: this.vehicle,
      color: this.color,
      reduced: this.reduced,
      static: this.staticMode,
      ready: this.ready,
      disposed: this.disposed,
      profile: this.profile,
      error: this.firstError,
      rafActive: !!this.raf,
      ...this.store.stats,
    };
  }
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    this.wipeGeneration++;
    this.releaseDrag();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.events.abort();
    this.store.destroy();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    for (const timer of this.layerTimers.values()) clearTimeout(timer);
    this.layerTimers.clear();
    this.videoToken++;
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.root.classList.remove("lock");
    this.main.inert = false;
    this.navigation.inert = false;
    this.navigation.style.opacity = "";
    this.navigation.style.pointerEvents = "";
    this.main.querySelectorAll<HTMLElement>("[inert]").forEach((node) => {
      node.inert = false;
    });
  }
}
