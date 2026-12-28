import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP } from "./harness";
import { copy as heroCopy } from "../../src/sections/hero/copy";
import { copy as whyCopy } from "../../src/sections/why/copy";
import { copy as habitsCopy } from "../../src/sections/habits/copy";
import { CI, DOCS, REPO } from "../../src/sections/links";

/**
 * Behaviour of the top three sections (hero, why, habits) and the page head: the copy is on the page exactly as the copy
 * modules say, the links lead where the brief says, ligatures are off in the mono text, the hero's load entrance (lines,
 * the terminal typing once, then the CTA lamp), why's figures counting in with the track, the habits staggering in
 * during the glide with the 73% counting up. Pixels are in design.test.ts.
 */
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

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

describe("top sections: settled frames", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("hero: every string of the copy module, the nav and action targets, the terminal as written", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=hero&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = heroCopy;
    for (const s of [c.label, ...c.headline, c.lead, c.action.label, c.command, c.note, c.terminal.caption]) expect(text).toContain(s);
    // the headline is one h1 of two lines, chalk then molten
    expect(squash(await page.locator("h1").innerText())).toBe("Agents write the code and the tests. A green run proves neither.");
    const colours = await page.locator("h1 .hero__line").evaluateAll((els) => els.map((e) => getComputedStyle(e).color));
    expect(colours).toEqual(["rgb(236, 237, 239)", "rgb(255, 106, 26)"]);
    // nav: docs (the README until docs exist) and github
    const nav = await page.locator("header nav a").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href")]));
    expect(nav).toEqual([["docs", DOCS], ["github", REPO]]);
    // the one action and the install command (a click copies it)
    expect(await page.locator(".btn").getAttribute("href")).toBe(CI);
    expect(await page.locator(".cmd").getAttribute("aria-label")).toBe(`copy: ${c.command}`);
    // the terminal keeps its columns (double spaces) and the ASCII >= and ->
    const lines = await page.locator(".term__line").evaluateAll((ls) => ls.map((l) => (l.textContent === " " ? "" : l.textContent)));
    expect(lines).toEqual(c.terminal.lines.map((l) => l.text));
    expect(await page.locator(".term__line[data-tone='fail']").count()).toBe(3);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("ligatures are off in Geist Mono / Martian Mono text and on in the Bitter headings", async () => {
    const { page } = await openPage(browser, `${baseUrl}/frame.html?section=hero&state=final`);
    const lig = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).fontVariantLigatures);
    expect(await lig(".term__line")).toBe("none");
    expect(await lig(".cmd__text")).toBe("none");
    expect(await lig(".t-lead")).toBe("none");
    expect(await lig(".hero__line")).toBe("normal");
    // smoke: the survivor line really holds the ASCII operators the ligature would have joined
    expect(await page.locator(".term__line[data-tone='fail']").first().textContent()).toContain(">= -> >");
    await page.context().close();
  });

  test("why: four figures with their sources (two hot), the quote linked to its source", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=why&state=final`);
    const figs = await page.locator("article.fig").evaluateAll((as) =>
      as.map((a) => ({
        value: a.querySelector(".fig__num")!.textContent,
        hot: a.querySelector(".fig__num")!.hasAttribute("data-hot"),
        desc: a.querySelector(".fig__desc")!.textContent,
        source: a.querySelector("a")!.textContent,
        href: a.querySelector("a")!.getAttribute("href"),
        target: a.querySelector("a")!.getAttribute("target"),
      })),
    );
    const want = whyCopy.figures.flat();
    expect(figs).toEqual(want.map((f) => ({ value: f.value, hot: !!(f as { hot?: boolean }).hot, desc: f.desc, source: f.source.label, href: f.source.href, target: "_blank" })));
    expect(figs.filter((f) => f.hot).map((f) => f.value)).toEqual(["+441%", "80.2%"]);
    // the hot figures glow (settled: their lamp is on)
    expect(await page.locator(".fig__num[data-hot]").first().evaluate((e) => getComputedStyle(e).filter)).toContain("drop-shadow");
    expect(squash(await page.locator("h2").innerText())).toBe(whyCopy.title);
    expect(await page.locator(".why__quote a").getAttribute("href")).toBe(whyCopy.quote.href);
    expect(squash(await page.locator(".why__quote").innerText())).toBe(whyCopy.quote.text);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("habits: label, h2 and lead, then three habits in order, the 73% in slag (no glow), two sourced, the third not", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=habits&state=final`);
    const c = habitsCopy;
    expect(squash(await page.locator(".habits__text .t-label").innerText())).toBe(c.label);
    expect(squash(await page.locator("h2").innerText())).toBe(c.title);
    expect(squash(await page.locator(".habits__lead").innerText())).toBe(c.lead);
    const habits = await page.locator("article.habit").evaluateAll((as) =>
      as.map((a) => ({
        n: a.querySelector(".t-label")!.textContent,
        title: a.querySelector("h3")!.textContent,
        body: a.querySelector(".habit__body")!.textContent,
        figure: a.querySelector(".habit__num")?.textContent ?? null,
        note: a.querySelector(".habit__note")!.textContent,
        source: a.querySelector("a") ? { label: a.querySelector("a")!.textContent, href: a.querySelector("a")!.getAttribute("href"), target: a.querySelector("a")!.getAttribute("target") } : null,
      })),
    );
    expect(habits).toEqual(
      c.habits.map((x) => ({ n: x.n, title: x.title, body: x.body, figure: x.figure ?? null, note: x.note, source: x.source ? { label: x.source.label, href: x.source.href, target: "_blank" } : null })),
    );
    expect(habits.map((x) => x.source?.href ?? null)).toEqual([
      "https://newsletter.pragmaticengineer.com/p/tdd-ai-agents-and-coding-with-kent",
      "https://github.com/anthropics/claude-code/issues/104504",
      null,
    ]);
    // the figure: Martian Mono 56 in slag (#FF5A4E), no glow, and it is a speed counter
    const fig = await page.locator(".habit__num").evaluate((e) => {
      const cs = getComputedStyle(e);
      return { family: cs.fontFamily, size: cs.fontSize, color: cs.color, filter: cs.filter, count: e.hasAttribute("data-count") };
    });
    expect(fig).toEqual({ family: expect.stringContaining("Martian Mono"), size: "56px", color: "rgb(255, 90, 78)", filter: "none", count: true });
    // three columns side by side under the text column, each under a hairline, the free column top right
    const boxes = await page.locator("article.habit").evaluateAll((as) => as.map((a) => {
      const r = a.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), rule: getComputedStyle(a, "::before").backgroundColor };
    }));
    expect(boxes.map((b) => b.x)).toEqual([80, 523, 965]);
    expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
    expect(boxes.map((b) => b.rule)).toEqual(Array(3).fill("rgb(36, 38, 43)"));
    // smoke: the section is one stage with three habits and two links
    expect(await page.locator("article.habit").count()).toBe(3);
    expect(await page.locator(".sec-habits a").count()).toBe(2);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("index.html head: the v5 title and the hero lead as the description", async () => {
    const { page } = await openPage(browser, `${baseUrl}/?settled=1`);
    expect(await page.title()).toBe("coderefinery · Agents write the code and the tests. A green run proves neither.");
    expect(await page.locator("meta[name='description']").getAttribute("content")).toBe(heroCopy.lead);
    await page.context().close();
  });
});

describe("top sections: live page", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("hero load: the lines reveal on the clock, the terminal types once, then the CTA lamp switches on", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const state = () =>
      page.evaluate(() => {
        const btn = document.querySelector<HTMLElement>(".sec-hero .btn")!;
        return {
          typing: document.querySelectorAll(".sec-hero .term__line[data-typing]").length,
          lamp: btn.hasAttribute("data-on"),
          own: btn.hasAttribute("data-lamp-own"),
          items: [...document.querySelectorAll<HTMLElement>(".sec-hero [data-rv]")].map((i) => Number(i.style.getPropertyValue("--p") || "1")),
        };
      });
    const early = await state();
    // the button's lamp is the hero's own: it waits for the terminal
    expect(early.own).toBe(true);
    expect(early.items).toHaveLength(6);
    await expect.poll(async () => (await state()).lamp, { timeout: 8000, interval: 50 }).toBe(true);
    const done = await state();
    expect(done).toMatchObject({ typing: 0, lamp: true });
    expect(done.items.every((v) => v === 1)).toBe(true);
    // smoke: every line is whole again (no clip left)
    expect(await page.locator(".sec-hero .term__line").evaluateAll((ls) => ls.filter((l) => getComputedStyle(l).clipPath !== "none").length)).toBe(0);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("why: the h2 arrives while it enters, the figures count in during the content phase, the hot ones glow when landed", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const items = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-section-root='why'] [data-rv]")].map((i) => Number(i.style.getPropertyValue("--p") || "1")));
    await scrollToP(page, "why", 0.19);
    await expect.poll(async () => (await items())[0]! > 0.9, { timeout: 10_000 }).toBe(true);
    expect((await items()).slice(1).every((v) => v === 0)).toBe(true);
    expect(await page.locator("[data-section-root='why'] .fig__num[data-hot][data-on]").count()).toBe(0);
    await scrollToP(page, "why", 0.7);
    await expect.poll(async () => (await items()).every((v) => v === 1), { timeout: 10_000 }).toBe(true);
    // counted and landed: the figures read their values, the hot lamps are on
    await expect
      .poll(() => page.locator("[data-section-root='why'] .fig__num").evaluateAll((ns) => ns.map((n) => n.textContent)), { timeout: 10_000 })
      .toEqual(whyCopy.figures.flat().map((f) => f.value));
    await expect.poll(() => page.locator("[data-section-root='why'] .fig__num[data-hot][data-on]").count(), { timeout: 10_000 }).toBe(2);
    expect(errors).toEqual([]);
    await page.context().close();
  });
  test("habits: the label and h2 arrive while it enters, the habits stagger in during the glide, the 73% counts up", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const sel = "[data-section-root='habits']";
    const items = () => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} [data-rv]`)].map((i) => Number(i.style.getPropertyValue("--p") || "1")), sel);
    const num = () => page.locator(`${sel} .habit__num`).evaluate((e) => ({ text: e.textContent, counted: (e as HTMLElement).dataset.final ?? null }));
    // label, h2, lead, three habits
    expect(await items()).toHaveLength(6);
    await scrollToP(page, "habits", 0.19);
    await expect.poll(async () => (await items()).slice(0, 2).every((v) => v > 0.9), { timeout: 10_000 }).toBe(true);
    expect((await items()).slice(2).every((v) => v === 0)).toBe(true);
    expect(await num()).toEqual({ text: "73%", counted: null });
    // half way through the content phase: the lead is in, the first habit coming, the third not yet
    await scrollToP(page, "habits", 0.45);
    await expect
      .poll(async () => {
        const v = await items();
        return v[2] === 1 && v[3]! > 0.5 && v[3]! < 1 && v[4]! > 0 && v[4]! < 0.5 && v[5] === 0;
      }, { timeout: 10_000 })
      .toBe(true);
    const mid = await items();
    expect(mid.slice(2)).toEqual([...mid.slice(2)].sort((a, b) => b - a));
    await scrollToP(page, "habits", 0.7);
    await expect.poll(async () => (await items()).every((v) => v === 1), { timeout: 10_000 }).toBe(true);
    // counted and landed: the speed counter ran on the 73% and it reads its value again
    await expect.poll(num, { timeout: 10_000 }).toEqual({ text: "73%", counted: "73%" });
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
