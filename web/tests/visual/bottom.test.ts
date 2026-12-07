import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP } from "./harness";
import { copy as impactCopy } from "../../src/sections/impact/copy";
import { copy as setupCopy } from "../../src/sections/setup/copy";
import { copy as legacyCopy } from "../../src/sections/legacy/copy";
import { copy as releaseCopy } from "../../src/sections/release/copy";

/**
 * Behaviour of the bottom four sections (impact, setup, legacy, release): the copy is on the page exactly as the copy
 * modules say, the impact StageList follows the pinned scrub, the CI code lines and the decision diff are there, the
 * release command copies. Pixels are in design.test.ts / regression.test.ts.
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

describe("bottom sections: settled frames", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("impact: copy, three stages with the last active, k1 / k2 activate their own stage", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=impact&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = impactCopy;
    for (const s of [c.title, c.lede, c.result, c.source, c.chipFile, c.chipWhat, c.caption.done, c.sharesHead, ...c.stages.flatMap((x) => [x.title, x.desc, x.time, x.counts]), ...c.shares.flatMap((x) => [x.repo, x.label])]) expect(text).toContain(s);
    expect(await page.locator(".stage").count()).toBe(3);
    expect(await page.locator(".stage[data-active]").getAttribute("data-stage")).toBe("3");
    expect(await page.locator(".stage[data-active] .stage__time").innerText()).toBe("2.75 s");
    // 494 cells, three lit; the floor beam is drawn
    expect(await page.locator(".imp-cell").count()).toBe(494);
    expect(await page.locator(".imp-cell[data-lit]").count()).toBe(3);
    expect(await page.locator(".imp-floor").evaluate((el) => getComputedStyle(el).scale)).not.toBe("0 1");
    for (const [state, stage] of [["k1", "1"], ["k2", "2"]] as const) {
      await page.goto(`${baseUrl}/frame.html?section=impact&state=${state}`);
      await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
      expect(await page.locator(".stage[data-active]").getAttribute("data-stage")).toBe(stage);
    }
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("setup: copy, five suites with their level tags, CI code lines and facts", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=setup&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = setupCopy;
    for (const s of [...c.headline, c.lead, ...c.columns, c.ci.file, c.ci.tag, ...c.suites.flatMap((x) => [x.project, x.suite, x.word, x.command]), ...c.levels.flatMap((x) => [x.word, x.text]), ...c.ci.facts.flatMap((x) => [x.flag, x.text])]) expect(text).toContain(s);
    expect(await page.locator(".setup__row").count()).toBe(1 + c.suites.length);
    expect(await page.locator(".setup__ci [data-code-line]").count()).toBe(c.ci.lines.length);
    const code = (await page.locator(".setup__ci .code__body").innerText()).split("\n").map((l) => l.trimEnd());
    expect(code[0]).toBe("# one job per suite, in parallel");
    expect(code[1]).toBe("- run: coderefinery measure --project services/api \\");
    expect(code.at(-2)).toBe("- run: coderefinery store merge *.db --into head.db \\");
    expect(code.at(-1)).toBe("        --base origin/main --gate");
    expect(await page.locator(".setup__ci .code__fact").count()).toBe(3);
    expect(await page.locator(".level-tag[data-level='e2e']").innerText()).toBe("E2E");
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("legacy: copy, the decide command, the decision diff line and three record steps", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=legacy&state=final`);
    const text = squash(await page.evaluate(() => document.body.innerText));
    const c = legacyCopy;
    for (const s of [...c.headline, c.lead, c.source, c.diff.file, c.diff.tag, ...c.stats.flatMap((x) => [x.value, x.label]), ...c.steps.flatMap((x) => [x.name, x.text])]) expect(text).toContain(s);
    expect(squash(await page.locator(".code--plain").innerText())).toBe('$ coderefinery decide accept a7285647 \\ --why "parser is complex by nature" \\ --expires 2027-03-01');
    const lines = await page.locator(".code--diff .code__line").allInnerTexts();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('+ {"verdict":"accept","who":"matheus",');
    expect(lines[2]).toBe('+  "expires":"2027-03-01"}');
    expect(await page.locator(".legacy__step").count()).toBe(3);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("release: copy, the command box copies the install command", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=release&state=final`);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    const text = squash(await page.evaluate(() => document.body.innerText));
    for (const s of [releaseCopy.lines[0], releaseCopy.lines[1], releaseCopy.caption]) expect(text).toContain(s);
    expect(squash(await page.locator(".release__eyebrow").innerText())).toBe("AFTER THE GATE Merge");
    expect(squash(await page.locator(".sig").innerText())).toBe("$ npx skills add matheusAle/coderefinery");
    await page.locator(".sig").click();
    expect(await page.locator(".sig").getAttribute("data-copied")).toBe("1");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(releaseCopy.command);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("bottom sections: live page", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch({ webgl: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("impact: the StageList follows the hold's scrub (1 during k1, 2 during k2, 3 at final where 2.75 s counts and the floor draws)", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const at = (h: number) => scrollToP(page, "impact", 0.7 + 0.2 * h);
    const poll = { timeout: 20_000, interval: 200 };
    const active = () => page.locator(".sec-impact .stage[data-active]").getAttribute("data-stage");
    const floor = () => page.locator(".sec-impact .imp-floor").evaluate((el) => Number(el.style.getPropertyValue("--p") || "1"));
    const flood = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".sec-impact .imp-cell")].filter((c) => c.style.opacity !== "0").length);
    // content phase: the field floods in; complete (k1) at 0.7
    await scrollToP(page, "impact", 0.3);
    await expect.poll(flood, poll).toBe(0);
    await at(0.05);
    await expect.poll(flood, poll).toBe(494);
    expect(await active()).toBe("1");
    await at(0.35);
    await expect.poll(active, poll).toBe("2");
    expect(await floor()).toBe(0);
    await at(0.9);
    await expect.poll(active, poll).toBe("3");
    expect(await floor()).toBe(1);
    // the speed counter lands on the design figure
    await expect.poll(() => page.locator(".sec-impact .stage[data-active] .stage__time").innerText(), poll).toBe("2.75 s");
    // and reversible
    await at(0.05);
    await expect.poll(active, poll).toBe("1");
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
