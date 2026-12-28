import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { PNG } from "pngjs";
import { launch, newPageAt, openLive, scrollToP, withModule } from "./harness";

/**
 * Forge (src/page/forge): on index.html with motion allowed, one fixed WebGL canvas sits behind the sections, draws
 * continuously (always animated), at an adaptive render scale, and the page logs no console errors. With reduced
 * motion there is no canvas and the grounds stay solid. The v5 model: a rest pose per section (u_scale 0.72), the
 * eruption across each hand-over (peak 1.7 major, 1.2 minor, heat 1, spread 1.4, the heat centre gliding through the
 * mid point), no eruption between the walkthrough's beats, the liquid -> block narrative, breathing, the re-form, the
 * ground kept dark behind the copy. The software renderer is slow: these poll forgeStats instead of sleeping.
 */
const FORGE = "/src/page/forge/index.ts";
const draws = (page: Page) => withModule<number>(page, FORGE, "m.forgeStats.draws");
const open = openLive;
const LIFE = "/src/page/forge/life.ts";
/**
 * ground luminance ceilings behind copy (0..1): the v5 rests measure p95 0.05-0.10, max 0.13-0.29 behind the text
 * columns; a lit lava vein is ~0.6+, so bright veins under the text fail
 */
const LUM_P95 = 0.16;
const LUM_MAX = 0.45;
const poll = { timeout: 60_000, interval: 150 };

interface Stats {
  state: string;
  erupt: number;
  moving: boolean;
  settled: boolean;
  breath: number;
  offsets: { spin: number; tilt: number; y: number; az: number };
  u: Record<string, number>;
  transition: { key: string; from: string; frames: number; minForm: number; maxBreath: number; maxTwist: number; maxScale: number };
}
const stats = (page: Page) => withModule<Stats>(page, FORGE, "JSON.parse(JSON.stringify(m.forgeStats))");
/** wait until `state` has landed (what is drawn has settled) and the breathing has faded in */
const settle = (page: Page, state: string) =>
  expect.poll(async () => {
    const s = await stats(page);
    return s.state === state && !s.moving && s.breath === 1;
  }, poll).toBe(true);
/** wait until what is drawn has settled on the scrubbed value at `state` (inside a hand-over too) */
const still = (page: Page, state: string) =>
  expect.poll(async () => {
    const s = await stats(page);
    return s.state === state && s.settled;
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
      const slot = getComputedStyle(document.querySelector("[data-section-root='why']")!);
      const sec = getComputedStyle(document.querySelector("[data-section-root='why'] .sec")!);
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
        grounds: [slot.backgroundColor, sec.backgroundColor],
        rendering: cs.imageRendering,
      };
    });
    expect(m).toMatchObject({ count: 1, webgl: true, position: "fixed", pointer: "none", first: true, cssWidth: 1440, rendering: "auto" });
    expect(m.z).toBeLessThan(m.pageZ);
    // the backing store follows the CSS size x the render scale (0.8 .. min(DPR, 1.5)), upscaled smoothly
    const st = await withModule<{ running: boolean; draws: number; scale: number; width: number }>(page, FORGE, "({ ...m.forgeStats })");
    expect(st.scale).toBeGreaterThanOrEqual(0.8);
    expect(st.scale).toBeLessThanOrEqual(1.5);
    expect(st.width).toBe(Math.round(1440 * st.scale));
    expect(m.width).toBeLessThanOrEqual(Math.round(1440 * 1.5));
    // grounds go transparent while the canvas carries them
    expect(m.grounds).toEqual(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"]);
    expect(st.running).toBe(true);
    expect(st.draws).toBeGreaterThan(0);
    // always animated: it keeps drawing while nothing else moves
    const idle1 = await draws(page);
    await page.waitForTimeout(1200);
    expect(await draws(page)).toBeGreaterThan(idle1);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("rest: every section rests at u_scale 0.72, heat 0.8, spread 0.9, its own heat centre and metal (poses.json)", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const poses = await withModule<Record<string, Record<string, number>>>(
      page,
      "/src/page/forge/poses.ts",
      `Object.fromEntries(["hero", "why", "habits", "walkthrough.measure", "walkthrough.assay", "walkthrough.refine", "gate", "time", "setup", "trust", "close"].map((k) => [k, m.pose(k)]))`,
    );
    for (const [k, u] of Object.entries(poses)) expect([k, u.u_scale, u.u_heat, u.u_spread]).toEqual([k, 0.72, 0.8, 0.9]);
    // each section's metal is its own: position and shape differ (the beats share their place, top right)
    const where = Object.entries(poses).filter(([k]) => !k.startsWith("walkthrough.a") && !k.startsWith("walkthrough.r")).map(([, u]) => [u.u_blockX, u.u_blockY, u.u_blockW, u.u_blockH].join("/"));
    expect(new Set(where).size).toBe(where.length);
    // live: the landed rest is the pose (heat centre, metal), at rest scale
    for (const [key, p] of [["gate", 0.8], ["trust", 0.8]] as const) {
      await scrollToP(page, key, p);
      await settle(page, key);
      const u = (await stats(page)).u;
      expect([u.u_scale, u.u_heat, u.u_spread, u.u_heatX, u.u_heatY, u.u_blockW, u.u_blockH]).toEqual([0.72, 0.8, 0.9, poses[key]!.u_heatX, poses[key]!.u_heatY, poses[key]!.u_blockW, poses[key]!.u_blockH]);
    }
    expect(errors).toEqual([]);
    await page.context().close();
  }, 180_000);

  test("eruption: a major hand-over peaks at u_scale 1.7, a minor one at 1.2 (heat 1, spread 1.4), then settles back to 0.72", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const T = await withModule<{ mid: { u_heatX: number; u_heatY: number } }>(page, "/src/page/forge/poses.ts", "({ mid: m.MID })");
    // the peak sits at the leaving section's 1 = the next one's 0.1 (half way through the hand-over window)
    for (const [key, peak, from] of [["why", 1.7, "hero"], ["habits", 1.2, "why"], ["walkthrough", 1.7, "habits"], ["time", 1.2, "gate"], ["close", 1.7, "trust"]] as const) {
      await scrollToP(page, key, 0.1);
      await still(page, `${from}>${key}`);
      const s = await stats(page);
      expect(s.erupt).toBeCloseTo(1, 3);
      expect(s.u.u_scale).toBeCloseTo(peak, 3);
      expect(s.u.u_heat).toBeCloseTo(1, 3);
      expect(s.u.u_spread).toBeCloseTo(1.4, 3);
      // the heat centre passes the mid point between the two clean areas
      expect(s.u.u_heatX).toBeCloseTo(T.mid.u_heatX, 3);
      expect(s.u.u_heatY).toBeCloseTo(T.mid.u_heatY, 3);
    }
    // a quarter of the way in: on its way up, below the peak
    await scrollToP(page, "why", 0.05);
    await still(page, "hero>why");
    const up = (await stats(page)).u.u_scale!;
    expect(up).toBeGreaterThan(0.72);
    expect(up).toBeLessThan(1.7);
    // past the window (the next section's 0.2): back at rest, the eruption logged on the way
    await scrollToP(page, "why", 0.3);
    await settle(page, "why");
    const s = await stats(page);
    expect([s.erupt, s.u.u_scale, s.u.u_heat, s.u.u_spread]).toEqual([0, 0.72, 0.8, 0.9]);
    expect(s.transition.key).toBe("why");
    expect(errors).toEqual([]);
    await page.context().close();
  }, 240_000);

  test("walkthrough: no eruption between beats; measure liquid, assay forms the block, refine shines and widens", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const beat = async (k: number, name: string) => {
      await scrollToP(page, "walkthrough", 0.7 + (0.2 * (2 * k - 1)) / 6);
      await settle(page, `walkthrough.${name}`);
      return stats(page);
    };
    const m = await beat(1, "measure");
    expect(m.u.u_form).toBeLessThan(0.7);
    const a = await beat(2, "assay");
    // the switch ran at rest scale: never above 0.72, and it forms the block
    expect(a.transition).toMatchObject({ key: "walkthrough.assay", from: "walkthrough.measure" });
    expect(a.transition.maxScale).toBeCloseTo(0.72, 6);
    expect(a.u.u_form).toBe(1);
    expect(a.u.u_dam).toBeCloseTo(0.5, 6);
    const r = await beat(3, "refine");
    expect(r.transition.maxScale).toBeCloseTo(0.72, 6);
    expect([r.u.u_form, r.u.u_dam, r.u.u_blockW]).toEqual([1, 1, 0.42]);
    expect(r.u.u_lightInt).toBeGreaterThanOrEqual(1.8);
    // the metal stays top right through all three beats
    for (const s of [m, a, r]) {
      expect(s.u.u_blockX).toBe(0.8);
      expect(s.u.u_blockY).toBeCloseTo(0.3, 1); // ± the breathing float
    }
    expect(errors).toEqual([]);
    await page.context().close();
  }, 180_000);

  test("life: idle breathing moves the block within the amplitudes", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    const k = await withModule<Record<string, number>>(page, LIFE, "({ spin: m.BREATH_SPIN, tilt: m.BREATH_TILT, y: m.BREATH_FLOAT, az: m.BREATH_LIGHT, min: m.MIN_PERIOD_S, periods: Math.min(m.BREATH_SPIN_S, m.BREATH_TILT_S, m.BREATH_FLOAT_S, m.BREATH_LIGHT_S) })");
    expect(k.periods).toBeGreaterThanOrEqual(k.min!);
    await scrollToP(page, "setup", 0.8);
    await settle(page, "setup");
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
    // the rest pose itself never changes scale while breathing
    for (const s of xs) expect(s.u.u_scale).toBe(0.72);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 180_000);

  test("life: a hand-over between solid poses has no breathing, softens (form < 1) and swirls the Damascus, then lands solid", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    await scrollToP(page, "setup", 0.8);
    await settle(page, "setup");
    // walk through the hand-over in small steps (a reader scrolling), then land in trust
    for (const p of [0.04, 0.08, 0.1, 0.12, 0.16, 0.25]) {
      await scrollToP(page, "trust", p);
      await page.waitForTimeout(400);
    }
    await settle(page, "trust");
    const s = await stats(page);
    const dip = await withModule<number>(page, LIFE, "m.FORM_DIP");
    // landed: solid again, the twist settled
    expect(s.transition.from).toBe("setup>trust");
    expect(s.u.u_form).toBe(1);
    expect(s.u.u_damTwist).toBeCloseTo(1.8, 6);
    // mid hand-over: no breathing, the block softened (never below 1 - FORM_DIP) and the twist above 1.8
    await scrollToP(page, "trust", 0.1);
    await still(page, "setup>trust");
    const mid = await stats(page);
    expect(mid.breath).toBe(0);
    expect(mid.u.u_form).toBeLessThan(1);
    expect(mid.u.u_form).toBeGreaterThanOrEqual(1 - dip - 1e-9);
    expect(mid.u.u_damTwist).toBeGreaterThan(1.8);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 240_000);

  test("narrative: hero, why, habits and measure are liquid (the hero never the block); gate onwards is the block", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    // the background fades in
    expect(await page.evaluate(() => document.querySelector<HTMLElement>("canvas[data-forge]")!.style.opacity)).toBe("1");
    await settle(page, "hero");
    const hero = (await sample(page, 3000)).map((s) => s.u.u_form!);
    for (const f of hero) {
      expect(f).toBeGreaterThan(0.3);
      expect(f).toBeLessThan(0.65);
    }
    expect(range(hero)).toBeGreaterThan(0.005);
    for (const key of ["why", "habits"]) {
      await scrollToP(page, key, 0.8);
      await settle(page, key);
      expect((await stats(page)).u.u_form).toBeLessThan(0.7);
    }
    for (const key of ["gate", "close"]) {
      await scrollToP(page, key, 0.8);
      await settle(page, key);
      expect((await stats(page)).u.u_form).toBe(1);
    }
    expect(errors).toEqual([]);
    await page.context().close();
  }, 180_000);

  test("why: the metal runs hot / cold, the lava stays calm; the ground is dark behind every text column at rest", async () => {
    const page = await newPageAt(browser, 1440, 900, { motion: true });
    const errors = await open(page, `${baseUrl}/`);
    await page.waitForFunction(() => "forge" in document.documentElement.dataset, undefined, { timeout: 30_000 });
    await scrollToP(page, "why", 0.8);
    await settle(page, "why");
    const xs = await sample(page, 6000, 10);
    // the metal swings (glow, light, form); the lava does not (u_heat constant)
    expect(range(xs.map((s) => s.u.u_glow!))).toBeGreaterThan(0.2);
    expect(range(xs.map((s) => s.u.u_lightInt!))).toBeGreaterThan(0.15);
    expect(range(xs.map((s) => s.u.u_form!))).toBeGreaterThan(0.02);
    expect(range(xs.map((s) => s.u.u_heat!))).toBe(0);
    // the text column of each layout (the why section mirrors the grid: its text column is on the right; habits has
    // its text column top left and the three habits across both columns below, the liquid resting top right)
    const areas: [string, string, number, { x: number; y: number; width: number; height: number }][] = [
      ["why", "why", 0.8, { x: 600, y: 72, width: 760, height: 560 }],
      ["hero", "hero", 0.7, { x: 80, y: 90, width: 760, height: 720 }],
      ["habits", "habits", 0.8, { x: 80, y: 72, width: 760, height: 288 }],
      ["habits.list", "habits", 0.8, { x: 80, y: 434, width: 1280, height: 394 }],
      ["walkthrough", "walkthrough", 0.75, { x: 80, y: 72, width: 760, height: 420 }],
      ["gate", "gate", 0.8, { x: 80, y: 72, width: 760, height: 640 }],
      ["time", "time", 0.8, { x: 80, y: 72, width: 760, height: 560 }],
      ["trust", "trust", 0.8, { x: 80, y: 72, width: 1280, height: 520 }],
      ["close", "close", 0.8, { x: 80, y: 280, width: 760, height: 280 }],
    ];
    const out: Record<string, { p95: number; max: number }> = {};
    for (const [name, key, p, clip] of areas) {
      await scrollToP(page, key, p);
      await settle(page, key === "walkthrough" ? "walkthrough.measure" : key);
      out[name] = await groundLuminance(page, clip, 1500, 2);
    }
    console.log(`ground luminance behind the text columns: ${JSON.stringify(out)}`);
    for (const [key, g] of Object.entries(out)) {
      expect(g.p95, key).toBeLessThan(LUM_P95);
      expect(g.max, key).toBeLessThan(LUM_MAX);
    }
    // smoke: the canvas is not blank behind the copy (some light in the ground)
    expect(Math.max(...Object.values(out).map((g) => g.max))).toBeGreaterThan(0.05);
    expect(errors).toEqual([]);
    await page.context().close();
  }, 600_000);

  test("reduced motion: no canvas, solid grounds, everything at its end state", async () => {
    const page = await newPageAt(browser, 1440, 900);
    const errors = await open(page, `${baseUrl}/`);
    const m = await page.evaluate(() => ({
      canvas: document.querySelectorAll("canvas").length,
      forge: "forge" in document.documentElement.dataset,
      ground: getComputedStyle(document.querySelector("[data-section-root='why'] .sec")!).backgroundColor,
      stages: document.querySelectorAll(".slot__stage").length,
    }));
    expect(m).toEqual({ canvas: 0, forge: false, ground: "rgb(11, 12, 14)", stages: 0 });
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
