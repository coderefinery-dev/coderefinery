import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP } from "./harness";
import { copy as heroCopy } from "../../src/sections/hero/copy";
import { copy as inspectionCopy } from "../../src/sections/inspection/copy";
import { copy as answerCopy } from "../../src/sections/answer/copy";

/**
 * Behaviour of the top three sections (hero, inspection, answer): the copy is on the page exactly as the copy modules
 * say, six readings with their figures and real source links, the answer rows map each pain to its command, and the
 * reveal items switch on and off with the section's track progress. Pixels are in design.test.ts / regression.test.ts.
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

  test("hero: every string of the copy module is on the page; docs has no target, github does", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=hero&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = heroCopy;
    const expected = [c.docType, ...c.strip.flatMap((f) => [f.key, f.value]), ...c.headline.lines, c.headline.molten, c.sub.before, c.sub.highlight, c.sub.after, c.context, c.stamp.title, c.stamp.note, c.nav.docs.label, c.nav.github.label];
    for (const s of expected) expect(text).toContain(s);
    // the headline reads as one sentence (the open typo, kept as designed)
    expect(squash(await page.locator("h1").innerText())).toBe("The same agent writes and tests the same code. Nobody measures either.");
    // install command: shown line by line, copied whole
    expect(squash(await page.locator(".cmd__block").innerText())).toBe("$ npx skills add matheusAle/coderefinery");
    expect(await page.locator(".cmd__block").getAttribute("aria-label")).toContain(c.stamp.command);
    // header + nav landmarks; the strip is a description list of four cells
    expect(await page.locator("header nav a").count()).toBe(2);
    expect(await page.locator("dl.spec dt").allInnerTexts()).toEqual(["input", "steps", "method", "stops at"]);
    const docs = page.locator("nav a", { hasText: "docs" });
    expect(await docs.getAttribute("href")).toBe("#");
    expect(await docs.getAttribute("aria-disabled")).toBe("true");
    expect(await page.locator("nav a", { hasText: "github" }).getAttribute("href")).toBe(c.nav.github.href);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("inspection: six readings, each an article with its figure as the heading and a working source link", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=inspection&state=final`);
    const r = await page.evaluate(() =>
      [...document.querySelectorAll("article.reading")].map((a) => ({
        figure: a.querySelector("h3")?.textContent,
        label: a.querySelector(".reading__label")?.textContent,
        tag: a.querySelector(".reading__tag")?.textContent,
        href: a.querySelector("a")?.getAttribute("href"),
        linkText: a.querySelector("a")?.textContent,
        target: a.querySelector("a")?.getAttribute("target"),
        rel: a.querySelector("a")?.getAttribute("rel"),
      })),
    );
    expect(r).toHaveLength(6);
    expect(r.map((x) => x.figure)).toEqual(["+98%", "+441%", "31%", "80.2%", "8.3 → 12.3%", "Adopt"]);
    expect(r.map((x) => x.href)).toEqual(inspectionCopy.readings.map((x) => x.source.href));
    for (const [i, x] of r.entries()) {
      expect(x.linkText).toBe(inspectionCopy.readings[i]!.source.label);
      expect(x.label).toBe(inspectionCopy.readings[i]!.label);
      expect(x.tag).toBe(inspectionCopy.readings[i]!.tag);
      expect(x.href).toMatch(/^https:\/\/[^ ]+$/);
      expect(x.target).toBe("_blank");
      expect(x.rel).toContain("noopener");
    }
    // the two slag figures are the live ones (glow); "Adopt" is a word and is never counted
    expect(await page.locator("h3[data-hot]").allInnerTexts()).toEqual(["+441%", "80.2%"]);
    expect(await page.locator("h3[data-count]").count()).toBe(5);
    expect(await page.locator("h3", { hasText: "Adopt" }).getAttribute("data-count")).toBeNull();
    expect(squash(await page.locator(".insp__head").innerText())).toBe(`${inspectionCopy.headline} ${inspectionCopy.lead.join(" ")}`);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("answer: copy, the example, and four rows that map each pain to measure, assay, refine, gate", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=answer&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = answerCopy;
    for (const s of [...c.headline, c.body, c.highlight, c.example.label, c.example.lead, c.example.result, ...c.example.files.map((f) => f.meta)]) expect(text).toContain(s);
    expect(await page.locator(".ans__file").allInnerTexts().then((a) => a.map(squash))).toEqual(["src/shop/pricing.py 17 lines", "src/shop/quote.py 24 lines", "tests/ 8 tests"]);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll(".ans__row")].map((li) => ({
        tool: li.querySelector(".ctag")?.textContent,
        title: li.querySelector("h3")?.textContent,
        figure: li.querySelector(".ans__figure")?.textContent,
        counted: li.querySelector("[data-count]") !== null,
        lamp: li.querySelector(".ctag")?.getAttribute("data-lamp"),
      })),
    );
    expect(rows.map((r) => r.tool)).toEqual(["measure", "assay", "refine", "gate"]);
    expect(rows.map((r) => r.figure)).toEqual(["+441%", "8.3 → 12.3%", "80.2%", "+31%"]);
    expect(rows.map((r) => r.title)).toEqual(c.rows.map((r) => r.title));
    // answer figures are recalled from the inspection section, not counted
    expect(rows.every((r) => !r.counted)).toBe(true);
    expect(rows.every((r) => r.lamp === "stop")).toBe(true);
    // every claim names its own command
    const bodies = await page.locator(".ans__text").allInnerTexts();
    expect(bodies.map((b, i) => b.startsWith(rows[i]!.tool!) || rows[i]!.tool === "gate")).toEqual([true, true, true, true]);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("top sections: live reveal", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("inspection readings come in across its content phase and go out again when scrolled back; the slag glow waits for the lamp", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const read = () =>
      page.evaluate(() => {
        const items = [...document.querySelectorAll("[data-section-root='inspection'] [data-rv]")] as HTMLElement[];
        return {
          n: items.length,
          p: items.map((i) => Number(i.style.getPropertyValue("--p") || "1")),
          hot: [...document.querySelectorAll<HTMLElement>("[data-section-root='inspection'] h3[data-hot]")].map((h) => h.hasAttribute("data-on")),
        };
      });
    const poll = { timeout: 20_000, interval: 200 };
    // at load the inspection has not started: everything off
    await expect.poll(async () => (await read()).p.every((v) => v === 0), poll).toBe(true);
    expect((await read()).n).toBe(7);
    expect((await read()).hot).toEqual([false, false]);
    // its 0.2: the head (main) is in, the readings not yet
    await scrollToP(page, "inspection", 0.2);
    await expect.poll(async () => (await read()).p[0], poll).toBe(1);
    expect((await read()).p.slice(1).every((v) => v === 0)).toBe(true);
    // mid content: in reading order (the first reading ahead of the last)
    await scrollToP(page, "inspection", 0.45);
    await page.waitForTimeout(800);
    const mid = (await read()).p;
    expect(mid[1]!).toBeGreaterThan(mid[6]!);
    // its 0.7: everything on, the two lamps on
    await scrollToP(page, "inspection", 0.7);
    await expect.poll(async () => (await read()).p.every((v) => v === 1), poll).toBe(true);
    await expect.poll(async () => (await read()).hot, poll).toEqual([true, true]);
    // back to the top: off again, lamps off
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(async () => (await read()).p.every((v) => v === 0), poll).toBe(true);
    expect((await read()).hot).toEqual([false, false]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("hero plays on the clock at load and ends settled; answer rows switch on in order across its content phase", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await expect
      .poll(() => page.evaluate(() => [...document.querySelectorAll("[data-section-root='hero'] [data-rv]")].every((i) => (i as HTMLElement).style.getPropertyValue("--p") === "1")), { timeout: 20_000, interval: 200 })
      .toBe(true);
    // the stamp drew its border (an svg rect) and the beam under the headline is fully drawn
    expect(await page.locator("[data-section-root='hero'] .cmd--stamp .draw__svg rect").count()).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".hero__beam")!).scale)).toBe("1");
    const rowsP = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-section-root='answer'] .ans__row")].map((r) => Number(r.style.getPropertyValue("--p") || "1")));
    const lamps = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-section-root='answer'] .ctag")].map((l) => l.hasAttribute("data-on")));
    await scrollToP(page, "answer", 0.6);
    await page.waitForTimeout(1500);
    // late in the content phase: the first row is ahead of the last, which has not finished (reading order)
    const mid = await rowsP();
    expect(mid[0]!).toBeGreaterThan(mid[3]!);
    expect(mid[3]!).toBeLessThan(1);
    await scrollToP(page, "answer", 0.75);
    await expect.poll(rowsP, { timeout: 20_000, interval: 200 }).toEqual([1, 1, 1, 1]);
    await expect.poll(lamps, { timeout: 20_000, interval: 200 }).toEqual([true, true, true, true]);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(lamps, { timeout: 20_000, interval: 200 }).toEqual([false, false, false, false]);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
