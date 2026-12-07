import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { glide, launch, newPageAt, openLive, scrollToP, withModule, yAt } from "./harness";

/**
 * The two tracks (src/page/tracks.ts) on the live page. Content track: every section a pinned full-viewport stage,
 * P -> phase (enter / content / hold / leave), the glide across the content phase (starts on a crossing made by the
 * reader, lands at 0.7 with every item in, cancels on input, mirrors going up), the restore at load. Shader track:
 * always drawing, its state switching at the scroll points. Behaviour tests use ?forge=0 except the shader ones
 * (SwiftShader is slow): they poll instead of sleeping.
 */
const KEYS = ["hero", "inspection", "answer", "steps", "impact", "setup", "legacy", "release"];
const poll = { timeout: 20_000, interval: 100 };
const FORGE = "/src/page/forge/index.ts";

const phase = (page: Page, key: string) => page.locator(`[data-section-root='${key}']`).getAttribute("data-phase");
/** --p of every reveal item of a section (unset = 1) */
const items = (page: Page, key: string) =>
  page.evaluate((k) => [...document.querySelectorAll<HTMLElement>(`[data-section-root='${k}'] [data-rv]`)].map((i) => Number(i.style.getPropertyValue("--p") || "1")), key);
const lamps = (page: Page, key: string) =>
  page.evaluate((k) => [...document.querySelectorAll<HTMLElement>(`[data-section-root='${k}'] [data-lamp-wait]`)].map((l) => l.hasAttribute("data-on")), key);
const posY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** the reader crosses the section's 0.2 with one wheel step from just above it */
async function crossDown(page: Page, key: string) {
  const y20 = await yAt(page, key, 0.2);
  // twice: a wheel scroll still animating from an earlier step would carry on past the first jump
  for (let i = 0; i < 2; i++) {
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), y20 - 40);
    await page.waitForTimeout(250);
  }
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 120);
}

describe("tracks", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("every section is a full-viewport sticky stage over its runway; the hero starts at 0.7", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await openLive(page, `${baseUrl}/?forge=0`);
    const m = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-section-root]")].map((slot) => {
        const stage = slot.querySelector<HTMLElement>(".slot__stage")!;
        const cs = getComputedStyle(stage);
        return { key: slot.dataset.sectionRoot, position: cs.position, height: stage.getBoundingClientRect().height, sw: document.documentElement.scrollWidth };
      }),
    );
    expect(m.map((s) => s.key)).toEqual(KEYS);
    for (const s of m) expect([s.position, s.height]).toEqual(["sticky", 900]);
    expect(m[0]!.sw).toBeLessThanOrEqual(1440);
    expect(await withModule<number>(page, "/src/page/track.ts", 'm.getTrack("hero")')).toBeCloseTo(0.7, 3);
    expect(await phase(page, "hero")).toBe("hold");
    // the runway: one viewport to enter, 2.5 of content, one of hold (steps 5 x 0.8, impact 3 x 0.8), half to leave
    const spans = await withModule<{ key: string; stops: Record<string, number> }[]>(page, "/src/page/timeline.ts", "m.timeline.spans");
    const len = (k: string, a: string, b: string) => spans.find((s) => s.key === k)!.stops[b]! - spans.find((s) => s.key === k)!.stops[a]!;
    expect(len("answer", "y0", "y20")).toBeCloseTo(900, 0);
    expect(len("answer", "y20", "y70")).toBeCloseTo(2250, 0);
    expect(len("answer", "y70", "y90")).toBeCloseTo(900, 0);
    expect(len("answer", "y90", "y100")).toBeCloseTo(450, 0);
    expect(len("steps", "y70", "y90")).toBeCloseTo(5 * 0.8 * 900, 0);
    expect(len("impact", "y70", "y90")).toBeCloseTo(3 * 0.8 * 900, 0);
    // the next section's 0 is this one's 0.9
    expect(spans[3]!.stops.y0).toBeCloseTo(spans[2]!.stops.y90!, 3);
    // the page ends at the last section's 0.9
    const maxY = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(maxY).toBeCloseTo(spans[7]!.stops.y90!, -1);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("P -> phase at known scroll positions, per section", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await openLive(page, `${baseUrl}/?forge=0`);
    const cases: [number, string][] = [
      [0.1, "enter"],
      [0.45, "content"],
      [0.8, "hold"],
      [0.95, "leave"],
    ];
    for (const key of KEYS.slice(1)) {
      for (const [p, want] of cases) {
        if (key === "release" && p > 0.9) continue; // the page ends at its 0.9
        await scrollToP(page, key, p);
        await expect.poll(() => phase(page, key), poll).toBe(want);
      }
    }
    // leave: the content fades and rises; the next section enters at the same time
    await scrollToP(page, "answer", 0.95);
    await expect.poll(() => phase(page, "steps"), poll).toBe("enter");
    const box = await page.evaluate(() => {
      const b = document.querySelector<HTMLElement>("[data-section-root='answer'] .slot__box")!;
      return { opacity: Number(b.style.opacity), translate: b.style.translate };
    });
    expect(box.opacity).toBeCloseTo(0.5, 1);
    expect(box.translate).toMatch(/^0px -12/);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 120_000);

  test("main items show while the section enters; the rest stay out until the content phase", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    await scrollToP(page, "answer", 0.19);
    // the two headline lines are main: nearly in at 0.19; nothing else has started
    await expect.poll(async () => (await items(page, "answer")).slice(0, 2).every((v) => v > 0.9), poll).toBe(true);
    expect((await items(page, "answer")).slice(2).every((v) => v === 0)).toBe(true);
    await page.context().close();
  });

  test("crossing 0.2 going down glides to 0.7: one glide, every item in, lamps on", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await openLive(page, `${baseUrl}/?forge=0`);
    const y70 = await yAt(page, "answer", 0.7);
    const before = await glide(page);
    await crossDown(page, "answer");
    await expect.poll(async () => (await glide(page)).started, poll).toBe(before.started + 1);
    // mid-glide the items are partly in, driven by the scroll position
    await expect.poll(async () => (await glide(page)).landed, poll).toBe(before.landed + 1);
    const g = await glide(page);
    expect(g).toMatchObject({ lastKey: "answer", lastDir: 1, active: false, cancelled: before.cancelled });
    expect(Math.abs((await posY(page)) - y70)).toBeLessThanOrEqual(1);
    expect(await phase(page, "answer")).toBe("hold");
    await expect.poll(async () => (await items(page, "answer")).every((v) => v === 1), poll).toBe(true);
    const lit = await lamps(page, "answer");
    expect(lit.length).toBe(4);
    await expect.poll(() => lamps(page, "answer"), poll).toEqual([true, true, true, true]);
    // smoke: the page stays at 0.7 once landed
    await page.waitForTimeout(400);
    expect(Math.abs((await posY(page)) - y70)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("a wheel during the glide cancels it at once: the other way, or a new gesture the same way", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    const y70 = await yAt(page, "setup", 0.7);
    // the other way
    let before = await glide(page);
    await crossDown(page, "setup");
    await expect.poll(async () => (await glide(page)).started, poll).toBe(before.started + 1);
    await page.mouse.wheel(0, -60);
    await expect.poll(async () => (await glide(page)).cancelled, poll).toBe(before.cancelled + 1);
    // the reader's own wheel still scrolls (the browser's), then the page stays put
    await page.waitForTimeout(400);
    let at = await posY(page);
    await page.waitForTimeout(400);
    // stopped where the reader is: no further glide
    expect(Math.abs((await posY(page)) - at)).toBeLessThanOrEqual(1);
    expect(at).toBeLessThan(y70 - 10);
    expect((await glide(page)).landed).toBe(before.landed);
    // a new gesture the same way, after a pause
    before = await glide(page);
    await crossDown(page, "setup");
    await expect.poll(async () => (await glide(page)).started, poll).toBe(before.started + 1);
    await page.waitForTimeout(260);
    await page.mouse.wheel(0, 60);
    await expect.poll(async () => (await glide(page)).cancelled, poll).toBe(before.cancelled + 1);
    at = await posY(page);
    expect(at).toBeLessThan(y70 - 10);
    expect((await glide(page)).landed).toBe(before.landed);
    // a key cancels too
    before = await glide(page);
    await crossDown(page, "setup");
    await expect.poll(async () => (await glide(page)).started, poll).toBe(before.started + 1);
    await page.keyboard.press("Shift");
    await expect.poll(async () => (await glide(page)).cancelled, poll).toBe(before.cancelled + 1);
    await page.context().close();
  });

  test("a fling (a stream of wheel events) crossing 0.2 is absorbed: the glide lands exactly at 0.7", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    const y20 = await yAt(page, "legacy", 0.2);
    const y70 = await yAt(page, "legacy", 0.7);
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), y20 - 200);
    await page.waitForTimeout(250);
    await page.mouse.move(700, 450);
    const before = await glide(page);
    // momentum: decaying deltas, no pause (Playwright delivers them ~60 ms apart, inside one gesture)
    for (const d of [80, 80, 80, 60, 40, 25, 15, 8]) await page.mouse.wheel(0, d);
    await expect.poll(async () => (await glide(page)).landed, poll).toBe(before.landed + 1);
    await page.waitForTimeout(300);
    expect((await glide(page)).cancelled).toBe(before.cancelled);
    expect(Math.abs((await posY(page)) - y70)).toBeLessThanOrEqual(1);
    await page.context().close();
  });

  test("going up mirrors: crossing 0.7 upward glides back to 0.2 and the items unwind", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    const y20 = await yAt(page, "answer", 0.2);
    const y70 = await scrollToP(page, "answer", 0.7);
    await expect.poll(async () => (await items(page, "answer")).every((v) => v === 1), poll).toBe(true);
    await page.waitForTimeout(250);
    await page.mouse.move(700, 450);
    const before = await glide(page);
    await page.mouse.wheel(0, -120);
    await expect.poll(async () => (await glide(page)).landed, poll).toBe(before.landed + 1);
    expect((await glide(page)).lastDir).toBe(-1);
    expect(Math.abs((await posY(page)) - y20)).toBeLessThanOrEqual(1);
    expect(y70).toBeGreaterThan(y20);
    // the headline (main) stays, everything else is out again, lamps off
    await expect.poll(async () => (await items(page, "answer")).slice(2).every((v) => v === 0), poll).toBe(true);
    expect((await items(page, "answer")).slice(0, 2)).toEqual([1, 1]);
    await expect.poll(() => lamps(page, "answer"), poll).toEqual([false, false, false, false]);
    // crossing 0.2 upward is plain scroll: no glide
    await page.waitForTimeout(250);
    const g = await glide(page);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(500);
    expect((await glide(page)).started).toBe(g.started);
    expect(await phase(page, "answer")).toBe("enter");
    await page.context().close();
  });

  test("programmatic jumps and focus moves never glide; a restored position goes to the nearest boundary", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    const before = await glide(page);
    // a jump across 0.2 with no input
    await scrollToP(page, "answer", 0.1);
    await page.waitForTimeout(150);
    await scrollToP(page, "answer", 0.3);
    await page.waitForTimeout(400);
    // focus moves into a later section (the release command)
    await page.focus(".sig");
    await page.waitForTimeout(400);
    expect((await glide(page)).started).toBe(before.started);
    // reload in the middle of a content phase (P 0.4 is nearer 0.2): restored at 0.2, no glide
    await scrollToP(page, "setup", 0.4);
    await page.waitForTimeout(200);
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
    const y20 = await yAt(page, "setup", 0.2);
    await expect.poll(() => posY(page), poll).toBe(y20);
    await page.waitForTimeout(400);
    expect((await glide(page)).started).toBe(0);
    expect(await phase(page, "setup")).toBe("content");
    await page.context().close();
  });

  test("steps: five steps inside its hold, one snap point each; a wheel step moves one step (no trap)", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await openLive(page, `${baseUrl}/?forge=0`);
    const active = () => page.locator(".sec-steps").getAttribute("data-active");
    for (let k = 1; k <= 5; k++) {
      await scrollToP(page, "steps", 0.7 + 0.2 * ((2 * k - 1) / 10));
      await expect.poll(active, poll).toBe(String(k));
      expect(await phase(page, "steps")).toBe("hold");
    }
    // from the hold start, each wheel step goes to the next step's centre (never snaps back)
    const snaps = await withModule<number[]>(page, "/src/page/timeline.ts", 'm.timeline.span("steps").snaps.map(Math.round)');
    expect(snaps).toHaveLength(5);
    await scrollToP(page, "steps", 0.7);
    await page.waitForTimeout(300);
    await page.mouse.move(700, 450);
    for (let k = 1; k <= 3; k++) {
      await page.mouse.wheel(0, 120);
      await expect.poll(() => posY(page), poll).toBe(snaps[k - 1]);
      await expect.poll(active, poll).toBe(String(k));
      await page.waitForTimeout(300);
    }
    // and back up
    await page.mouse.wheel(0, -120);
    await expect.poll(() => posY(page), poll).toBe(snaps[1]);
    await expect.poll(active, poll).toBe("2");
    await page.context().close();
  }, 90_000);

  test("shader: draws while idle (always animated) and switches state at the scroll points", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await openLive(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const stats = () => withModule<{ draws: number; state: string; scale: number }>(page, FORGE, "({ ...m.forgeStats })");
    // the hero forms on its own clock, then reads
    expect(["hero.form", "hero.read"]).toContain((await stats()).state);
    await expect.poll(async () => (await stats()).state, poll).toBe("hero.read");
    // idle: still drawing
    const a = (await stats()).draws;
    await page.waitForTimeout(1500);
    expect((await stats()).draws).toBeGreaterThan(a + 2);
    // states at the points: a section's 0 -> arrive, its 0.7 -> read; back -> back
    const at = async (key: string, p: number, want: string) => {
      await scrollToP(page, key, p);
      await expect.poll(async () => (await stats()).state, poll).toBe(want);
    };
    await at("inspection", 0.05, "inspection.arrive");
    await at("inspection", 0.75, "inspection.read");
    // 05 arrives with the flare, then rests (FLARE_HOLD_MS later)
    await scrollToP(page, "steps", 0.885);
    await expect.poll(async () => (await stats()).state, poll).toBe("steps.05.rest");
    await at("impact", 0.1, "impact.arrive");
    await at("release", 0.8, "release.read");
    await at("inspection", 0.1, "inspection.arrive");
    await at("hero", 0.8, "hero.read");
    // render scale within the adaptive range
    const s = (await stats()).scale;
    expect(s).toBeGreaterThanOrEqual(0.6);
    expect(s).toBeLessThanOrEqual(1.5);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 120_000);

  test("reduced motion: no stages, no glide, no canvas; sections in flow", async () => {
    const page = await newPageAt(browser, 1440, 900);
    const errors = await openLive(page, `${baseUrl}/`);
    const m = await page.evaluate(() => ({
      stages: document.querySelectorAll(".slot__stage").length,
      canvas: document.querySelectorAll("canvas").length,
      tracks: "tracks" in document.documentElement.dataset,
      phases: document.querySelectorAll("[data-phase]").length,
    }));
    expect(m).toEqual({ stages: 0, canvas: 0, tracks: false, phases: 0 });
    const y20 = await page.evaluate(() => {
      const s = document.querySelector<HTMLElement>("[data-section-root='answer']")!;
      return s.getBoundingClientRect().top + window.scrollY;
    });
    await page.evaluate((v) => window.scrollTo({ top: v - 40, behavior: "instant" }), y20);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(800);
    // plain scroll only: 40 above + 120 = 80 into the section
    expect(await posY(page)).toBe(Math.round(y20 + 80));
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
