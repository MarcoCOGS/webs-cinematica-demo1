import { CinematicEngine } from "./cinematic/engine.ts";

document.documentElement.classList.remove("no-js");
let engine: CinematicEngine | null = null;
const mount = () => {
  try {
    engine = new CinematicEngine();
  } catch (error) {
    console.error("The visual experience could not start.", error);
    document.documentElement.classList.add("static-mode");
    document.querySelectorAll<HTMLElement>("[inert]").forEach((node) => {
      node.inert = false;
    });
  }
};
mount();
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    engine?.destroy();
    engine = null;
  }
});
window.addEventListener("pageshow", () => {
  if (!engine) mount();
});

if (import.meta.env.DEV || import.meta.env.MODE === "test") {
  const debug = {
    get engine() {
      return engine;
    },
    stats: () => engine?.stats,
    seek: (unit: number) => engine?.go(unit),
    enter: (vehicle: "m" | "c") => engine?.enter(vehicle),
    leave: () => engine?.leave(),
    remount: () => {
      engine?.destroy();
      mount();
    },
  };
  Object.defineProperty(window, "__BLACKLINE__", {
    value: debug,
    configurable: true,
  });
  import.meta.hot?.dispose(() => {
    engine?.destroy();
    delete (window as Window & { __BLACKLINE__?: unknown }).__BLACKLINE__;
  });
}
