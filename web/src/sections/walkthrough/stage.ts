import type { RailApi } from "../../components/rail";
import { clamp01, easeOutCubic, easeReveal } from "../../motion/ease";
import { lampOn } from "../../motion/lamp";
import { setBeatPose } from "../../page/forge";
import { onFrame, requestFrame } from "../../page/loop";
import { progressOf, timeline } from "../../page/timeline";
import { CONTENT_END, contentOf, holdOf } from "../../page/tracks";
import type { BeatParts } from "./beat";

/**
 * The walkthrough stage, live wide page only, on the section's track (src/page/tracks.ts): one pinned stage, three
 * beats (measure, assay, refine), one snap point each.
 *
 * - Enter (P 0 -> 0.2): the label, h2 and rail arrive (reveal.ts main items).
 * - Content phase (P 0.2 -> 0.7, the glide): beat 1 comes in scrubbed by the scroll, item by item (h3, command,
 *   sentence, reviewer line, the output block, its caption), its output lines lighting at the end.
 * - Hold (P 0.7 -> 0.9, h 0..1): the active beat k from h (HYSTERESIS past a boundary). The rail follows k; the beat's
 *   text and output swap in place on a short clock: the outgoing beat fades out (-8 px, OUT_MS), then the incoming
 *   items reveal (STAGGER_MS apart, ITEM_MS each), then its output lines light one by one (assay: the findings, then a
 *   pause, then the fix lines in green; refine: the survivors in red, and the zero-kill test dims, CSS). Interruptible
 *   and reversible; two beats never show at once.
 * - setBeatPose(k) on every change: the forge's metal forms at assay and shines at refine, at rest scale (no eruption).
 * - The rail is the only navigation: a click scrolls smoothly to the beat's snap point; the arrow keys switch at once.
 */
export const BEATS = 3;
export const HYSTERESIS = 0.04;
/** beat 1 starts its scrub at this share of the content phase (the head arrives first) */
export const BODY_FROM = 0.1;
/** each item's share of beat 1's scrub */
const SCRUB_SHARE = 0.4;
const OUT_MS = 180;
const ITEM_MS = 300;
const STAGGER_MS = 40;
const LAMP_DELAY_MS = 60;
const LAMP_STAGGER_MS = 90;
/** a pass line after a run of other lines waits this much longer (assay: the fix arrives after the findings) */
const FIX_PAUSE_MS = 260;

interface Live extends BeatParts {
  visible: boolean;
  out01: number;
  outFrom: number;
  outStart: number | null;
  inStart: number | null;
  offsets: number[];
  lampAt: number[];
  written: string[];
  lit: boolean[];
}

/** Active beat for hold progress p (0..1), given the current one: a boundary counts once passed by HYSTERESIS. */
export function activeBeat(p: number, current: number, n = BEATS): number {
  const x = p * n;
  const raw = Math.min(n, Math.max(1, Math.floor(x) + 1));
  if (current < 1) return raw;
  if (raw > current) return x >= raw - 1 + HYSTERESIS ? raw : Math.max(current, raw - 1);
  if (raw < current) return x <= raw - HYSTERESIS ? raw : Math.min(current, raw + 1);
  return current;
}

/** scroll position of beat k's snap point (the centre of its third of the hold) */
export const beatY = (y70: number, hold: number, k: number) => y70 + ((2 * k - 1) / (2 * BEATS)) * hold;

export function runStage(o: { key: string; section: HTMLElement; rail: RailApi; beats: BeatParts[] }): { dispose(): void; select(k: number, how: "click" | "key"): void } {
  const beats: Live[] = o.beats.map((b) => {
    const offsets = b.items.map((_, j) => j * STAGGER_MS);
    const end = (offsets.at(-1) ?? 0) + ITEM_MS;
    let t = end + LAMP_DELAY_MS;
    const lampAt = b.lamps.map((l, j) => {
      const pass = l.dataset.tone === "pass";
      const prevPass = j > 0 && b.lamps[j - 1]!.dataset.tone === "pass";
      if (j > 0) t += LAMP_STAGGER_MS + (pass && !prevPass ? FIX_PAUSE_MS : 0);
      return t;
    });
    for (const l of b.lamps) l.dataset.lampWait = "";
    for (const it of b.items) it.dataset.rv = "";
    return { ...b, visible: false, out01: 0, outFrom: 0, outStart: null, inStart: null, offsets, lampAt, written: b.items.map(() => ""), lit: b.lamps.map(() => false) };
  });

  let k = 0;
  let pending = 0;
  let first = true;
  let instantNext = false;
  let mode: "entry" | "hold" | null = null;

  const setItem = (b: Live, j: number, v: number) => {
    const s = v >= 1 ? "1" : v.toFixed(4);
    if (b.written[j] === s) return;
    b.written[j] = s;
    b.items[j]!.style.setProperty("--p", s);
  };
  const setLamp = (b: Live, j: number, on: boolean) => {
    if (b.lit[j] === on) return;
    b.lit[j] = on;
    lampOn(b.lamps[j]!, on);
  };
  const setOut = (b: Live, v: number) => {
    b.out01 = v;
    const s = v <= 0 ? "0" : v.toFixed(4);
    b.text.style.setProperty("--out", s);
    b.out.style.setProperty("--out", s);
  };
  const setVisible = (b: Live, on: boolean) => {
    b.visible = on;
    for (const el of [b.text, b.out]) {
      el.toggleAttribute("data-hidden", !on);
      el.inert = !on;
    }
  };
  const reset = (b: Live, on: boolean) => {
    setVisible(b, on);
    setOut(b, 0);
    b.outStart = null;
    b.inStart = null;
    b.items.forEach((_, j) => setItem(b, j, on ? 1 : 0));
    b.lamps.forEach((_, j) => setLamp(b, j, on));
  };
  beats.forEach((b) => reset(b, false));

  const show = (next: number) => {
    k = next;
    o.rail.setActive(Math.max(1, k));
    setBeatPose(Math.max(1, k));
    o.section.dataset.active = String(k);
  };

  const change = (next: number, now: number, instant: boolean) => {
    show(next);
    if (instant) {
      pending = 0;
      for (const b of beats) reset(b, b.k === k);
      return;
    }
    for (const b of beats) {
      if (!b.visible || b.outStart !== null) continue;
      b.outStart = now;
      b.outFrom = b.out01;
      b.inStart = null;
      b.lamps.forEach((_, j) => setLamp(b, j, false));
    }
    pending = k;
  };

  const tick = (now: number): boolean => {
    let fading = false;
    let moving = false;
    for (const b of beats) {
      if (b.outStart === null) continue;
      const t = (now - b.outStart) / OUT_MS;
      setOut(b, b.outFrom + (1 - b.outFrom) * easeOutCubic(t));
      if (t >= 1) reset(b, false);
      else fading = true;
    }
    if (pending && !fading) {
      const b = beats[pending - 1]!;
      pending = 0;
      reset(b, false);
      setVisible(b, true);
      b.inStart = now;
    }
    for (const b of beats) {
      if (b.inStart === null || b.outStart !== null) continue;
      const t = now - b.inStart;
      b.items.forEach((_, j) => setItem(b, j, easeReveal(clamp01((t - b.offsets[j]!) / ITEM_MS))));
      b.lamps.forEach((_, j) => setLamp(b, j, t >= b.lampAt[j]!));
      if (t >= (b.lampAt.at(-1) ?? 0) && b.written.every((w) => w === "1")) b.inStart = null;
      else moving = true;
    }
    return moving || fading || pending > 0;
  };

  /** content phase: beat 1 scrubbed by e (0..1); the others hidden */
  const scrub = (e: number) => {
    const b1 = beats[0]!;
    if (mode !== "entry") {
      mode = "entry";
      pending = 0;
      for (const b of beats) if (b !== b1) reset(b, false);
      b1.outStart = null;
      b1.inStart = null;
    }
    setVisible(b1, e > 0);
    setOut(b1, 0);
    const n = b1.items.length;
    b1.items.forEach((_, j) => {
      const start = n > 1 ? (j / (n - 1)) * (1 - SCRUB_SHARE) * 0.85 : 0;
      setItem(b1, j, easeReveal(clamp01((e - start) / SCRUB_SHARE)));
    });
    b1.lamps.forEach((_, j) => setLamp(b1, j, e >= 0.9 + (0.1 * j) / Math.max(1, b1.lamps.length)));
    if (k !== 1 || first) show(1);
  };

  const offFrame = onFrame((f) => {
    const s = f.spans.find((x) => x.key === o.key);
    if (!s) return false;
    const p = progressOf(s, f.y);
    if (p < CONTENT_END) {
      scrub(clamp01((contentOf(p) - BODY_FROM) / (1 - BODY_FROM)));
      first = false;
      instantNext = false;
      return tick(f.now);
    }
    if (mode !== "hold") {
      // into the hold: beat 1 is whole (the scrub ended there, or the reader jumped in)
      if (mode === "entry" && k === 1) reset(beats[0]!, true);
      mode = "hold";
    }
    const next = activeBeat(holdOf(p), k);
    if (next !== k || first) change(next, f.now, first || instantNext || k === 0);
    first = false;
    instantNext = false;
    return tick(f.now);
  });

  const select = (target: number, how: "click" | "key") => {
    const s = timeline.span(o.key);
    if (!s || s.hold <= 0) return;
    const y = beatY(s.stops.y70, s.hold, target);
    if (how === "key") {
      instantNext = true;
      window.scrollTo({ top: y, behavior: "instant" });
    } else window.scrollTo({ top: y, behavior: "smooth" });
    requestFrame();
  };

  return { dispose: offFrame, select };
}
