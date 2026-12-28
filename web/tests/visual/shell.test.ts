import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser } from "playwright";
import { launch, newPageAt, yAt } from "./harness";

/**
 * Page shell geometry (src/page): the sections are 1440-wide blocks at their natural design height, in flow, all
 * scaled by S = min(1.5, vw / 1440); the page never scrolls sideways. Geometry asserts only, no screenshots.
 */
const KEYS = ["hero", "why", "habits", "walkthrough", "gate", "time", "setup", "trust", "close"];
const widths = [1024, 1280, 1440, 1920, 2560];

describe("page shell", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test.each(widths)("settled page %i px wide: flow order, scaled width, no horizontal overflow", async (w) => {
    const page = await newPageAt(browser, w, 900);
    await page.goto(`${baseUrl}/?settled=1`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      pageH: document.documentElement.scrollHeight,
      canvas: document.querySelectorAll("canvas").length,
      slots: [...document.querySelectorAll<HTMLElement>("[data-section-root]")].map((slot) => {
        const box = slot.querySelector<HTMLElement>(".slot__box")!;
        const s = slot.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        return { key: slot.dataset.sectionRoot!, top: s.top + scrollY, height: s.height, width: s.width, boxTop: b.top + scrollY, boxLeft: b.left, boxWidth: b.width, boxHeight: b.height, design: box.offsetHeight };
      }),
    }));
    expect(m.slots.map((s) => s.key)).toEqual(KEYS);
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    expect(m.canvas).toBe(0);
    const S = Math.min(1.5, w / 1440);
    let y = m.slots[0]!.top;
    for (const s of m.slots) {
      // in flow: each slot starts where the previous one ends; the block sits at the slot top
      expect(s.top).toBeCloseTo(y, 0);
      expect(s.boxTop).toBeCloseTo(s.top, 0);
      // scaled width = the viewport width up to 1.5x, centred; height = design height x S, no overlap
      expect(s.width).toBeCloseTo(w, 0);
      expect(s.boxWidth).toBeCloseTo(1440 * S, 0);
      expect(s.boxLeft).toBeCloseTo((w - 1440 * S) / 2, 0);
      expect(s.height).toBeCloseTo(s.design * S, 0);
      expect(s.boxHeight).toBeCloseTo(s.design * S, 0);
      y = s.top + s.height;
    }
    expect(Math.abs(m.pageH - y)).toBeLessThanOrEqual(1); // scrollHeight is rounded to whole px
    if (w === 1440) for (const s of m.slots) expect([s.boxLeft, s.boxWidth]).toEqual([0, 1440]);
    await page.context().close();
  });

  test("settled page: design heights in page order (the walkthrough stacks its three beats)", async () => {
    const page = await newPageAt(browser, 1440, 900);
    await page.goto(`${baseUrl}/?settled=1`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    const heights = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".slot__box")].map((b) => b.offsetHeight));
    // every stage is 900 design px; the settled walkthrough is its three beats stacked, one stage each
    expect(heights).toEqual([900, 900, 900, 2700, 900, 900, 900, 900, 900]);
    // no stage, no snap when settled
    expect(await page.evaluate(() => document.querySelectorAll(".slot__stage").length)).toBe(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toBe("none");
    await page.context().close();
  });

  test("live page: the top progress bar fills with scroll and marks each section; none when settled", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await page.goto(`${baseUrl}/?forge=0`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
    const read = () =>
      page.evaluate(async () => {
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        const bar = document.querySelector<HTMLElement>(".progress")!;
        const fill = bar.querySelector<HTMLElement>(".progress__fill")!.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        return { top: b.top, width: b.width, fill: fill.width / b.width, ticks: bar.querySelectorAll(".progress__tick").length, past: bar.querySelectorAll(".progress__tick.is-past").length };
      });
    const start = await read();
    expect(start).toMatchObject({ top: 0, width: 1440, ticks: KEYS.length - 1, past: 0 });
    expect(start.fill).toBeLessThan(0.01);
    const mid = await yAt(page, "walkthrough", 0.8);
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), mid);
    const atWalk = await read();
    expect(atWalk.fill).toBeGreaterThan(0.1);
    expect(atWalk.fill).toBeLessThan(0.6);
    expect(atWalk.past).toBe(KEYS.indexOf("walkthrough"));
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    const end = await read();
    expect(end.fill).toBeCloseTo(1, 2);
    expect(end.past).toBe(KEYS.length - 1);
    await page.goto(`${baseUrl}/?settled=1`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
    expect(await page.locator(".progress").count()).toBe(0);
    await page.context().close();
  }, 60_000);

  test.each([[1440, 900], [1440, 700], [1280, 577], [1920, 900]])("live page %i×%i: every stage is seen whole in its hold, at the top, nothing sideways", async (w, h) => {
    const page = await newPageAt(browser, w, h, { motion: true });
    await page.goto(`${baseUrl}/?forge=0`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
    for (const key of KEYS) {
      const y = await yAt(page, key, 0.8);
      const r = await page.evaluate(async ([k, v]) => {
        window.scrollTo({ top: v as number, behavior: "instant" });
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        const b = document.querySelector<HTMLElement>(`[data-section-root='${k}'] .slot__box`)!.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, vh: innerHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
      }, [key, y] as const);
      // whole: the box (scaled to min(width scale, vh / design height)) inside the viewport
      expect(r.top).toBeGreaterThanOrEqual(-0.5);
      expect(r.bottom).toBeLessThanOrEqual(r.vh + 0.5);
      // every stage sits at the top of a taller viewport (no empty band above it)
      expect(Math.abs(r.top)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(r.left - (r.cw - r.right))).toBeLessThanOrEqual(1);
      expect(r.sw).toBeLessThanOrEqual(r.cw);
    }
    await page.context().close();
  }, 60_000);
});
