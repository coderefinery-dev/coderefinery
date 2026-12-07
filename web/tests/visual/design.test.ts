import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import type { Browser, Page } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PNG } from "pngjs";
import { compare, framePath, launch, loadReference, manifest, newPage, outDir, pct, shoot, status, thresholds, writePng } from "./harness";

/**
 * Design fidelity: each manifest frame is rendered by frame.html at 1440 x its design height and compared with the
 * Pen export (transparent exports composited over coke, height cropped/padded by at most 2 device px).
 * status.json "done" -> asserted against thresholds; "todo" -> ratio reported, never fails.
 */
/** byte offset of a pixel with the most common colour (sampled every 7th pixel) */
function dominant(png: PNG): number {
  const counts = new Map<number, { n: number; at: number }>();
  for (let i = 0; i < png.data.length; i += 28) {
    const k = png.data.readUInt32BE(i);
    const c = counts.get(k);
    if (c) c.n++;
    else counts.set(k, { n: 1, at: i });
  }
  let best = { n: 0, at: 0 };
  for (const c of counts.values()) if (c.n > best.n) best = c;
  return best.at;
}

describe("design", () => {
  let browser: Browser;
  const baseUrl = inject("baseUrl");
  const rows: string[] = [];

  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser.close();
    console.log(`\n=== design fidelity (mismatch ratio vs Pen) ===\n${rows.join("\n")}\n`);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(resolve(outDir, "report.txt"), rows.join("\n") + "\n");
  });

  for (const e of manifest) {
    const st = status[e.node] ?? "todo";
    test(`${e.section}/${e.state} [${e.node}] ${st} ${e.title}`, async () => {
      const page: Page = await newPage(browser, e);
      const actual = await shoot(page, baseUrl, framePath(e));
      await page.context().close();
      const expected = loadReference(e);
      const d = compare(actual, expected, { threshold: thresholds.design.pixelmatchThreshold, includeAA: false });
      // an empty section must never pass: also require beating the "blank ground" render by blankGuard
      // blank = the frame filled with its ground: the reference's most common colour (not a corner pixel: v4
      // sections start with a 1 px seam hairline)
      const blank = new PNG({ width: expected.width, height: expected.height });
      const ground = dominant(expected);
      for (let i = 0; i < blank.data.length; i += 4) expected.data.copy(blank.data, i, ground, ground + 4);
      const blankRatio = compare(blank, expected, { threshold: thresholds.design.pixelmatchThreshold, includeAA: false }).ratio;
      const guard = thresholds.design.blankGuard * blankRatio;
      const max = thresholds.design.frames[e.node] ?? thresholds.design.default;
      writePng(resolve(outDir, `${e.node}.actual.png`), actual);
      writePng(resolve(outDir, `${e.node}.diff.png`), d.diff);
      const line = `${st.padEnd(4)} ${e.node.padEnd(7)} ${`${e.section}/${e.state}`.padEnd(13)} ${pct(d.ratio).padStart(9)}  (max ${pct(max)}, blank ${pct(blankRatio)})`;
      rows.push(line);
      console.log(`[design] ${line}`);
      if (st === "done") {
        expect(d.ratio, `${e.section}/${e.state} is within ${pct(d.ratio)} of an empty frame (blank ${pct(blankRatio)}, needs <= ${pct(guard)}): is it really implemented?`).toBeLessThanOrEqual(guard);
      }
      if (st === "done") expect(d.ratio, `${e.section}/${e.state} mismatch ${pct(d.ratio)} > ${pct(max)}; see web/.visual/${e.node}.diff.png`).toBeLessThanOrEqual(max);
    });
  }
});
