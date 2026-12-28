import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP } from "./harness";
import { copy as gateCopy } from "../../src/sections/gate/copy";
import { copy as timeCopy } from "../../src/sections/time/copy";
import { copy as setupCopy } from "../../src/sections/setup/copy";
import { copy as trustCopy } from "../../src/sections/trust/copy";
import { copy as closeCopy } from "../../src/sections/close/copy";
import { CI, DOCS, REPO } from "../../src/sections/links";

/**
 * Behaviour of the bottom five sections (gate, time, setup, trust, close): the copy is on the page exactly as the copy
 * modules say, the links lead where the brief says, the gate's ratchet plays in order (the FAIL lamp, the floor
 * stepping down to 288), the time bars shrink with the scroll, the install command copies. Pixels are in
 * design.test.ts / regression.test.ts.
 */
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const poll = { timeout: 15_000, interval: 50 };

async function openPage(browser: Browser, url: string, opts: { motion?: boolean } = {}): Promise<{ page: Page; errors: string[] }> {
  const page = await newPageAt(browser, 1440, 900, opts);
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1", undefined, { timeout: 30_000 });
  return { page, errors };
}
const frame = (s: string) => `/frame.html?section=${s}&state=final`;
const lines = (page: Page, root: string) => page.locator(`${root} .term__line`).evaluateAll((ls) => ls.map((l) => (l.textContent === " " ? "" : l.textContent)));

describe("bottom sections: settled frames", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("gate: copy, the ratchet as written (FAIL row a fail lamp, PASS rows in ingot), the decide command", async () => {
    const { page, errors } = await openPage(browser, baseUrl + frame("gate"));
    const c = gateCopy;
    const text = squash(await page.evaluate(() => document.body.innerText));
    for (const s of [c.title, c.lead, c.ratchet.caption, c.body, c.command, c.note]) expect(text).toContain(s);
    expect(await lines(page, ".sec-gate")).toEqual(c.ratchet.lines.map((l) => l.text));
    const tones = await page.locator(".sec-gate .term__line").evaluateAll((ls) => ls.map((l) => [(l as HTMLElement).dataset.lamp, (l as HTMLElement).dataset.tone ?? "text"]));
    expect(tones).toEqual([["line", "text"], ["fail", "fail"], ["line", "pass"], ["line", "pass"], ["line", "text"]]);
    // the free column is clean: no text right of the text column
    expect(await page.locator(".sec-gate .col-free").innerText()).toBe("");
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("time: copy, two figures with sources, the bars at 560 px (389.5 s) and 6 px (4.1 s)", async () => {
    const { page, errors } = await openPage(browser, baseUrl + frame("time"));
    const c = timeCopy;
    const text = squash(await page.evaluate(() => document.body.innerText));
    for (const s of [c.title, ...c.columns.flatMap((x) => [x.label, x.body]), ...c.figures.flatMap((f) => [f.value, f.desc, f.source.label])]) expect(text).toContain(s);
    const bars = await page.locator(".time__bar-row").evaluateAll((rows) => rows.map((r) => [Math.round(r.querySelector(".time__bar")!.getBoundingClientRect().width), r.querySelector(".time__bar-label")!.textContent]));
    expect(bars).toEqual([[560, "full run · 389.5 s"], [6, "this change · 4.1 s"]]);
    expect(await page.locator(".time__bars").getAttribute("aria-label")).toBe("full run · 389.5 s; this change · 4.1 s");
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("setup: copy, the main action to the README's CI section, the snippet as written, the cache note", async () => {
    const { page, errors } = await openPage(browser, baseUrl + frame("setup"));
    const c = setupCopy;
    const text = squash(await page.evaluate(() => document.body.innerText));
    for (const s of [c.title, c.lead, c.action.label, c.note, c.snippet.caption, c.cache]) expect(text).toContain(s);
    expect([await page.locator(".btn").innerText(), await page.locator(".btn").getAttribute("href")]).toEqual([c.action.label, CI]);
    expect(await lines(page, ".sec-setup")).toEqual(c.snippet.lines.map((l) => l.text));
    expect(await page.locator(".sec-setup .term__line[data-tone='ash']").count()).toBe(2);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("trust: one figure row of three (6 of 34 hot), the caveat, the limits, the radar line linked", async () => {
    const { page, errors } = await openPage(browser, baseUrl + frame("trust"));
    const c = trustCopy;
    const figs = await page.locator("article.fig").evaluateAll((as) => as.map((a) => [a.querySelector(".fig__num")!.textContent, a.querySelector(".fig__num")!.hasAttribute("data-hot"), a.querySelector("a")!.getAttribute("href"), a.querySelector(".fig__cav")?.textContent ?? null]));
    expect(figs).toEqual(c.figures.map((f) => [f.value, !!(f as { hot?: boolean }).hot, f.source.href, (f as { caveat?: string }).caveat ?? null]));
    // the row spans both columns: the three figures share 1280 px
    const row = await page.locator(".trust__figs").boundingBox();
    expect([row!.x, row!.width]).toEqual([80, 1280]);
    expect(await page.locator(".trust__limits").innerText()).toBe(c.limits);
    expect(await page.locator(".trust__radar a").getAttribute("href")).toBe(c.radar.href);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("close: copy, the action and install command again, a footer with docs and github only", async () => {
    const { page, errors } = await openPage(browser, baseUrl + frame("close"));
    const c = closeCopy;
    const text = squash(await page.evaluate(() => document.body.innerText));
    for (const s of [c.title, c.lead, c.action.label, c.command, c.note]) expect(text).toContain(s);
    expect(await page.locator(".btn").getAttribute("href")).toBe(CI);
    const footer = await page.locator("footer a").evaluateAll((as) => as.map((a) => [a.textContent || a.getAttribute("aria-label"), a.getAttribute("href")]));
    expect(footer).toEqual([["coderefinery", "/"], ["docs", DOCS], ["github", REPO]]);
    // the text column is centred in the space above the footer
    const col = (await page.locator(".sec-close .col-text").boundingBox())!;
    expect(col.y + col.height / 2).toBeCloseTo(72 + (828 - 72 - 64) / 2, -1);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("bottom sections: live page", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("gate: the ratchet rows light in order, the FAIL lamp among them; the floor steps down 290 -> 289 -> 288", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await scrollToP(page, "gate", 0.15);
    const floor = page.locator(".sec-gate .term__line").nth(gateCopy.ratchet.floorRow);
    await expect.poll(() => floor.textContent(), poll).toContain("290 · next PR");
    // record the lamps switching on and the floor's text changes
    await page.evaluate(() => {
      const w = window as unknown as { lit: string[]; floor: string[] };
      w.lit = [];
      w.floor = [];
      const sec = document.querySelector(".sec-gate")!;
      sec.addEventListener("lamp", (e) => {
        if ((e as CustomEvent<{ on: boolean }>).detail.on) w.lit.push((e.target as HTMLElement).textContent!.slice(0, 6));
      });
      const f = sec.querySelectorAll(".term__line")[4]!;
      new MutationObserver(() => w.floor.push(f.textContent!.split("·")[0]!.trim())).observe(f, { childList: true, characterData: true, subtree: true });
    });
    for (const p of [0.3, 0.45, 0.6, 0.7]) {
      await scrollToP(page, "gate", p);
      await page.waitForTimeout(250);
    }
    await expect.poll(() => page.evaluate(() => (window as unknown as { lit: string[] }).lit.length), poll).toBe(5);
    expect(await page.evaluate(() => (window as unknown as { lit: string[] }).lit)).toEqual(["before", "PR #1 ", "PR #2 ", "PR #4 ", "after "]);
    await expect.poll(() => floor.textContent(), poll).toBe(gateCopy.ratchet.lines[4]!.text);
    expect(await page.evaluate(() => (window as unknown as { floor: string[] }).floor)).toEqual(["after   main   290", "after   main   289", "after   main   288"]);
    expect(await page.locator(".sec-gate [data-lamp='fail'][data-on]").count()).toBe(1);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("time: this change's bar shrinks from the full run (389.5 s) to 4.1 s across the glide, its label counting down", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const at = async (p: number) => {
      await scrollToP(page, "time", p);
      await page.waitForTimeout(150);
      return page.evaluate(() => ({
        shrink: Number(document.querySelector<HTMLElement>(".sec-time")!.dataset.shrink),
        width: Math.round(document.querySelector<HTMLElement>(".time__bar--change")!.getBoundingClientRect().width),
        label: document.querySelectorAll(".time__bar-label")[1]!.textContent,
      }));
    };
    // content 0.5 (P 0.45): the bar still the full run
    expect(await at(0.45)).toEqual({ shrink: 0, width: 560, label: "this change · 389.5 s" });
    const mid = await at(0.6);
    expect(mid.shrink).toBeGreaterThan(0.2);
    expect(mid.shrink).toBeLessThan(0.9);
    expect(mid.width).toBeLessThan(560);
    expect(mid.width).toBeGreaterThan(6);
    expect(await at(0.75)).toEqual({ shrink: 1, width: 6, label: "this change · 4.1 s" });
    // back up: it unwinds
    expect(await at(0.4)).toEqual({ shrink: 0, width: 560, label: "this change · 389.5 s" });
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("the install command copies on click and says so for a moment", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await scrollToP(page, "close", 0.8);
    const cmd = page.locator(".sec-close .cmd");
    await expect.poll(() => cmd.evaluate((e) => Number(getComputedStyle(e.closest("[data-rv]")!).opacity)), poll).toBe(1);
    await cmd.click();
    await expect.poll(() => cmd.locator(".cmd__copied").textContent(), poll).toBe("copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(closeCopy.command);
    await expect.poll(() => cmd.locator(".cmd__copied").textContent(), { timeout: 4000 }).toBe("");
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
