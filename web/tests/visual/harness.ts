import { chromium, type Browser, type Page } from "playwright";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const webRoot = resolve(here, "../..");
export const repoRoot = resolve(webRoot, "..");
export const outDir = resolve(webRoot, ".visual");
export const baselineDir = resolve(here, "__baselines__");

export interface ManifestEntry {
  node: string;
  section: string;
  state: string;
  title: string;
  png: string;
  /** design size, px at scale 1 (the PNG is 2x; Pen may export up to 1 design px taller, see loadReference) */
  width: number;
  height: number;
}
export const manifest: ManifestEntry[] = JSON.parse(readFileSync(resolve(repoRoot, "designs/exports/v4/manifest.json"), "utf8"));
const statusFile: Record<string, unknown> = JSON.parse(readFileSync(resolve(here, "status.json"), "utf8"));
export const status = Object.fromEntries(Object.entries(statusFile).filter(([, v]) => typeof v === "string")) as Record<string, "todo" | "done">;
/** "section/state" frames with no Pen reference: regression baseline only (made from our own build) */
export const regressionOnly: string[] = Array.isArray(statusFile.regressionOnly) ? (statusFile.regressionOnly as string[]) : [];
export const thresholds = JSON.parse(readFileSync(resolve(here, "thresholds.json"), "utf8")) as {
  design: { pixelmatchThreshold: number; default: number; blankGuard: number; frames: Record<string, number> };
  regression: { pixelmatchThreshold: number; maxRatio: number };
};

/**
 * Pixel tests (design, regression) render frame.html at the section's design size: viewport 1440 x design height,
 * deviceScaleFactor 2, reduced motion (settled). shell.test.ts and forge.test.ts open other sizes via newPageAt and
 * assert geometry / behaviour, not pixels.
 */
export const W = 1440;
export const SCALE = 2;
/** the page ground under transparent Pen exports (answer, steps/02, setup, release) */
export const COKE: [number, number, number] = [0x0b, 0x0c, 0x0e];
/** most device px a Pen export may differ in height from 2 x the design height (it rounds half px up) */
export const MAX_HEIGHT_SLACK = 2;

/** Flags for stable text rendering across runs and machines. */
const CHROMIUM_ARGS = [
  "--font-render-hinting=none",
  "--disable-lcd-text",
  "--disable-font-subpixel-positioning",
  "--force-color-profile=srgb",
  "--disable-skia-runtime-opts",
  "--hide-scrollbars",
  "--disable-gpu",
];

/** `webgl: true` lets headless Chromium fall back to SwiftShader WebGL (forge.test.ts); pixel tests never need it. */
export async function launch(opts: { webgl?: boolean } = {}): Promise<Browser> {
  return chromium.launch({ headless: true, args: opts.webgl ? [...CHROMIUM_ARGS, "--enable-unsafe-swiftshader", "--use-angle=swiftshader"] : CHROMIUM_ARGS });
}

/** Pixel tests: a page whose viewport is the frame's design size. */
export async function newPage(browser: Browser, e: { width: number; height: number }): Promise<Page> {
  return newPageAt(browser, e.width, e.height);
}

/** Any viewport, same flags. Reduced motion (= settled) unless `motion: true` (the live page, forge.test.ts). */
export async function newPageAt(browser: Browser, width: number, height: number, opts: { motion?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SCALE, reducedMotion: opts.motion ? "no-preference" : "reduce", colorScheme: "dark" });
  return ctx.newPage();
}

/** Open any served path, wait for fonts + the ready flag, return a 2x PNG of the clip (default: the whole viewport). */
export async function shoot(page: Page, baseUrl: string, path: string, clip?: { x: number; y: number; width: number; height: number }): Promise<PNG> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseUrl + path, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.ready !== undefined, undefined, { timeout: 30_000 });
  const ready = await page.evaluate(() => ({ ready: document.documentElement.dataset.ready, error: document.documentElement.dataset.error }));
  if (ready.ready !== "1") throw new Error(`${path}: ${ready.error ?? "not ready"} ${errors.join("; ")}`);
  const vp = page.viewportSize()!;
  const buf = await page.screenshot({ clip: clip ?? { x: 0, y: 0, width: vp.width, height: vp.height }, animations: "disabled", caret: "hide" });
  return PNG.sync.read(buf);
}

/**
 * The Pen export of a frame as comparable pixels: transparent pixels composited over coke (the page ground), height
 * cropped or padded (with the bottom row) to `height` device px. Throws if it differs by more than MAX_HEIGHT_SLACK.
 */
export function loadReference(e: ManifestEntry): PNG {
  const src = readPng(resolve(repoRoot, e.png));
  const width = e.width * SCALE;
  const height = e.height * SCALE;
  if (src.width !== width) throw new Error(`${e.png}: width ${src.width}, expected ${width}`);
  if (Math.abs(src.height - height) > MAX_HEIGHT_SLACK) throw new Error(`${e.png}: height ${src.height}, expected ${height} (+-${MAX_HEIGHT_SLACK})`);
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    const sy = Math.min(y, src.height - 1);
    for (let x = 0; x < width; x++) {
      const i = (sy * width + x) * 4;
      const o = (y * width + x) * 4;
      const a = src.data[i + 3]! / 255;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(src.data[i + c]! * a + COKE[c]! * (1 - a));
      out.data[o + 3] = 255;
    }
  }
  return out;
}

export const framePath = (e: { section: string; state: string }) => `/frame.html?section=${encodeURIComponent(e.section)}&state=${encodeURIComponent(e.state)}`;

export function readPng(file: string): PNG {
  return PNG.sync.read(readFileSync(file));
}

export function writePng(file: string, png: PNG): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, PNG.sync.write(png));
}

export interface Diff {
  ratio: number;
  mismatched: number;
  diff: PNG;
}

/** Pixel diff; `crop` compares only that rectangle (device pixels) of both images. */
export function compare(a: PNG, b: PNG, opts: { threshold: number; includeAA: boolean; crop?: { x: number; y: number; w: number; h: number } }): Diff {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`size mismatch: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  const c = opts.crop ?? { x: 0, y: 0, w: a.width, h: a.height };
  const cut = (p: PNG) => {
    const out = new PNG({ width: c.w, height: c.h });
    PNG.bitblt(p, out, c.x, c.y, c.w, c.h, 0, 0);
    return out;
  };
  const ca = cut(a);
  const cb = cut(b);
  const diff = new PNG({ width: c.w, height: c.h });
  const mismatched = pixelmatch(ca.data, cb.data, diff.data, c.w, c.h, { threshold: opts.threshold, includeAA: opts.includeAA });
  return { ratio: mismatched / (c.w * c.h), mismatched, diff };
}

export const pct = (r: number) => `${(r * 100).toFixed(3)} %`;

/**
 * Live page helpers (tracks): page modules are served by the Vite dev server, so they are imported in the page by
 * URL (the app's own instances). A string, not a closure: Vitest rewrites `import()` inside test-file functions.
 */
export const withModule = <T>(page: Page, url: string, expr: string): Promise<T> =>
  page.evaluate(`import(${JSON.stringify(url)}).then((m) => (${expr}))`) as Promise<T>;

/** scroll position of a section at track progress P (src/page/tracks.ts trackY) */
export const yAt = (page: Page, key: string, p: number): Promise<number> =>
  page.evaluate(
    `Promise.all([import("/src/page/timeline.ts"), import("/src/page/tracks.ts")]).then(([t, k]) => Math.max(0, Math.round(k.trackY(t.timeline.span(${JSON.stringify(key)}).stops, ${p}))))`,
  ) as Promise<number>;

/** jump (instant, no input: never starts a glide) to a section's P */
export async function scrollToP(page: Page, key: string, p: number): Promise<number> {
  const y = await yAt(page, key, p);
  await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), y);
  return y;
}

/** glide statistics (src/page/glide.ts) */
export const glide = (page: Page) =>
  withModule<{ started: number; cancelled: number; landed: number; snaps: number; lastKey: string; lastDir: number; active: boolean }>(
    page,
    "/src/page/glide.ts",
    "({ ...m.glideStats, active: m.glideActive() })",
  );

/** open a live / settled page and collect console errors */
export async function openLive(page: Page, url: string): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.ready !== undefined, undefined, { timeout: 30_000 });
  return errors;
}
