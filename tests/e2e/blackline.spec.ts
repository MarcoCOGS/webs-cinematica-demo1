import { expect, test, type Page } from "@playwright/test";
import type { CinematicEngine } from "../../src/cinematic/engine.ts";
import { TOTAL, uOf } from "../../src/cinematic/timeline.ts";

type Stats = CinematicEngine["stats"];
declare global {
  interface Window {
    __BLACKLINE__?: {
      stats(): Stats | undefined;
      seek(unit: number): void;
      enter(vehicle: "m" | "c"): void;
      leave(): void;
      remount(): void;
    };
  }
}

const stats = (page: Page) =>
  page.evaluate(() => window.__BLACKLINE__?.stats());

async function load(page: Page) {
  await page.goto("/");
  await expect.poll(async () => (await stats(page))?.ready).toBe(true);
  expect((await stats(page))?.static).toBe(false);
}

async function seek(page: Page, unit: number, frame: number) {
  await page.evaluate((value) => window.__BLACKLINE__!.seek(value), unit);
  await expect
    .poll(async () => (await stats(page))?.rendered)
    .toBe(`film:${frame}:${frame}:high`);
}

test("the complete story renders exact frames in both directions", async ({
  page,
}, info) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).hostname !== "127.0.0.1"
    )
      external.push(request.url());
  });
  await load(page);
  const points = [
    [0, 0],
    [uOf(60), 60],
    [uOf(120, 0.5), 120],
    [uOf(167), 167],
    [uOf(264, 0.5), 264],
    [uOf(333), 333],
    [uOf(408, 0.3), 408],
    [TOTAL, 408],
  ];
  for (const [unit, frame] of points) {
    await seek(page, unit, frame);
    const snapshot = (await stats(page))!;
    expect(snapshot.bitmapBytes).toBeLessThanOrEqual(snapshot.bitmapBudget);
    expect(snapshot.compressedBytes).toBeLessThanOrEqual(
      snapshot.compressedBudget,
    );
  }
  await expect(page.locator("#c-end")).toHaveAttribute("aria-hidden", "false");
  await info.attach("last-scene", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  for (const [unit, frame] of [...points].reverse())
    await seek(page, unit, frame);
  await expect.poll(async () => (await stats(page))?.rafActive).toBe(false);
  expect(external).toEqual([]);
});

test("both configurators change colour, rotate and restore keyboard focus", async ({
  page,
}) => {
  await load(page);
  for (const vehicle of ["m", "c"] as const) {
    await seek(page, uOf(408, 0.3), 408);
    const hotspot = page.locator(vehicle === "m" ? "#hmoto" : "#hcoche");
    await hotspot.focus();
    await hotspot.press("Enter");
    await expect.poll(async () => (await stats(page))?.mode).toBe("bay");
    for (const color of [1, 2, 3])
      await page.locator(`[data-color="${color}"]`).click();
    await expect.poll(async () => (await stats(page))?.color).toBe(3);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await stats(page))?.color).toBe(0);
    await expect
      .poll(async () => (await stats(page))?.frame)
      .toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await stats(page))?.mode).toBe("scroll");
    await expect(hotspot).toBeFocused();
    expect((await stats(page))?.vehicle).toBe(vehicle);
  }
});

test("an interrupted camera move and remount release the old engine", async ({
  page,
}) => {
  await load(page);
  await seek(page, uOf(408, 0.3), 408);
  await page.evaluate(() => {
    window.__BLACKLINE__!.enter("c");
    window.__BLACKLINE__!.leave();
  });
  await expect.poll(async () => (await stats(page))?.mode).toBe("scroll");
  await page.evaluate(() => window.__BLACKLINE__!.remount());
  await expect.poll(async () => (await stats(page))?.ready).toBe(true);
  await seek(page, uOf(60), 60);
  await expect(page.locator("#c-wash")).toHaveAttribute("aria-hidden", "false");
  await expect.poll(async () => (await stats(page))?.rafActive).toBe(false);
  expect((await stats(page))?.disposed).toBe(false);
});

test("Worker failure keeps a functional main-thread renderer", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Worker", {
      configurable: true,
      value: class {
        constructor() {
          throw new Error("Worker unavailable in this test");
        }
      },
    });
  });
  await load(page);
  await seek(page, uOf(264, 0.5), 264);
  expect((await stats(page))?.worker).toBe(false);
});

test("reduced motion avoids autoplay and the demo form sends nothing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await load(page);
  expect((await stats(page))?.reduced).toBe(true);
  await seek(page, TOTAL, 408);
  expect(
    await page
      .locator("#lp-hero")
      .evaluate((node: HTMLVideoElement) => node.paused),
  ).toBe(true);
  await page.locator('[name="name"]').fill("Local test");
  await page.locator('[name="vehicle"]').fill("BMW M4, 2023");
  const submissions: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || request.isNavigationRequest())
      submissions.push(request.url());
  });
  await page.getByRole("button", { name: "Ask for a price" }).click();
  await expect(page.locator("#demo")).toContainText("Nothing was sent");
  expect(submissions).toEqual([]);
});

test("missing media leaves readable services and native navigation", async ({
  page,
}) => {
  await page.route("**/media/blackline/**", (route) => route.abort("failed"));
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/static-mode/, {
    timeout: 15_000,
  });
  await expect(page.locator("#asset-status")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Hand wash. Soft mitts only." }),
  ).toBeVisible();
  await page.locator('#nav [data-go="book"]').click();
  await expect(page.locator("#book")).toBeInViewport();
});
