import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { baselineDir, compare, framePath, launch, manifest, newPage, outDir, pct, readPng, regressionOnly, shoot, status, thresholds, writePng } from "./harness";


/**
 * Anti-regression: frames marked "done" in status.json have a committed baseline of our OWN render
 * (__baselines__/<section>-<state>.png). Must match within a very tight tolerance.
 * `npm run test:visual:update` (UPDATE_BASELINES=1) rewrites baselines for all done frames.
 */
const update = process.env.UPDATE_BASELINES === "1";
const done = [
  ...manifest.filter((e) => status[e.node] === "done"),
  ...regressionOnly.map((k) => {
    const [section, state] = k.split("/") as [string, string];
    // no Pen frame, no manifest row: the height is the section's own (frame.html sets it), measured below
    return { node: `ro-${section}-${state}`, section, state, width: 1440, height: 0 };
  }),
];

describe("regression", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");

  beforeAll(async () => {
    if (done.length === 0) return;
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  if (done.length === 0) test("no frame is marked done yet (status.json)", () => expect(done).toHaveLength(0));

  for (const e of done) {
    const file = resolve(baselineDir, `${e.section}-${e.state}.png`);
    test(`${e.section}/${e.state} [${e.node}] matches its baseline`, async () => {
      const page: Page = await newPage(browser, { width: e.width, height: e.height || 900 });
      if (!e.height) {
        await page.goto(baseUrl + framePath(e), { waitUntil: "load" });
        await page.waitForFunction(() => document.documentElement.dataset.ready !== undefined, undefined, { timeout: 30_000 });
        const h = await page.evaluate(() => document.getElementById("frame")!.offsetHeight);
        await page.setViewportSize({ width: e.width, height: h });
      }
      const actual = await shoot(page, baseUrl, framePath(e));
      await page.context().close();
      if (update) {
        writePng(file, actual);
        return;
      }
      expect(existsSync(file), `missing baseline ${file}; run npm run test:visual:update`).toBe(true);
      const d = compare(actual, readPng(file), { threshold: thresholds.regression.pixelmatchThreshold, includeAA: true });
      writePng(resolve(outDir, `${e.node}.regression.actual.png`), actual);
      writePng(resolve(outDir, `${e.node}.regression.diff.png`), d.diff);
      expect(d.ratio, `${e.section}/${e.state} drifted ${pct(d.ratio)} from baseline; see web/.visual/${e.node}.regression.diff.png`).toBeLessThanOrEqual(thresholds.regression.maxRatio);
    });
  }
});
