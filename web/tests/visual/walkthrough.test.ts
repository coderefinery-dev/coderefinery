import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { launch, newPageAt, scrollToP, withModule, yAt } from "./harness";
import { copy } from "../../src/sections/walkthrough/copy";

/**
 * The walkthrough (Pen tX9eP, gCiLa, F5hJj): its three keyframes carry the copy module exactly; on the live page it is
 * one pinned stage whose hold has a snap point per beat: the rail follows the beat, the beat's text and output swap in
 * place (two beats never show at once), its output lines light in order (assay: the findings before the fix lines),
 * the rail works by click and keyboard. Settled, the three beats are stacked, one stage each.
 */
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const poll = { timeout: 15_000, interval: 50 };
const KEYS = ["measure", "assay", "refine"] as const;
/** the centre of beat k's third of the hold */
const beatP = (k: number) => 0.7 + (0.2 * (2 * k - 1)) / 6;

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

/** the visible beat(s): rail state, the shown texts and outputs, lit lines of the shown output */
const view = (page: Page) =>
  page.evaluate(() => {
    const sec = document.querySelector<HTMLElement>(".sec-walkthrough")!;
    const shown = (sel: string) => [...sec.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.hasAttribute("data-hidden") && !e.inert).map((e) => e.dataset.beat);
    const out = sec.querySelector<HTMLElement>(".wt__out:not([data-hidden])");
    const lines = out ? [...out.querySelectorAll<HTMLElement>(".term__line")].filter((l) => l.textContent!.trim()) : [];
    return {
      active: sec.dataset.active,
      selected: [...sec.querySelectorAll<HTMLElement>("[role='tab']")].map((t) => t.getAttribute("aria-selected")),
      texts: shown(".wt__text"),
      outs: shown(".wt__out"),
      lit: lines.filter((l) => l.hasAttribute("data-on")).length,
      lines: lines.length,
    };
  });

describe("walkthrough: frames", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  for (const [i, key] of KEYS.entries()) {
    test(`${key}: the rail marks step ${i + 1}; the beat's copy and its captured output exactly as the copy module`, async () => {
      const { page, errors } = await openPage(browser, `${baseUrl}/frame.html?section=walkthrough&state=${key}`);
      const b = copy.beats[i]!;
      const m = await page.evaluate(() => {
        const sec = document.querySelector<HTMLElement>(".sec-walkthrough")!;
        return {
          label: sec.querySelector(".t-label")!.textContent,
          h2: sec.querySelector("h2")!.textContent,
          rail: [...sec.querySelectorAll<HTMLElement>(".rail__step")].map((s) => [s.textContent, s.dataset.state, s.getAttribute("aria-current")]),
          h3: sec.querySelector("h3")!.textContent,
          code: sec.querySelector(".wt__text .t-code")!.textContent,
          body: sec.querySelector(".wt__text .t-body")!.textContent,
          note: sec.querySelector(".wt__text .t-note")!.textContent,
          src: sec.querySelector<HTMLAnchorElement>(".wt__src a")?.getAttribute("href") ?? null,
          lines: [...sec.querySelectorAll(".term__line")].map((l) => (l.textContent === " " ? "" : l.textContent)),
          caption: sec.querySelector(".term__cap")!.textContent,
        };
      });
      expect(m).toEqual({
        label: copy.label,
        h2: copy.title,
        rail: copy.beats.map((x, j) => [x.rail, j === i ? "active" : "idle", j === i ? "step" : null]),
        h3: b.title,
        code: b.command,
        body: b.body,
        note: b.note,
        src: (b as { source?: { href: string } }).source?.href ?? null,
        lines: b.terminal.lines.map((l) => l.text),
        caption: b.terminal.caption,
      });
      expect(errors).toEqual([]);
      await page.context().close();
    });
  }

  test("settled page: the three beats stacked, one 900 px stage each, every rail an index", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?settled=1`);
    const m = await page.evaluate(() => {
      const sec = document.querySelector<HTMLElement>(".sec-walkthrough")!;
      return {
        mode: sec.dataset.mode,
        frames: [...sec.querySelectorAll<HTMLElement>(".wt__frame")].map((f) => [f.dataset.stack, f.offsetHeight, f.querySelector(".rail__step[data-state='active']")!.textContent, f.querySelector("h3")!.textContent]),
        tabs: sec.querySelectorAll("[role='tab']").length,
      };
    });
    expect(m).toEqual({ mode: "stacked", frames: copy.beats.map((b, i) => [String(i + 1), 900, b.rail, b.title]), tabs: 0 });
    expect(squash(await page.locator(".sec-walkthrough").innerText())).toContain(copy.beats[2].note);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe("walkthrough: live stage", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test("content phase: beat 1 comes in with the scroll; the other beats stay hidden", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await scrollToP(page, "walkthrough", 0.19);
    // the label, h2 and rail are main: in while the stage enters; beat 1 not yet
    await expect.poll(() => page.locator(".sec-walkthrough .wt__col > [data-rv]").evaluateAll((els) => els.map((e) => Number((e as HTMLElement).style.getPropertyValue("--p")) > 0.9)), poll).toEqual([true, true, true]);
    expect((await view(page)).texts).toEqual([]);
    await scrollToP(page, "walkthrough", 0.45);
    await expect.poll(async () => (await view(page)).texts, poll).toEqual(["1"]);
    const part = await page.locator(".wt__text[data-beat='1'] [data-rv]").evaluateAll((els) => els.map((e) => Number((e as HTMLElement).style.getPropertyValue("--p"))));
    // part way: the first items further in than the last
    expect(part[0]!).toBeGreaterThan(part.at(-1)!);
    expect(part.at(-1)!).toBeLessThan(1);
    await scrollToP(page, "walkthrough", 0.7);
    await expect.poll(() => view(page), poll).toEqual({ active: "1", selected: ["true", "false", "false"], texts: ["1"], outs: ["1"], lit: 3, lines: 3 });
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("hold: each beat's snap point shows that beat alone, its output swapped in place and lit", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    const outBox = () => page.locator(".wt__out:not([data-hidden]) .term").boundingBox();
    let first: Awaited<ReturnType<typeof outBox>> = null;
    for (let k = 1; k <= 3; k++) {
      await scrollToP(page, "walkthrough", beatP(k));
      const lines = copy.beats[k - 1]!.terminal.lines.filter((l) => l.text).length;
      await expect.poll(() => view(page), poll).toEqual({ active: String(k), selected: [1, 2, 3].map((j) => String(j === k)), texts: [String(k)], outs: [String(k)], lit: lines, lines });
      // the output sits bottom right in the free column, its bottom where the previous one's was
      const box = (await outBox())!;
      expect(box.x).toBeCloseTo(920, 0);
      if (first) expect(box.y + box.height).toBeCloseTo(first.y + first.height, 0);
      first ??= box;
    }
    // back to beat 1: reversible
    await scrollToP(page, "walkthrough", beatP(1));
    await expect.poll(async () => (await view(page)).texts, poll).toEqual(["1"]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("assay: the findings light before the fix lines; refine: the survivors light one by one", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await scrollToP(page, "walkthrough", beatP(1));
    await expect.poll(async () => (await view(page)).active, poll).toBe("1");
    // record the order in which output lines switch on (the lamp event)
    await page.evaluate(() => {
      const w = window as unknown as { lit: string[] };
      w.lit = [];
      document.querySelector(".sec-walkthrough")!.addEventListener("lamp", (e) => {
        const el = e.target as HTMLElement;
        if ((e as CustomEvent<{ on: boolean }>).detail.on) w.lit.push(`${el.closest<HTMLElement>(".wt__out")!.dataset.beat}|${el.dataset.tone ?? "text"}|${el.textContent!.slice(0, 8)}`);
      });
    });
    await scrollToP(page, "walkthrough", beatP(2));
    await expect.poll(async () => ({ outs: (await view(page)).outs, lit: (await view(page)).lit }), poll).toEqual({ outs: ["2"], lit: 6 });
    const assay = await page.evaluate(() => (window as unknown as { lit: string[] }).lit.filter((x) => x.startsWith("2|")));
    expect(assay.map((x) => x.split("|")[1])).toEqual(["text", "text", "text", "text", "pass", "pass"]);
    await scrollToP(page, "walkthrough", beatP(3));
    await expect.poll(async () => ({ outs: (await view(page)).outs, lit: (await view(page)).lit }), poll).toEqual({ outs: ["3"], lit: 6 });
    const refine = await page.evaluate(() => (window as unknown as { lit: string[] }).lit.filter((x) => x.startsWith("3|")));
    expect(refine.map((x) => x.split("|")[2])).toEqual(["Gaps: 2 ", "eead5bdd", "6720f55c", "Kills: 8", "       3", "f3f811ee"]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test("rail: arrow keys switch beats at once (roving tabindex), a click glides to the beat's snap point", async () => {
    const { page, errors } = await openPage(browser, `${baseUrl}/?forge=0`, { motion: true });
    await scrollToP(page, "walkthrough", beatP(1));
    await expect.poll(async () => (await view(page)).active, poll).toBe("1");
    const tabs = page.locator(".sec-walkthrough [role='tab']");
    expect(await tabs.evaluateAll((ts) => ts.map((t) => (t as HTMLElement).tabIndex))).toEqual([0, -1, -1]);
    const snaps = await withModule<number[]>(page, "/src/page/timeline.ts", 'm.timeline.span("walkthrough").snaps.map(Math.round)');
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await view(page)).active, poll).toBe("2");
    expect(Math.abs((await page.evaluate(() => scrollY)) - snaps[1]!)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.k)).toBe("2");
    expect(await tabs.evaluateAll((ts) => ts.map((t) => (t as HTMLElement).tabIndex))).toEqual([-1, 0, -1]);
    await page.keyboard.press("End");
    await expect.poll(async () => (await view(page)).active, poll).toBe("3");
    await page.keyboard.press("Home");
    await expect.poll(async () => (await view(page)).active, poll).toBe("1");
    // a click: a smooth scroll to the snap point of step 3
    await tabs.nth(2).click();
    await expect.poll(() => page.evaluate(() => Math.round(scrollY)), poll).toBe(snaps[2]);
    await expect.poll(async () => (await view(page)).active, poll).toBe("3");
    // the tabs control their panels
    expect(await tabs.nth(2).getAttribute("aria-controls")).toBe("walkthrough-panel-3");
    expect(await page.locator("#walkthrough-panel-3").getAttribute("role")).toBe("tabpanel");
    // smoke: the hold spans three snap points 0.8 viewports apart
    expect(snaps[2]! - snaps[1]!).toBe(snaps[1]! - snaps[0]!);
    expect(snaps[1]! - snaps[0]!).toBeCloseTo(0.8 * 900, -1);
    expect(await yAt(page, "walkthrough", 0.7)).toBeLessThan(snaps[0]!);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});
