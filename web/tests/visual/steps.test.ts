import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP, withModule as withMod, yAt } from "./harness";

/**
 * Steps behaviour (spec f0wSd) on the live page: its hold (track P 0.7 -> 0.9) drives the active step (4 % hysteresis), the
 * tab labels, the body swap and its lamps; tabs work by click and keyboard; the forge follows; reduced motion stacks
 * the five steps. Pixel fidelity of the five keyframes is design.test.ts ("steps/0k").
 */
const FORGE = "/src/page/forge/index.ts";
const withModule = withMod;

/** what the frames show per step, verdict lamps in row order */
const LAMPS = [
  ["neutral FILED", "neutral UNCHECKED", "neutral UNCHECKED", "neutral UNCHECKED", "pass PASS"],
  ["pass PASS"],
  ["fail FAIL", "warn WARN"],
  ["fail FAIL", "warn WARN"],
  ["stop STOP"],
];
const KEYS = [
  "agent/measure/assay/refine/CI",
  "done/measure/assay/refine/CI",
  "done/done/assay/refine/CI",
  "done/done/done/refine/CI",
  "done/done/done/done/CI",
];

interface Snap {
  active: number;
  visible: string[];
  keys: string;
  selected: string[];
  lamps: string[];
  lit: boolean[];
}

async function open(page: Page, url: string) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.ready !== undefined, undefined, { timeout: 30_000 });
  return errors;
}

/** scroll so the steps hold progress is p (instant: no input, so no glide and no step snap) */
const scrollToPin = (page: Page, p: number) => scrollToP(page, "steps", 0.7 + 0.2 * p);

const snap = (page: Page): Promise<Snap> =>
  page.evaluate(() => {
    const sec = document.querySelector<HTMLElement>(".sec-steps")!;
    const active = Number(sec.dataset.active ?? 0);
    const body = sec.querySelector<HTMLElement>(`.steps__body[data-step="${active}"]`);
    const lamps = body ? [...body.querySelectorAll<HTMLElement>("[data-lamp]")] : [];
    return {
      active,
      visible: [...sec.querySelectorAll<HTMLElement>(".steps__body")].filter((b) => !b.hasAttribute("data-hidden")).map((b) => b.dataset.step!),
      keys: [...sec.querySelectorAll(".tabs__key")].map((k) => k.textContent).join("/"),
      selected: [...sec.querySelectorAll("[role=tab][aria-selected=true]")].map((t) => t.id),
      lamps: lamps.map((l) => `${l.dataset.lamp} ${l.textContent}`),
      lit: lamps.map((l) => l.hasAttribute("data-on")),
    };
  });

/** wait until the active step's body has finished its swap (every lamp lit) */
const settle = (page: Page, k: number) =>
  page.waitForFunction(
    (k) => {
      const sec = document.querySelector<HTMLElement>(".sec-steps")!;
      const b = sec.querySelector<HTMLElement>(`.steps__body[data-step="${k}"]`)!;
      return sec.dataset.active === String(k) && [...b.querySelectorAll("[data-lamp]")].every((l) => l.hasAttribute("data-on"));
    },
    k,
    { timeout: 10_000 },
  );

describe("steps", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("scrolling the hold activates 01 -> 05 in order, back reverses; one body at a time; 4 % hysteresis", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/?forge=0`);
    const seen: number[] = [];
    let maxVisible = 0;
    const walk = async (from: number, to: number) => {
      const n = 40;
      for (let i = 0; i <= n; i++) {
        await scrollToPin(page, from + ((to - from) * i) / n);
        await page.waitForTimeout(40);
        const s = await snap(page);
        maxVisible = Math.max(maxVisible, s.visible.length);
        if (s.active && s.active !== seen[seen.length - 1]) seen.push(s.active);
      }
    };
    await walk(0, 1);
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    seen.length = 0;
    await walk(1, 0);
    expect(seen).toEqual([5, 4, 3, 2, 1]);
    // bodies never overlap
    expect(maxVisible).toBe(1);

    // hysteresis around the 01 | 02 boundary (hold 0.2 = one step): 2 % past keeps 01, 6 % switches
    await scrollToPin(page, 0.1);
    await settle(page, 1);
    await scrollToPin(page, 0.2 + 0.2 * 0.02);
    await page.waitForTimeout(150);
    expect((await snap(page)).active).toBe(1);
    await scrollToPin(page, 0.2 + 0.2 * 0.06);
    await page.waitForTimeout(150);
    expect((await snap(page)).active).toBe(2);
    // and back: 2 % before the boundary keeps 02, 6 % returns to 01
    await scrollToPin(page, 0.2 - 0.2 * 0.02);
    await page.waitForTimeout(150);
    expect((await snap(page)).active).toBe(2);
    await scrollToPin(page, 0.2 - 0.2 * 0.06);
    await page.waitForTimeout(150);
    expect((await snap(page)).active).toBe(1);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 120_000);

  test("each step: tab labels ('done' once passed, 05 reads 'CI'), its tab selected, lamps as in the frames", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/?forge=0`);
    for (let k = 1; k <= 5; k++) {
      await scrollToPin(page, (2 * k - 1) / 10);
      await settle(page, k);
      const s = await snap(page);
      expect(s).toEqual({ active: k, visible: [String(k)], keys: KEYS[k - 1], selected: [`steps-tab-${k}`], lamps: LAMPS[k - 1], lit: LAMPS[k - 1]!.map(() => true) });
    }
    // STOP is the one expressive moment: the stamp glows, the beam glows on 05 only
    const glow = await page.evaluate(() => ({
      stamp: getComputedStyle(document.querySelector(".sec-steps .stamp")!).filter,
      beam: document.querySelector(".sec-steps .tabs")!.hasAttribute("data-glow"),
    }));
    expect(glow.stamp).toContain("drop-shadow");
    expect(glow.beam).toBe(true);
    await scrollToPin(page, 0.7);
    await settle(page, 4);
    expect(await page.evaluate(() => document.querySelector(".sec-steps .tabs")!.hasAttribute("data-glow"))).toBe(false);
    await page.context().close();
  }, 120_000);

  test("lamps switch on last: during the swap the incoming body's lamps wait", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/?forge=0`);
    await scrollToPin(page, 0.3);
    await settle(page, 2);
    await scrollToPin(page, 0.5);
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "3");
    const early = await snap(page);
    expect(early.lit).toEqual([false, false]);
    await settle(page, 3);
    expect((await snap(page)).lit).toEqual([true, true]);
    await page.context().close();
  }, 60_000);

  test("keyboard: arrows move focus and switch instantly; Home / End", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/?forge=0`);
    await scrollToPin(page, 0.1);
    await settle(page, 1);
    await page.focus("#steps-tab-1");
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[role=tab]")].map((t) => t.tabIndex))).toEqual([0, -1, -1, -1, -1]);
    await page.keyboard.press("ArrowRight");
    // instant: the next frame shows step 02 complete (items in, lamp on), no swap clock
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "2", undefined, { timeout: 2000 });
    const s = await snap(page);
    expect(s).toMatchObject({ active: 2, visible: ["2"], selected: ["steps-tab-2"], lit: [true] });
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("steps-tab-2");
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#steps-panel-2 [data-sw]")].every((el) => el.style.getPropertyValue("--p") === "1"))).toBe(true);
    await page.keyboard.press("End");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "5", undefined, { timeout: 2000 });
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("steps-tab-5");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "4", undefined, { timeout: 2000 });
    await page.keyboard.press("Home");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "1", undefined, { timeout: 2000 });
    expect((await snap(page)).keys).toBe(KEYS[0]);
    await page.context().close();
  }, 60_000);

  test("click a tab: smooth scroll to that step's centre", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/?forge=0`);
    await scrollToPin(page, 0.1);
    await settle(page, 1);
    await page.click("#steps-tab-3");
    await settle(page, 3);
    const centre = await yAt(page, "steps", 0.7 + 0.2 * 0.5);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 5000, interval: 100 }).toBe(centre);
    expect((await snap(page)).active).toBe(3);
    await page.context().close();
  }, 60_000);

  test("the forge follows: a step change switches the shader state to that step", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const state = () => withModule<string>(page, FORGE, "m.forgeStats.state");
    await scrollToPin(page, 0.1);
    await settle(page, 1);
    await expect.poll(state, { timeout: 20_000, interval: 100 }).toBe("steps.01");
    // a keyboard switch scrolls once (instant); the forge moves to steps.02 on its clock
    await page.focus("#steps-tab-1");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".sec-steps")!.dataset.active === "2");
    await expect.poll(state, { timeout: 20_000, interval: 100 }).toBe("steps.02");
    await page.context().close();
  }, 60_000);

  test("reduced motion: no stage, five steps stacked, each under its own tab row, every lamp on", async () => {
    const page = await newPageAt(browser, 1440, 900);
    await open(page, `${baseUrl}/?forge=0`);
    const m = await page.evaluate(() => {
      const sec = document.querySelector<HTMLElement>(".sec-steps")!;
      const stacks = [...sec.querySelectorAll<HTMLElement>(".steps__stack")];
      return {
        mode: sec.dataset.mode,
        pins: document.querySelectorAll("[data-section-root='steps'] .slot__stage").length,
        stacks: stacks.map((s) => ({
          k: s.dataset.stack,
          current: s.querySelector("[aria-current=step] .tabs__num")?.textContent,
          tabs: s.querySelectorAll(".tabs__tab").length,
          body: s.querySelector<HTMLElement>(".steps__body")?.dataset.step,
          lampsOn: [...s.querySelectorAll<HTMLElement>("[data-lamp]")].every((l) => !l.hasAttribute("data-lamp-wait") && getComputedStyle(l).opacity === "1"),
        })),
        tops: stacks.map((s) => s.getBoundingClientRect().top),
      };
    });
    expect(m.mode).toBe("stacked");
    expect(m.pins).toBe(0);
    expect(m.stacks).toEqual(["1", "2", "3", "4", "5"].map((k) => ({ k, current: `0${k}`, tabs: 5, body: k, lampsOn: true })));
    // stacked in order, none overlapping
    expect(m.tops).toEqual([...m.tops].sort((a, b) => a - b));
    await page.context().close();
  }, 60_000);
});
