import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { PNG } from "pngjs";
import { launch, newPageAt, openLive, scrollToP, withModule } from "./harness";

/**
 * Forge smoke (src/page/forge): on index.html with motion allowed, one fixed WebGL canvas sits behind the sections,
 * draws continuously (always animated), at an adaptive render scale, and the page logs no console errors. With
 * reduced motion there is no canvas and the grounds stay solid. The state machine is in tracks.test.ts.
 * Life (life.ts): breathing while idle, the transition curves, the per-section shapes, the liquid narrative (hero /
 * inspection / answer / steps 01-02 liquid, the block from steps 03) and the lava kept dark behind the copy. The
 * software renderer is slow: these poll forgeStats instead of sleeping for exact times.
 */
const FORGE = "/src/page/forge/index.ts";
const draws = (page: Page) => withModule<number>(page, FORGE, "m.forgeStats.draws");
const open = openLive;
const LIFE = "/src/page/forge/life.ts";
/**
 * ground luminance ceilings behind copy (0..1): the calm steel ground measures p95 ~0.12, max ~0.3; a lit lava vein
 * is ~0.6+, so bright veins under the text fail
 */
const LUM_P95 = 0.16;
const LUM_MAX = 0.45;
const poll = { timeout: 30_000, interval: 100 };

interface Stats {
  state: string;
  moving: boolean;
  breath: number;
  offsets: { spin: number; tilt: number; y: number; az: number };
  u: Record<string, number>;
  transition: { key: string; from: string; frames: number; minForm: number; maxBreath: number; maxTwist: number };
}
const stats = (page: Page) => withModule<Stats>(page, FORGE, "JSON.parse(JSON.stringify(m.forgeStats))");
/** wait until `state` has landed and the breathing has faded in */
const settle = (page: Page, state: string) =>
  expect.poll(async () => {
    const s = await stats(page);
    return s.state === state && !s.moving && s.breath === 1;
  }, poll).toBe(true);
/** samples of forgeStats over `ms` (at least `n`), polling */
async function sample(page: Page, ms: number, n = 6): Promise<Stats[]> {
  const out: Stats[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end || out.length < n) {
    out.push(await stats(page));
    await page.waitForTimeout(ms / n);
  }
  return out;
}
const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

/** relative luminance (sRGB, Rec. 709 weights on the 0..1 channel values) of every pixel of a PNG, sorted */
function luminances(buf: Buffer): number[] {
  const png = PNG.sync.read(buf);
  const out: number[] = [];
  for (let i = 0; i < png.data.length; i += 4) out.push((0.2126 * png.data[i]! + 0.7152 * png.data[i + 1]! + 0.0722 * png.data[i + 2]!) / 255);
  return out.sort((a, b) => a - b);
}
/** the canvas alone (the page hidden) behind a CSS-px rectangle, `shots` screenshots spread over `ms`: p95 and max luminance */
async function groundLuminance(page: Page, clip: { x: number; y: number; width: number; height: number }, ms: number, shots: number) {
  await page.evaluate(() => (document.getElementById("page")!.style.visibility = "hidden"));
  const all: number[] = [];
  for (let i = 0; i < shots; i++) {
    for (const l of luminances(await page.screenshot({ clip, scale: "css", timeout: 90_000 }))) all.push(l);
    await page.waitForTimeout(ms / shots);
  }
  await page.evaluate(() => (document.getElementById("page")!.style.visibility = ""));
  all.sort((a, b) => a - b);
  return { p95: all[Math.floor(all.length * 0.95)]!, max: all[all.length - 1]! };
}

describe("forge", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("live page: a WebGL canvas behind the sections draws, no console errors", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    expect(await page.evaluate(() => document.documentElement.dataset.ready)).toBe("1");
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const m = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>("canvas[data-forge]")!;
      const cs = getComputedStyle(c);
      const main = getComputedStyle(document.getElementById("page")!);
      const slot = getComputedStyle(document.querySelector("[data-section-root='inspection']")!);
      return {
        count: document.querySelectorAll("canvas").length,
        webgl: !!c.getContext("webgl"),
        position: cs.position,
        pointer: cs.pointerEvents,
        z: Number(cs.zIndex),
        pageZ: Number(main.zIndex),
        first: document.body.firstElementChild === c,
        width: c.width,
        cssWidth: c.getBoundingClientRect().width,
        slotGround: slot.backgroundColor,
        rendering: cs.imageRendering,
      };
    });
    expect(m.count).toBe(1);
    expect(m.webgl).toBe(true);
    expect(m.position).toBe("fixed");
    expect(m.pointer).toBe("none");
    expect(m.z).toBeLessThan(m.pageZ);
    expect(m.first).toBe(true);
    // the backing store follows the CSS size x the render scale (0.8 .. min(DPR, 1.5)), upscaled smoothly
    const st = await withModule<{ running: boolean; draws: number; scale: number; width: number }>(page, FORGE, "({ ...m.forgeStats })");
    expect(st.scale).toBeGreaterThanOrEqual(0.8);
    expect(st.scale).toBeLessThanOrEqual(1.5);
    expect(st.width).toBe(Math.round(1440 * st.scale));
    expect(m.width).toBeLessThanOrEqual(Math.round(1440 * 1.5));
    expect(m.cssWidth).toBe(1440);
    expect(m.rendering).toBe("auto");
    // grounds go transparent while the canvas carries them
    expect(m.slotGround).toBe("rgba(0, 0, 0, 0)");
    expect(st.running).toBe(true);
    expect(st.draws).toBeGreaterThan(0);
    // always animated: it keeps drawing while nothing else moves
    const idle1 = await draws(page);
    await page.waitForTimeout(1200);
    expect(await draws(page)).toBeGreaterThan(idle1);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("life: idle breathing moves the block within the amplitudes", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const k = await withModule<Record<string, number>>(page, LIFE, "({ spin: m.BREATH_SPIN, tilt: m.BREATH_TILT, y: m.BREATH_FLOAT, az: m.BREATH_LIGHT, min: m.MIN_PERIOD_S, periods: Math.min(m.BREATH_SPIN_S, m.BREATH_TILT_S, m.BREATH_FLOAT_S, m.BREATH_LIGHT_S) })");
    expect(k.periods).toBeGreaterThanOrEqual(k.min!);
    await scrollToP(page, "setup", 0.8);
    await settle(page, "setup.read");
    const xs = await sample(page, 3000);
    for (const s of xs) {
      expect(Math.abs(s.offsets.spin)).toBeLessThanOrEqual(k.spin! + 1e-9);
      expect(Math.abs(s.offsets.tilt)).toBeLessThanOrEqual(k.tilt! + 1e-9);
      expect(Math.abs(s.offsets.y)).toBeLessThanOrEqual(k.y! + 1e-9);
      expect(Math.abs(s.offsets.az)).toBeLessThanOrEqual(k.az! + 1e-9);
    }
    // it moves: spin, tilt, the float and the light all changed over 3 s (slowly: well under the amplitude)
    expect(range(xs.map((s) => s.u.u_spin!))).toBeGreaterThan(0.05);
    expect(range(xs.map((s) => s.u.u_tilt!))).toBeGreaterThan(0.01);
    expect(range(xs.map((s) => s.u.u_blockY!))).toBeGreaterThan(0.00001);
    expect(range(xs.map((s) => s.u.u_lightAz!))).toBeGreaterThan(0.1);
    expect(range(xs.map((s) => s.u.u_spin!))).toBeLessThanOrEqual(2 * k.spin!);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 120_000);

  test("life: a section transition has no breathing, softens (form < 1) and swirls the Damascus, then lands solid", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    await scrollToP(page, "setup", 0.8);
    await settle(page, "setup.read");
    await scrollToP(page, "legacy", 0.05);
    await expect.poll(async () => {
      const s = await stats(page);
      return s.transition.key === "legacy.arrive" && !s.moving;
    }, poll).toBe(true);
    const s = await stats(page);
    expect(s.transition).toMatchObject({ key: "legacy.arrive", from: "setup.read", maxBreath: 0 });
    expect(s.transition.frames).toBeGreaterThan(0);
    // the dip: below 1, never below 1 - FORM_DIP; the twist above the gate's 1.8
    const dip = await withModule<number>(page, LIFE, "m.FORM_DIP");
    expect(s.transition.minForm).toBeLessThan(1);
    expect(s.transition.minForm).toBeGreaterThanOrEqual(1 - dip - 1e-9);
    expect(s.transition.maxTwist).toBeGreaterThan(1.8);
    // landed: solid again, the twist settled
    expect(s.u.u_form).toBe(1);
    expect(s.u.u_damTwist).toBeCloseTo(1.8, 6);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 120_000);

  test("life: every block section has its own shape (u_blockW / u_blockH), live and in the poses", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const shapes = await withModule<Record<string, [number, number]>>(
      page,
      "/src/page/forge/poses.ts",
      `Object.fromEntries(["impact", "setup", "legacy", "release"].map((k) => { const r = m.sectionPoses(k, true).read; return [k, [r.u_blockW, r.u_blockH]]; }).concat([["steps", [m.stepPose(3).u_blockW, m.stepPose(3).u_blockH]]]))`,
    );
    const pairs = Object.values(shapes).map((p) => p.join("/"));
    expect(new Set(pairs).size).toBe(pairs.length);
    // the release is the bookend: the hero's width (the base block)
    const base = await withModule<number>(page, "/src/page/forge/poses.ts", 'm.pose("hero.top").u_blockW');
    expect(shapes.release![0]).toBe(base);
    for (const w of Object.values(shapes)) expect(w[0]).toBeGreaterThanOrEqual(0.1);
    // live: the landed read pose carries its section's shape
    for (const key of ["impact", "legacy"]) {
      await scrollToP(page, key, key === "impact" ? 0.95 * 0.9 : 0.8);
      await settle(page, `${key}.read`);
      const u = (await stats(page)).u;
      expect([u.u_blockW, u.u_blockH]).toEqual(shapes[key]);
    }
    await page.context().close();
  }, 120_000);

  test("narrative: the hero stays liquid (blobs, never the block); steps 01-02 liquid, 03 the block", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    // the background fades in
    expect(await page.evaluate(() => document.querySelector<HTMLElement>("canvas[data-forge]")!.style.opacity)).toBe("1");
    await settle(page, "hero.read");
    const hero = (await sample(page, 3000)).map((s) => s.u.u_form!);
    for (const f of hero) {
      expect(f).toBeGreaterThan(0.3);
      expect(f).toBeLessThan(0.65);
    }
    expect(range(hero)).toBeGreaterThan(0.005);
    const step = async (k: number) => {
      await scrollToP(page, "steps", 0.7 + (0.2 * (2 * k - 1)) / 10);
      await settle(page, `steps.0${k}`);
      return (await stats(page)).u.u_form!;
    };
    expect(await step(1)).toBeLessThan(0.7);
    expect(await step(2)).toBeLessThan(0.7);
    expect(await step(3)).toBe(1);
    expect(await step(4)).toBe(1);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 150_000);

  test("inspection: the metal runs hot / cold, the lava stays calm and dark behind the copy (hero, answer too)", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    await scrollToP(page, "inspection", 0.8);
    await settle(page, "inspection.read");
    const xs = await sample(page, 6000, 10);
    // the metal swings (glow, light, form); the lava does not (u_heat constant)
    expect(range(xs.map((s) => s.u.u_glow!))).toBeGreaterThan(0.2);
    expect(range(xs.map((s) => s.u.u_lightInt!))).toBeGreaterThan(0.15);
    expect(range(xs.map((s) => s.u.u_form!))).toBeGreaterThan(0.02);
    expect(range(xs.map((s) => s.u.u_heat!))).toBe(0);
    // the ground behind the stat grid over ~6 s: dark enough for the copy
    const grid = await groundLuminance(page, { x: 64, y: 300, width: 1312, height: 420 }, 6000, 4);
    // the hero's copy column and the answer's rows
    await scrollToP(page, "hero", 0.8);
    await settle(page, "hero.read");
    const hero = await groundLuminance(page, { x: 64, y: 290, width: 780, height: 470 }, 2000, 2);
    await scrollToP(page, "answer", 0.8);
    await settle(page, "answer.read");
    const answer = await groundLuminance(page, { x: 120, y: 90, width: 1200, height: 680 }, 2000, 2);
    console.log(`ground luminance behind copy: inspection ${JSON.stringify(grid)}, hero ${JSON.stringify(hero)}, answer ${JSON.stringify(answer)}`);
    for (const g of [grid, hero, answer]) {
      expect(g.p95).toBeLessThan(LUM_P95);
      expect(g.max).toBeLessThan(LUM_MAX);
    }
    expect(errors).toEqual([]);
    await page.context().close();
  }, 300_000);

  test("reduced motion: no canvas, solid grounds, everything at its end state", async () => {
    const page = await newPageAt(browser, 1440, 900);
    const errors = await open(page, `${baseUrl}/`);
    const m = await page.evaluate(() => ({
      canvas: document.querySelectorAll("canvas").length,
      forge: "forge" in document.documentElement.dataset,
      ground: getComputedStyle(document.querySelector("[data-section-root='inspection'] .sec")!).backgroundColor,
      stages: document.querySelectorAll(".slot__stage").length,
    }));
    expect(m).toEqual({ canvas: 0, forge: false, ground: "rgb(25, 18, 16)", stages: 0 });
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
