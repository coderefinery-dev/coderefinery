import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { PNG } from "pngjs";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { baselineDir, compare, launch, outDir, pct, readPng, thresholds, withModule, writePng, yAt } from "./harness";

/**
 * The narrow page (src/page/mode.ts, below 1024 px; web/README.md "Narrow mode"), live (`?forge=0`, the forge has its
 * own describe below) and settled (`?settled=1`), on phone and tablet viewports emulated as touch devices:
 * no sideways scroll, the eight sections in flow, readable type, 44 px touch targets, nothing wider than the viewport
 * outside the designated scrollers, no stage / glide / snap, the reveal by view, the progress bar, steps and impact
 * without their hold, the forge's light mode, rebuild across the breakpoint, and regression baselines at 390.
 */
const KEYS = ["hero", "inspection", "answer", "steps", "impact", "setup", "legacy", "release"];
const VIEWPORTS: [number, number][] = [
  [360, 740],
  [390, 844],
  [768, 1024],
];
const OVERFLOW_WIDTHS = [320, 360, 390, 414, 430, 768, 820];
const MODES = [
  ["live", "/?forge=0"],
  ["settled", "/?settled=1"],
] as const;
/** body copy: at least 14 px (every other text: at least 12 px) */
const BODY_COPY = [
  ".hero__subline",
  ".hero__context",
  ".cmd__note",
  ".insp__lead",
  ".reading__label",
  ".ans__lead",
  ".ans__example-lead",
  ".ans__text",
  ".steps__lead",
  ".steps__quote",
  ".finding__text",
  ".finding__gap-text",
  ".imp-lede",
  ".setup__lead",
  ".level-col__text",
  ".code__fact-text",
  ".legacy__lead",
  ".legacy__label",
  ".legacy__step-text",
];
const MOBILE_SHOTS = resolve(baselineDir, "mobile");
const update = process.env.UPDATE_BASELINES === "1";

async function open(browser: Browser, w: number, h: number, path: string, opts: { motion?: boolean; dpr?: number } = {}): Promise<{ page: Page; errors: string[] }> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: opts.dpr ?? 2,
    isMobile: w < 1024,
    hasTouch: w < 1024,
    reducedMotion: opts.motion === false ? "reduce" : "no-preference",
    colorScheme: "dark",
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(inject("baseUrl") + path, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
  return { page, errors };
}

/** scroll the whole page down in steps of `step` viewports, letting the loop follow; ends at the bottom */
async function scrollThrough(page: Page, step = 0.5, wait = 60): Promise<void> {
  const { max, vh } = await page.evaluate(() => ({ max: document.documentElement.scrollHeight - innerHeight, vh: innerHeight }));
  for (let y = 0; y < max + vh * step; y += vh * step) {
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), Math.min(max, Math.round(y)));
    await page.waitForTimeout(wait);
  }
  await page.waitForTimeout(600);
}

const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

describe("narrow page: layout", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test.each(OVERFLOW_WIDTHS.flatMap((w) => MODES.map(([m, path]) => [w, m, path] as const)))("%i px %s: nothing scrolls sideways, top to bottom", async (w, _m, path) => {
    const { page, errors } = await open(browser, w, 800, path);
    const check = () => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth, narrow: "narrow" in document.documentElement.dataset }));
    const top = await check();
    expect(top).toEqual({ sw: w, cw: w, bw: w, narrow: true });
    await scrollThrough(page, 1, 20);
    expect(await check()).toEqual({ sw: w, cw: w, bw: w, narrow: true });
    // smoke: the page really is long (the sections in flow, not one scaled-down block)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(5 * 800);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  for (const [w, h] of VIEWPORTS) {
    for (const [mode, path] of MODES) {
      test(`${w}×${h} ${mode}: the eight sections in flow at the viewport width, content height, no stage, glide or snap`, async () => {
        const { page, errors } = await open(browser, w, h, path);
        const m = await page.evaluate(() => {
          const slots = [...document.querySelectorAll<HTMLElement>("[data-section-root]")].map((slot) => {
            const s = slot.getBoundingClientRect();
            const sec = slot.querySelector<HTMLElement>(".sec")!.getBoundingClientRect();
            return { key: slot.dataset.sectionRoot!, top: s.top + scrollY, height: s.height, left: sec.left, width: sec.width, secHeight: sec.height, transform: getComputedStyle(slot.querySelector(".slot__box")!).transform };
          });
          const html = document.documentElement;
          return {
            slots,
            narrow: "narrow" in html.dataset,
            tracks: "tracks" in html.dataset,
            stages: document.querySelectorAll(".slot__stage").length,
            snap: getComputedStyle(html).scrollSnapType,
            sticky: [...document.querySelectorAll("#page *")].filter((el) => getComputedStyle(el).position === "sticky").length,
          };
        });
        expect(m).toMatchObject({ narrow: true, tracks: false, stages: 0, snap: "none", sticky: 0 });
        expect(m.slots.map((s) => s.key)).toEqual(KEYS);
        let y = 0;
        for (const s of m.slots) {
          expect(s.top).toBeCloseTo(y, 0);
          expect([s.left, s.width, s.transform]).toEqual([0, w, "none"]);
          // its content height: the section fills its slot and is not a design height
          expect(s.secHeight).toBeCloseTo(s.height, 0);
          y = s.top + s.height;
        }
        // smoke: the heights are the content's (the steps stack runs far longer than its 805 design px)
        expect(m.slots.find((s) => s.key === "steps")!.height).toBeGreaterThan(2000);
        // no glide ever starts: scroll with touch swipes (CDP touch scroll gestures), then the wheel
        const cdp = await page.context().newCDPSession(page);
        for (let i = 0; i < 3; i++) await cdp.send("Input.synthesizeScrollGesture", { x: Math.round(w / 2), y: Math.round(h * 0.75), yDistance: -Math.round(h * 0.6), gestureSourceType: "touch", speed: 2400 });
        const swiped = await page.evaluate(() => scrollY);
        expect(swiped).toBeGreaterThan(h);
        await page.mouse.move(w / 2, h / 2);
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, h * 0.6);
          await page.waitForTimeout(80);
        }
        const g = await withModule<{ started: number; snaps: number; active: boolean }>(page, "/src/page/glide.ts", "({ ...m.glideStats, active: m.glideActive() })");
        expect(g).toEqual(expect.objectContaining({ started: 0, snaps: 0, active: false }));
        expect(errors).toEqual([]);
        await page.context().close();
      });

      test(`${w}×${h} ${mode}: type sizes, 44 px touch targets, nothing wider than the viewport outside its scrollers`, async () => {
        const { page, errors } = await open(browser, w, h, path);
        await scrollThrough(page, 1, 30);
        const m = await page.evaluate((body) => {
          const vw = document.documentElement.clientWidth;
          const all = [...document.querySelectorAll<HTMLElement>("#page *")];
          const visible = (el: Element) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
          };
          const texts = all.filter((el) => visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()));
          const small = texts.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => `${el.className || el.tagName}: ${getComputedStyle(el).fontSize}`);
          const bodies = body.map((sel) => {
            const els = [...document.querySelectorAll<HTMLElement>(`#page ${sel}`)].filter(visible);
            return { sel, n: els.length, min: Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize))) };
          });
          const targets = [...document.querySelectorAll<HTMLElement>("#page a, #page button, #page [role='tab']")].filter(visible).map((el) => {
            const r = el.getBoundingClientRect();
            return { what: `${el.tagName}.${el.className}`, w: Math.round(r.width), h: Math.round(r.height) };
          });
          const allowed = (el: Element) => !!el.parentElement?.closest("[data-scroller], [data-clip]");
          const wide = all
            .filter((el) => visible(el) && !allowed(el))
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.left < -1 || r.right > vw + 1)
            .map(({ el, r }) => `${el.tagName}.${el.className}: ${Math.round(r.left)}..${Math.round(r.right)}`);
          const scrollers = [...document.querySelectorAll<HTMLElement>("#page [data-scroller]")].filter(visible).map((el) => ({ ox: getComputedStyle(el).overflowX, w: el.clientWidth, sw: el.scrollWidth }));
          return { vw, texts: texts.length, small, bodies, targets, wide, scrollers };
        }, BODY_COPY);
        expect(m.small).toEqual([]);
        for (const b of m.bodies) {
          expect(b.n, b.sel).toBeGreaterThan(0);
          expect(b.min, b.sel).toBeGreaterThanOrEqual(14);
        }
        for (const t of m.targets) expect([t.what, t.w >= 44 && t.h >= 44]).toEqual([t.what, true]);
        expect(m.wide).toEqual([]);
        // the scrollers scroll inside their own box
        for (const s of m.scrollers) expect(s.ox).toBe("auto");
        // smoke: the walk saw the page (hundreds of text elements, the tab rail, two copy buttons, the source links)
        expect(m.texts).toBeGreaterThan(200);
        expect(m.targets.length).toBeGreaterThanOrEqual(2 + 6 + 5 + 2);
        expect(m.scrollers.length).toBeGreaterThanOrEqual(4);
        expect(errors).toEqual([]);
        await page.context().close();
      });
    }

    test(`${w}×${h} live: every reveal item is in once scrolled past, lamps on; the progress bar fills`, async () => {
      const { page, errors } = await open(browser, w, h, "/?forge=0");
      const state = () =>
        page.evaluate(() => {
          const items = [...document.querySelectorAll<HTMLElement>("#page [data-rv]")];
          const bar = document.querySelector<HTMLElement>(".progress");
          const fill = bar?.querySelector<HTMLElement>(".progress__fill")?.getBoundingClientRect();
          return {
            items: items.length,
            out: items.filter((el) => el.style.getPropertyValue("--p") !== "1").length,
            last: Number(items.at(-1)!.style.getPropertyValue("--p")),
            lampsOff: [...document.querySelectorAll("#page [data-lamp-wait]:not([data-on])")].length,
            bar: bar ? { top: bar.getBoundingClientRect().top, width: bar.getBoundingClientRect().width, fill: fill!.width / bar.getBoundingClientRect().width, ticks: bar.querySelectorAll(".progress__tick").length } : null,
          };
        });
      const start = await state();
      // smoke: the reveal runs (items far down the page are still out at load) and the bar sits at the top, empty
      expect(start.items).toBeGreaterThan(60);
      expect(start.out).toBeGreaterThan(20);
      expect(start.last).toBe(0);
      expect(start.bar).toMatchObject({ top: 0, width: w, ticks: KEYS.length - 1 });
      expect(start.bar!.fill).toBeLessThan(0.01);
      await scrollThrough(page);
      const end = await state();
      expect(end).toMatchObject({ out: 0, last: 1, lampsOff: 0 });
      expect(end.bar!.fill).toBeCloseTo(1, 2);
      // half way: the bar is part filled
      await page.evaluate(() => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) / 2, behavior: "instant" }));
      await frames(page);
      expect((await state()).bar!.fill).toBeCloseTo(0.5, 1);
      expect(errors).toEqual([]);
      await page.context().close();
    }, 120_000);
  }

  test("390 settled: no progress bar, no reveal, every lamp on", async () => {
    const { page } = await open(browser, 390, 844, "/?settled=1");
    const m = await page.evaluate(() => ({
      bar: document.querySelectorAll(".progress").length,
      rv: document.querySelectorAll("[data-rv]").length,
      lampsOff: document.querySelectorAll("[data-lamp-wait]:not([data-on])").length,
      lamps: document.querySelectorAll("[data-lamp]").length,
    }));
    expect(m).toEqual({ bar: 0, rv: 0, lampsOff: 0, lamps: expect.any(Number) });
    expect(m.lamps).toBeGreaterThan(10);
    await page.context().close();
  });
});

describe("narrow page: steps and impact without the hold", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("steps: a rail (horizontal scroller) indexes five stacked steps; a tap scrolls to the step, the step in view drives the rail", async () => {
    const { page, errors } = await open(browser, 390, 844, "/?forge=0");
    const m = await page.evaluate(() => {
      const sec = document.querySelector<HTMLElement>(".sec-steps")!;
      const rail = sec.querySelector<HTMLElement>(".steps__rail")!;
      return {
        mode: sec.dataset.mode,
        stacks: [...sec.querySelectorAll<HTMLElement>(".steps__stack")].map((s) => s.dataset.stack),
        marks: [...sec.querySelectorAll(".steps__mark-title")].map((t) => t.textContent),
        tabs: rail.querySelectorAll(".tabs__tab").length,
        scrolls: rail.scrollWidth > rail.clientWidth && getComputedStyle(rail).overflowX === "auto",
      };
    });
    expect(m).toEqual({ mode: "narrow", stacks: ["1", "2", "3", "4", "5"], marks: ["The change.", "What each test touches.", "The code.", "The tests.", "The gate."], tabs: 5, scrolls: true });
    const active = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".steps__rail .tabs__tab")].map((b) => b.dataset.state).join(" "));
    // tap tab 04: the page scrolls to step 04, which becomes the active one
    await page.locator(".steps__rail").evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await page.locator(".steps__rail .tabs__tab[data-k='4']").tap();
    await expect
      .poll(() => page.evaluate(() => Math.round(document.querySelector<HTMLElement>("[data-stack='4']")!.getBoundingClientRect().top)), { timeout: 5000 })
      .toBeLessThanOrEqual(10);
    await expect.poll(active, { timeout: 3000 }).toBe("done done done active upcoming");
    expect(await page.evaluate(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active)).toBe("4");
    // back up to step 02 by scrolling: the rail follows
    await page.evaluate(() => window.scrollTo({ top: document.querySelector<HTMLElement>("[data-stack='2']")!.getBoundingClientRect().top + scrollY - 40, behavior: "instant" }));
    await expect.poll(active, { timeout: 3000 }).toBe("done active upcoming upcoming upcoming");
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("impact: the figure's own way through the viewport runs k1 -> k2 -> final (StageList row 1 -> 2 -> 3), reversibly", async () => {
    const { page, errors } = await open(browser, 390, 844, "/?forge=0");
    const at = async (t: number) => {
      // t: where the figure is (0 = its top at 90 % of the viewport, 1 = its middle at 30 %; impact.ts VIEW_FROM / VIEW_TO)
      await page.evaluate((tt) => {
        const fig = document.querySelector<HTMLElement>(".imp-fig")!;
        const r = fig.getBoundingClientRect();
        const top = r.top + scrollY;
        const from = top - 0.9 * innerHeight;
        const to = top + r.height / 2 - 0.3 * innerHeight;
        window.scrollTo({ top: Math.round(from + (to - from) * tt), behavior: "instant" });
      }, t);
      await frames(page);
      return page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>(".imp-stage")!;
        return {
          active: document.querySelector<HTMLElement>(".stage[data-active]")?.dataset.stage,
          chip: stage.dataset.chip,
          fin: stage.dataset.fin,
          shown: [...document.querySelectorAll<HTMLElement>(".imp-cell")].filter((c) => c.style.opacity !== "0").length,
          caption: document.querySelector(".imp-caption")!.textContent,
        };
      });
    };
    expect(await at(-0.1)).toMatchObject({ active: "1", chip: "0", fin: "0", shown: 0 });
    expect(await at(0.2)).toMatchObject({ active: "1", chip: "0" });
    expect((await at(0.2)).shown).toBeGreaterThan(300);
    expect(await at(0.4)).toMatchObject({ active: "2", chip: "1", fin: "0", shown: 494, caption: "matching footprints…" });
    expect(await at(1)).toMatchObject({ active: "3", chip: "1", fin: "1", shown: 494, caption: "3 ran · 491 carried from main" });
    // back up: it unwinds
    expect(await at(-0.1)).toMatchObject({ active: "1", fin: "0", shown: 0 });
    // the figure is the design's stage window scaled to the column
    const fig = await page.evaluate(() => {
      const f = document.querySelector<HTMLElement>(".imp-fig")!.getBoundingClientRect();
      return { w: Math.round(f.width), ratio: f.width / f.height, k: Number(document.querySelector<HTMLElement>(".imp-fig__world")!.style.getPropertyValue("--fig-k")) };
    });
    expect(fig.ratio).toBeCloseTo(572 / 470, 2);
    expect(fig.k).toBeCloseTo(fig.w / 572, 2);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("crossing the breakpoint rebuilds the page in place: 1440 tracks -> 390 narrow -> 1440 tracks, same section", async () => {
    const { page, errors } = await open(browser, 1440, 900, "/?forge=0");
    const mode = () =>
      page.evaluate(() => ({
        narrow: "narrow" in document.documentElement.dataset,
        tracks: "tracks" in document.documentElement.dataset,
        stages: document.querySelectorAll(".slot__stage").length,
        sections: document.querySelectorAll("#page .sec").length,
        stepsMode: document.querySelector<HTMLElement>(".sec-steps")!.dataset.mode,
      }));
    expect(await mode()).toEqual({ narrow: false, tracks: true, stages: 8, sections: 8, stepsMode: "live" });
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), await yAt(page, "setup", 0.8));
    await frames(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(mode, { timeout: 5000 }).toEqual({ narrow: true, tracks: false, stages: 0, sections: 8, stepsMode: "narrow" });
    // still at the setup section
    const inView = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-section-root]")].find((s) => s.getBoundingClientRect().bottom > 1)?.dataset.sectionRoot);
    await frames(page);
    expect(await inView()).toBe("setup");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(mode, { timeout: 5000 }).toEqual({ narrow: false, tracks: true, stages: 8, sections: 8, stepsMode: "live" });
    expect(await withModule<string | undefined>(page, "/src/page/shell.ts", "m.anchorOf(scrollY)?.key")).toBe("setup");
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("narrow page: forge", () => {
  let browser: Browser;
  const FORGE = "/src/page/forge/index.ts";
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("390×844 at DPR 3: the canvas renders at most 0.75 of its CSS px, at most ~30 draws a second, liquid only", async () => {
    const { page, errors } = await open(browser, 390, 844, "/", { dpr: 3 });
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const st = () => withModule<{ narrow: boolean; scale: number; width: number; height: number; draws: number; cost: number; state: string; u: Record<string, number> }>(page, FORGE, "JSON.parse(JSON.stringify(m.forgeStats))");
    const canvas = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>("canvas[data-forge]")!;
      const r = c.getBoundingClientRect();
      return { n: document.querySelectorAll("canvas").length, w: c.width, h: c.height, cssW: r.width, cssH: r.height, vh: innerHeight };
    });
    const s = await st();
    expect(s.narrow).toBe(true);
    expect(s.scale).toBeLessThanOrEqual(0.75);
    expect(s.scale).toBeGreaterThanOrEqual(0.5);
    expect(canvas).toMatchObject({ n: 1, cssW: 390, w: Math.round(390 * s.scale), h: Math.round(canvas.cssH * s.scale) });
    // smoke: the buffer is well under the device px (390 x 3 = 1170)
    expect(canvas.w).toBeLessThan(1170 / 3);
    // frame rate: idle and while scrolling, never above ~30 draws per second
    const rate = async (scrolling: boolean) => {
      const d0 = (await st()).draws;
      const t0 = Date.now();
      for (let i = 0; i < 10; i++) {
        if (scrolling) await page.evaluate((v) => window.scrollBy({ top: v, behavior: "instant" }), 80);
        await page.waitForTimeout(150);
      }
      return ((await st()).draws - d0) / ((Date.now() - t0) / 1000);
    };
    const idle = await rate(false);
    const moving = await rate(true);
    console.log(`narrow forge: scale ${s.scale}, buffer ${canvas.w}x${canvas.h}, cost ${(await st()).cost.toFixed(1)} ms/draw, ${idle.toFixed(1)} draws/s idle, ${moving.toFixed(1)} while scrolling`);
    expect(idle).toBeGreaterThan(0);
    expect(idle).toBeLessThanOrEqual(33);
    expect(moving).toBeLessThanOrEqual(33);
    // liquid only: the block states (steps 03-05, impact onwards) stay blobs
    for (const key of ["steps", "impact", "release"]) {
      await page.evaluate((k) => {
        const el = k === "steps" ? document.querySelector<HTMLElement>("[data-stack='5']")! : document.querySelector<HTMLElement>(`[data-section-root='${k}']`)!;
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 100, behavior: "instant" });
      }, key);
      await expect.poll(async () => (await st()).state, { timeout: 30_000, interval: 100 }).toMatch(key === "steps" ? /^steps\.05/ : new RegExp(`^${key}\\.read`));
      await page.waitForTimeout(1200);
      expect((await st()).u.u_form).toBeLessThan(0.7);
    }
    expect(errors).toEqual([]);
    await page.context().close();
  }, 180_000);

  test("390×844: the ground stays dark behind the copy (the lava luminance ceilings of forge.test.ts)", async () => {
    const { page, errors } = await open(browser, 390, 844, "/", { dpr: 1 });
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const lum = async () => {
      // the canvas alone: the page and the progress bar (molten, at the top) hidden
      await page.evaluate(() => document.querySelectorAll<HTMLElement>("#page, .progress").forEach((el) => (el.style.visibility = "hidden")));
      const all: number[] = [];
      for (let i = 0; i < 3; i++) {
        const png = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 844 }, scale: "css", timeout: 90_000 }));
        for (let p = 0; p < png.data.length; p += 4) all.push((0.2126 * png.data[p]! + 0.7152 * png.data[p + 1]! + 0.0722 * png.data[p + 2]!) / 255);
        await page.waitForTimeout(400);
      }
      await page.evaluate(() => document.querySelectorAll<HTMLElement>("#page, .progress").forEach((el) => (el.style.visibility = "")));
      all.sort((a, b) => a - b);
      return { p95: all[Math.floor(all.length * 0.95)]!, max: all[all.length - 1]! };
    };
    const out: Record<string, { p95: number; max: number }> = {};
    for (const key of ["hero", "inspection", "answer", "steps", "impact", "release"]) {
      await page.evaluate((k) => window.scrollTo({ top: document.querySelector<HTMLElement>(`[data-section-root='${k}']`)!.getBoundingClientRect().top + scrollY, behavior: "instant" }), key);
      await page.waitForTimeout(2500);
      // the copy covers the whole width of a phone: the whole viewport is "behind the copy"
      out[key] = await lum();
    }
    console.log(`narrow ground luminance: ${JSON.stringify(out)}`);
    for (const [key, g] of Object.entries(out)) {
      expect(g.p95, key).toBeLessThan(0.16);
      expect(g.max, key).toBeLessThan(0.45);
    }
    // smoke: the canvas is not blank (the ground has some light in it)
    expect(Math.max(...Object.values(out).map((g) => g.max))).toBeGreaterThan(0.02);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 240_000);

  test("390×844 reduced motion: no canvas, solid grounds, the narrow layout", async () => {
    const { page, errors } = await open(browser, 390, 844, "/", { motion: false });
    const m = await page.evaluate(() => ({
      canvas: document.querySelectorAll("canvas").length,
      forge: "forge" in document.documentElement.dataset,
      narrow: "narrow" in document.documentElement.dataset,
      ground: getComputedStyle(document.querySelector("[data-section-root='inspection'] .sec")!).backgroundColor,
    }));
    expect(m).toEqual({ canvas: 0, forge: false, narrow: true, ground: "rgb(25, 18, 16)" });
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("narrow page: regression baselines at 390 (settled; our own render, no Pen frame)", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  for (const key of KEYS) {
    test(`${key} at 390 matches its baseline`, async () => {
      const { page } = await open(browser, 390, 844, "/?settled=1");
      const box = await page.evaluate((k) => {
        const r = document.querySelector<HTMLElement>(`[data-section-root='${k}']`)!.getBoundingClientRect();
        return { y: Math.round(r.top + scrollY), h: Math.round(r.height) };
      }, key);
      // the section's first 1600 px (steps runs ~10000: its head, rail and first step)
      const clip = { x: 0, y: box.y, width: 390, height: Math.min(box.h, 1600) };
      const actual = PNG.sync.read(await page.screenshot({ clip, fullPage: true, animations: "disabled", caret: "hide" }));
      await page.context().close();
      const file = resolve(MOBILE_SHOTS, `${key}-390.png`);
      if (update || !existsSync(file)) {
        writePng(file, actual);
        return;
      }
      const d = compare(actual, readPng(file), { threshold: thresholds.regression.pixelmatchThreshold, includeAA: true });
      writePng(resolve(outDir, `mobile-${key}-390.actual.png`), actual);
      writePng(resolve(outDir, `mobile-${key}-390.diff.png`), d.diff);
      // smoke: a real picture (not blank), the size of the clip
      expect([actual.width, actual.height]).toEqual([390 * 2, clip.height * 2]);
      expect(d.ratio, `${key} at 390 drifted ${pct(d.ratio)}; see web/.visual/mobile-${key}-390.diff.png`).toBeLessThanOrEqual(thresholds.regression.maxRatio);
    });
  }
});
